import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"

/** Draw matching things together.
 *
 *  Every mesh is its own instruction to the graphics card, twice: once into the
 *  picture and once into the shadow map. The island came to about 790 a frame,
 *  and it was the COUNT that held the frame rate down, not the size of any of
 *  them -- the pier is 62 planks, the beacon's base throws up 100 little cubes,
 *  each palm is 18 pieces, and all of those share a handful of materials.
 *
 *  THE ORIGINALS STAY, hidden. They are what the cursor, the beacon's scan and
 *  the bounds trees all point at, and three's raycaster does not care whether
 *  something is visible. So nothing that asks the scene a question gets a
 *  different answer; only what is drawn changes. */

type AnyMesh = THREE.Mesh & Partial<THREE.SkinnedMesh> & Partial<THREE.InstancedMesh>

/** Parts of the island that never move, inside `island-terrain`. */
const STILL = ["Dock", "Shack", "Sketchfab_model", "Sketchfab_model001"]
const PALMS = ["palm-near", "palm-left", "palm-right"]
/** The beacon's base, and the material its hundred drifting cubes share. */
const CUBES = "beacon-base"

/** Batch everything. Returns the per-frame work that is left over. */
export function batchScene(scene: THREE.Scene): () => void {
  scene.updateMatrixWorld(true)

  const island = scene.getObjectByName("island-terrain")
  for (const name of STILL) {
    const root = island?.getObjectByName(name)
    if (root) mergeStill(root)
  }
  for (const name of PALMS) {
    const root = scene.getObjectByName(name)
    if (root) mergeSkinned(root)
  }
  const base = scene.getObjectByName(CUBES)
  return base ? instanceMoving(base) : () => {}
}

function gather(root: THREE.Object3D, wants: (mesh: AnyMesh) => boolean, keyOf: (mesh: AnyMesh) => string) {
  const groups = new Map<string, AnyMesh[]>()
  root.traverse((o) => {
    const mesh = o as AnyMesh
    if (!mesh.isMesh || mesh.isInstancedMesh || !mesh.visible || mesh.children.length > 0) return
    if (Array.isArray(mesh.material) || mesh.material.transparent) return
    if (mesh.geometry.morphAttributes && Object.keys(mesh.geometry.morphAttributes).length > 0) return
    if (!wants(mesh)) return
    const key = `${mesh.material.uuid} ${mesh.castShadow} ${mesh.receiveShadow} ${keyOf(mesh)}`
    const group = groups.get(key)
    if (group) group.push(mesh)
    else groups.set(key, [mesh])
  })
  return [...groups.values()].filter((group) => group.length > 1)
}

/** Attributes have to agree exactly to be joined end to end. */
function layout(geometry: THREE.BufferGeometry) {
  const names = Object.keys(geometry.attributes).sort()
  return names
    .map((name) => {
      const a = geometry.attributes[name]
      return `${name}${a.itemSize}${a.normalized}${a.array.constructor.name}`
    })
    .join() + (geometry.index ? "i" : "")
}

function dress(batch: THREE.Mesh, like: THREE.Mesh) {
  batch.name = "batch"
  batch.castShadow = like.castShadow
  batch.receiveShadow = like.receiveShadow
  // The pieces answer for it.
  batch.raycast = () => {}
}

const hide = (meshes: THREE.Mesh[]) => {
  for (const mesh of meshes) mesh.visible = false
}

function mergeStill(root: THREE.Object3D) {
  const inverse = root.matrixWorld.clone().invert()
  const place = new THREE.Matrix4()

  for (const group of gather(root, (m) => !m.isSkinnedMesh, (m) => layout(m.geometry))) {
    const parts = group.map((mesh) => {
      const part = mesh.geometry.clone()
      place.multiplyMatrices(inverse, mesh.matrixWorld)
      part.applyMatrix4(place)
      // A mirrored piece comes out inside out.
      if (place.determinant() < 0 && part.index) {
        const index = part.index.array
        for (let i = 0; i < index.length; i += 3) {
          const swap = index[i]
          index[i] = index[i + 1]
          index[i + 1] = swap
        }
      }
      return part
    })
    const merged = mergeGeometries(parts)
    for (const part of parts) part.dispose()
    if (!merged) continue
    const batch = new THREE.Mesh(merged, group[0].material)
    dress(batch, group[0])
    root.add(batch)
    hide(group)
  }
}

/** Pieces hung on the same bones. Where a skinned piece's own node sits makes
 *  no difference to where it is drawn, so they join without being moved. */
function mergeSkinned(root: THREE.Object3D) {
  const rig = (m: AnyMesh) =>
    m.skeleton!.bones.map((b) => b.uuid).join() + m.bindMatrix!.elements.join() + m.skeleton!.boneInverses.map((b) => b.elements.join()).join()

  for (const group of gather(root, (m) => Boolean(m.isSkinnedMesh), (m) => layout(m.geometry) + rig(m))) {
    const merged = mergeGeometries(group.map((m) => m.geometry))
    if (!merged) continue
    const batch = new THREE.SkinnedMesh(merged, group[0].material)
    dress(batch, group[0])
    group[0].parent!.add(batch)
    batch.matrix.copy(group[0].matrix)
    batch.matrix.decompose(batch.position, batch.quaternion, batch.scale)
    batch.updateMatrixWorld(true)
    batch.bind(group[0].skeleton!, group[0].bindMatrix!)
    hide(group)
  }
}

/** Identical pieces that each move on their own. */
function instanceMoving(root: THREE.Object3D): () => void {
  const shape = (m: AnyMesh) => layout(m.geometry) + Array.from(m.geometry.attributes.position.array, (v) => v.toFixed(4)).join()
  const live: { batch: THREE.InstancedMesh; group: AnyMesh[] }[] = []

  for (const group of gather(root, (m) => !m.isSkinnedMesh, shape)) {
    const batch = new THREE.InstancedMesh(group[0].geometry, group[0].material, group.length)
    dress(batch, group[0])
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // Its bounds would have to be worked out again every frame.
    batch.frustumCulled = false
    root.add(batch)
    hide(group)
    live.push({ batch, group })
  }

  const inverse = root.matrixWorld.clone().invert()
  const place = new THREE.Matrix4()
  return () => {
    for (const { batch, group } of live) {
      for (let i = 0; i < group.length; i++) {
        batch.setMatrixAt(i, place.multiplyMatrices(inverse, group[i].matrixWorld))
      }
      batch.instanceMatrix.needsUpdate = true
    }
  }
}
