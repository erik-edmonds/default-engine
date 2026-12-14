/** Shrink the flat-shaded, vertex-coloured models scripts/blender/santa_team.py
 *  writes: drop the normals, weld, narrow the attributes to bytes, meshopt.
 *
 *  NORMALS DROPPED, ON PURPOSE. These are faceted low-poly models and every
 *  face is meant to read flat. Without normals GLTFLoader sets
 *  `flatShading` on the material and the shader takes each face's normal from
 *  screen-space derivatives, which is that look exactly. Exported normals were
 *  also what kept every triangle's three vertices separate; without them,
 *  corners that share a position, colour and skin weld back together.
 *
 *  BYTES. COLOR_0 and WEIGHTS_0 go to normalized unsigned bytes, both allowed
 *  by core glTF 2.0, so no quantization extension is involved.
 *
 *  MESHOPT, NOT DRACO. drei's useGLTF gives GLTFLoader the MeshoptDecoder
 *  from three-stdlib, which carries its own wasm inline: no extra request.
 *
 *  NOT @gltf-transform/functions. Its dedup/quantize/meshopt would do part of
 *  this, but on this machine it fails to load (it pulls in sharp, whose native
 *  library is missing), and the steps here are short.
 *
 *  Run:  node scripts/blender/pack-glb.mjs in.glb out.glb
 */
import { NodeIO } from "@gltf-transform/core"
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions"
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer"
import { statSync } from "node:fs"

const [input, output] = process.argv.slice(2)
if (!input || !output) {
  console.error("usage: node scripts/blender/pack-glb.mjs in.glb out.glb")
  process.exit(1)
}

await MeshoptEncoder.ready
await MeshoptDecoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder })

const doc = await io.read(input)
const root = doc.getRoot()
const buffer = root.listBuffers()[0]

/** Normalized floats to bytes, each tuple still summing to 255 when `sum`
 *  is set (skin weights must add up to one). */
function toBytes(floats, size, sum) {
  const out = new Uint8Array(floats.length)
  for (let i = 0; i < floats.length; i += size) {
    let total = 0
    let big = i
    for (let k = 0; k < size; k++) {
      out[i + k] = Math.max(0, Math.min(255, Math.round(floats[i + k] * 255)))
      total += out[i + k]
      if (out[i + k] > out[big]) big = i + k
    }
    if (sum && total !== 255) out[big] += 255 - total
  }
  return out
}

let before = 0
let after = 0
for (const mesh of root.listMeshes()) {
  for (const prim of mesh.listPrimitives()) {
    const normal = prim.getAttribute("NORMAL")
    if (normal) {
      prim.setAttribute("NORMAL", null)
      if (normal.listParents().length <= 1) normal.dispose()
    }
    for (const [semantic, sum] of [["COLOR_0", false], ["WEIGHTS_0", true]]) {
      const a = prim.getAttribute(semantic)
      if (!a) continue
      const floats = new Float32Array(a.getCount() * a.getElementSize())
      const el = []
      for (let i = 0; i < a.getCount(); i++) floats.set(a.getElement(i, el), i * a.getElementSize())
      const bytes = toBytes(floats, a.getElementSize(), sum)
      const b = doc.createAccessor().setType(a.getType()).setArray(bytes).setNormalized(true).setBuffer(buffer)
      prim.setAttribute(semantic, b)
      if (a.listParents().length <= 1) a.dispose()
    }

    // Weld: one vertex per distinct (position, colour, joints, weights).
    const semantics = prim.listSemantics()
    const attrs = semantics.map((s) => prim.getAttribute(s))
    const count = attrs[0].getCount()
    const indices = prim.getIndices()
    const oldIndex = indices ? indices.getArray() : Uint32Array.from({ length: count }, (_, i) => i)
    const remap = new Uint32Array(count)
    const seen = new Map()
    const keep = []
    const el = []
    for (let i = 0; i < count; i++) {
      const key = attrs.map((a) => a.getElement(i, el).join(",")).join("|")
      let at = seen.get(key)
      if (at === undefined) {
        at = keep.length
        seen.set(key, at)
        keep.push(i)
      }
      remap[i] = at
    }
    before += count
    after += keep.length
    semantics.forEach((s, k) => {
      const a = attrs[k]
      const size = a.getElementSize()
      const src = a.getArray()
      const dst = new src.constructor(keep.length * size)
      keep.forEach((i, j) => {
        for (let c = 0; c < size; c++) dst[j * size + c] = src[i * size + c]
      })
      const b = doc.createAccessor().setType(a.getType()).setArray(dst).setNormalized(a.getNormalized()).setBuffer(buffer)
      prim.setAttribute(s, b)
      if (a.listParents().length <= 1) a.dispose()
    })
    const idx = keep.length < 65536 ? new Uint16Array(oldIndex.length) : new Uint32Array(oldIndex.length)
    for (let i = 0; i < oldIndex.length; i++) idx[i] = remap[oldIndex[i]]
    const ni = doc.createAccessor().setType("SCALAR").setArray(idx).setBuffer(buffer)
    if (indices && indices.listParents().length <= 1) indices.dispose()
    prim.setIndices(ni)
  }
}

doc
  .createExtension(EXTMeshoptCompression)
  .setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })

await io.write(output, doc)
console.log(`${input}: ${statSync(input).size} -> ${statSync(output).size} bytes, vertices ${before} -> ${after}`)
