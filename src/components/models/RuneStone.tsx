"use client"

import { useFrame } from "@react-three/fiber"
import { useRef, useState } from "react"
import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"

import { noise2D } from "@/components/canvas/vertexColorNoise"

/** The stone the contact hologram stands over: a round stepped dais in pale
 *  grey, carved with a ring of runes, and lit hard from inside. Light comes
 *  out of three places -- the carving, the slot under each step, and beams
 *  standing up out of the runes.
 *
 *  Origin is ground level at the middle, +Y out of the top, +Z toward the
 *  viewer. The caller places and tilts it. */

const SIDES = 40
/** The steps, as radius and top. The disc is a separate piece: it floats. */
const FOOT = { r: 1.1, top: -0.05 }
export const LOWER = { r: 1.03, top: 0.09 }
const UPPER = { r: 0.65, top: 0.23 }
const DISC = { r: 0.44, bottom: 0.29, top: 0.38 }
/** The lit slot under each step, and how far back under the rim it sits. */
const SLOT = 0.06
const LIP = 0.05
const CHAMFER = 0.02

const RUNE_RADIUS = (UPPER.r + LOWER.r) / 2
const RUNE_HEIGHT = 0.25
const RUNE_STROKE = 0.036

/** Well past 1.0, and it has to be. Bloom keys on LUMINANCE, and orange is
 *  mostly red, which barely counts toward it: the site's accent at triple
 *  strength is still under the threshold and glows not at all. This is that
 *  hue, bright enough to burn -- hot in the middle, orange in the halo. */
const HOT = new THREE.Color(4, 0.5, 0)
/** What the light does to things it falls on, as opposed to what it is. */
const LIGHT = new THREE.Color("#e8500f")
/** A little of the stone's own light, so it is still grey at dusk, when
 *  everything on the island that only reflects goes the colour of the sky. */
const FLOOR = 0.1

type Point = [number, number]
type Stroke = [x0: number, y0: number, x1: number, y1: number]

/** Elder Futhark, in a box one unit tall. Stroke endpoints only: every rune is
 *  straight lines, because they were cut with a chisel. */
const RUNES: Stroke[][] = [
  // Ehwaz: partnership. First, so it faces the viewer.
  [[-0.34, -0.5, -0.34, 0.5], [0.34, -0.5, 0.34, 0.5], [-0.34, 0.5, 0, 0.16], [0, 0.16, 0.34, 0.5]],
  // Ansuz: a message.
  [[-0.2, -0.5, -0.2, 0.5], [-0.2, 0.5, 0.28, 0.2], [-0.2, 0.16, 0.28, -0.14]],
  // Gebo: a gift, an exchange.
  [[-0.34, -0.5, 0.34, 0.5], [0.34, -0.5, -0.34, 0.5]],
  // Ingwaz.
  [[0, -0.4, 0.36, 0], [0.36, 0, 0, 0.4], [0, 0.4, -0.36, 0], [-0.36, 0, 0, -0.4]],
  // Raido: a journey.
  [[-0.22, -0.5, -0.22, 0.5], [-0.22, 0.5, 0.26, 0.24], [0.26, 0.24, -0.22, 0], [-0.22, 0, 0.3, -0.5]],
  // Mannaz: people.
  [[-0.34, -0.5, -0.34, 0.5], [0.34, -0.5, 0.34, 0.5], [-0.34, 0.5, 0.34, 0.02], [0.34, 0.5, -0.34, 0.02]],
  // Kenaz: a torch.
  [[0.24, 0.5, -0.22, 0], [-0.22, 0, 0.24, -0.5]],
  // Dagaz: daybreak.
  [[-0.36, -0.5, -0.36, 0.5], [0.36, -0.5, 0.36, 0.5], [-0.36, 0.5, 0.36, -0.5], [0.36, 0.5, -0.36, -0.5]],
  // Laguz: water.
  [[-0.1, -0.5, -0.1, 0.5], [-0.1, 0.5, 0.26, 0.16]],
  // Wunjo: joy.
  [[-0.2, -0.5, -0.2, 0.5], [-0.2, 0.5, 0.24, 0.24], [0.24, 0.24, -0.2, -0.02]],
]

/** A turned profile with UVs in world units. The lathe's own run once around
 *  the rim, which would smear a grain texture into streaks. */
function turned(profile: Point[]) {
  const geometry = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    SIDES,
  )
  const position = geometry.getAttribute("position")
  const uv = geometry.getAttribute("uv")
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) + position.getY(i) * 0.7, position.getZ(i) + position.getY(i) * 0.7)
  }
  return geometry
}

/** Pale grey and some grit. Not paintRockVariation, which paints this island's
 *  near-black navy boulders; only its noise is borrowed. */
function stoneTexture() {
  const N = 256
  const data = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const broad = noise2D(x / 37, y / 37)
      const fine = noise2D(x / 5, y / 5)
      const grit = noise2D(x * 1.7, y * 1.7)
      const v = 214 * (0.78 + broad * 0.14 + fine * 0.08 + grit * 0.1 - (grit > 0.93 ? 0.16 : 0))
      data.set([v * 0.99, v, v, 255], (y * N + x) * 4)
    }
  }
  const texture = new THREE.DataTexture(data, N, N)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

/** A chisel stroke between two points on a horizontal face at `y`. */
function stroke([x0, z0]: Point, [x1, z1]: Point, y: number, width: number) {
  const length = Math.hypot(x1 - x0, z1 - z0)
  const geometry = new THREE.PlaneGeometry(length + width * 0.7, width)
  geometry.rotateX(-Math.PI / 2)
  geometry.rotateY(-Math.atan2(z1 - z0, x1 - x0))
  geometry.translate((x0 + x1) / 2, y, (z0 + z1) / 2)
  return geometry
}

function flatRing(inner: number, outer: number, y: number) {
  const geometry = new THREE.RingGeometry(inner, outer, SIDES, 1)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, y, 0)
  return geometry
}

function wall(r: number, from: number, to: number) {
  const geometry = new THREE.CylinderGeometry(r, r, to - from, SIDES, 1, true)
  geometry.translate(0, (from + to) / 2, 0)
  return geometry
}

/** Where rune `i` is cut, and which way is up for it (toward the centre). */
function seat(i: number) {
  const a = Math.PI / 2 + (i / RUNES.length) * Math.PI * 2
  const x = Math.cos(a)
  const z = Math.sin(a)
  return { at: [x * RUNE_RADIUS, z * RUNE_RADIUS] as Point, up: [-x, -z] as Point, angle: a }
}

function carving() {
  const cuts: THREE.BufferGeometry[] = []
  const y = LOWER.top + 0.004
  RUNES.forEach((rune, i) => {
    const { at, up } = seat(i)
    const right: Point = [-up[1], up[0]]
    const place = (x: number, v: number): Point => [
      at[0] + (right[0] * x + up[0] * v) * RUNE_HEIGHT,
      at[1] + (right[1] * x + up[1] * v) * RUNE_HEIGHT,
    ]
    for (const [x0, y0, x1, y1] of rune) cuts.push(stroke(place(x0, y0), place(x1, y1), y, RUNE_STROKE))
  })
  // A groove around the lower step, and the cube out of the site's logo on top.
  cuts.push(flatRing(LOWER.r - 0.065, LOWER.r - 0.045, y))
  const top = DISC.top + 0.004
  const corner = (i: number, r: number): Point => {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    return [Math.cos(a) * r, Math.sin(a) * r]
  }
  cuts.push(flatRing(DISC.r - 0.1, DISC.r - 0.078, top))
  for (let i = 0; i < 6; i++) {
    cuts.push(stroke(corner(i, 0.22), corner(i + 1, 0.22), top, RUNE_STROKE * 0.8))
    if (i % 2 === 0) cuts.push(stroke([0, 0], corner(i, 0.22), top, RUNE_STROKE * 0.8))
  }
  return mergeGeometries(cuts.map((g) => g.toNonIndexed())) as THREE.BufferGeometry
}

/** Light standing up out of the stone: a pair of crossed sheets at each rune.
 *
 *  `aEdge` runs -1..1 across a sheet so the shader can feather it, `aRise`
 *  0..1 up it, and `aBeat` sets each rune flickering out of step. */
function beams() {
  const pieces: THREE.BufferGeometry[] = []
  const tag = (g: THREE.BufferGeometry, edge: (i: number) => number, strength: number, beat: number) => {
    const n = g.getAttribute("position").count
    const uv = g.getAttribute("uv")
    const e = new Float32Array(n)
    const r = new Float32Array(n)
    const k = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      e[i] = edge(i)
      r[i] = uv.getY(i)
      k.set([strength, beat], i * 2)
    }
    g.setAttribute("aEdge", new THREE.BufferAttribute(e, 1))
    g.setAttribute("aRise", new THREE.BufferAttribute(r, 1))
    g.setAttribute("aBeat", new THREE.BufferAttribute(k, 2))
    return g.toNonIndexed()
  }

  RUNES.forEach((_, i) => {
    const { at, angle } = seat(i)
    const height = 0.85 + ((i * 7) % 5) * 0.14
    for (const turn of [0, Math.PI / 2]) {
      const sheet = new THREE.PlaneGeometry(0.34, height, 1, 6)
      const uv = sheet.getAttribute("uv")
      sheet.translate(0, height / 2, 0)
      sheet.rotateY(-angle + turn)
      sheet.translate(at[0], LOWER.top + 0.01, at[1])
      pieces.push(tag(sheet, (v) => uv.getX(v) * 2 - 1, 1, i * 1.7))
    }
  })
  return mergeGeometries(pieces) as THREE.BufferGeometry
}

/** NOT additive. Half this island's day is a pale sky, and adding orange to
 *  near-white gives white. Blended over it, it stays orange. */
function beamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uStrength: { value: 1 }, uTime: { value: 0 } },
    vertexShader: `
      attribute float aEdge;
      attribute float aRise;
      attribute vec2 aBeat;
      varying float vEdge;
      varying float vRise;
      varying vec2 vBeat;
      varying vec3 vNormalView;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vEdge = aEdge;
        vRise = aRise;
        vBeat = aBeat;
        vNormalView = normalMatrix * normal;
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uStrength;
      uniform float uTime;
      varying float vEdge;
      varying float vRise;
      varying vec2 vBeat;
      varying vec3 vNormalView;
      varying vec3 vView;
      void main() {
        float facing = abs(dot(normalize(vNormalView + 1e-5), normalize(vView)));
        // Clamped, both of them. Multisampling extrapolates a varying past the
        // edge of its triangle, pow() of a negative is NaN, and one NaN pixel
        // through the bloom chain is a black screen.
        float edge2 = min(vEdge * vEdge, 1.0);
        float across = exp(-edge2 * 5.0) * (1.0 - edge2);
        float up = pow(clamp(1.0 - vRise, 0.0, 1.0), 1.7);
        float flicker = 0.84 + 0.16 * sin(uTime * 1.9 + vBeat.y);
        float alpha = vBeat.x * across * up * flicker * uStrength * smoothstep(0.0, 0.55, facing);
        // Hot at the root, the accent by the time it thins out.
        vec3 colour = mix(vec3(1.0, 0.16, 0.012), vec3(2.6, 0.45, 0.01), up * across);
        gl_FragColor = vec4(colour, clamp(alpha, 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
  })
}

/** The lower two steps and everything under them, as one turned piece. */
function steps() {
  return turned([
    [FOOT.r + 0.05, -0.8],
    [FOOT.r, FOOT.top - CHAMFER],
    [FOOT.r - CHAMFER, FOOT.top],
    [LOWER.r - LIP, FOOT.top],
    [LOWER.r - LIP, FOOT.top + SLOT],
    [LOWER.r, FOOT.top + SLOT],
    [LOWER.r, LOWER.top - CHAMFER],
    [LOWER.r - CHAMFER, LOWER.top],
    [UPPER.r - LIP, LOWER.top],
    [UPPER.r - LIP, LOWER.top + SLOT],
    [UPPER.r, LOWER.top + SLOT],
    [UPPER.r, UPPER.top - CHAMFER],
    [UPPER.r - CHAMFER, UPPER.top],
    [0, UPPER.top],
  ])
}

function build() {
  return {
    stone: stoneTexture(),
    steps: steps(),
    disc: turned([
      [0, DISC.bottom],
      [DISC.r, DISC.bottom],
      [DISC.r, DISC.top - CHAMFER],
      [DISC.r - CHAMFER, DISC.top],
      [0, DISC.top],
    ]),
    seams: mergeGeometries([
      wall(DISC.r - LIP, UPPER.top, DISC.bottom),
      wall(UPPER.r - LIP + 0.004, LOWER.top, LOWER.top + SLOT),
      wall(LOWER.r - LIP + 0.004, FOOT.top, FOOT.top + SLOT),
    ]) as THREE.BufferGeometry,
    carving: carving(),
    beams: beams(),
    // Light lying on each tread, from the slot outward.
    wash: mergeGeometries([
      washRing(DISC.r - LIP, UPPER.r, UPPER.top + 0.005),
      washRing(UPPER.r - LIP, LOWER.r, LOWER.top + 0.003),
      washRing(LOWER.r - LIP, FOOT.r + 0.05, FOOT.top + 0.003),
    ]) as THREE.BufferGeometry,
  }
}

function washRing(inner: number, outer: number, y: number) {
  const geometry = new THREE.RingGeometry(inner, outer, SIDES, 8)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, y, 0)
  const position = geometry.getAttribute("position")
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    const t = THREE.MathUtils.clamp((Math.hypot(position.getX(i), position.getZ(i)) - inner) / (outer - inner), 0, 1)
    colors.fill((1 - t) ** 2, i * 3, i * 3 + 3)
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3))
  return geometry
}

/** `light.seam` is 0 to 1-ish, read every frame. */
export function RuneStone({ light }: { light: { seam: number } }) {
  const [parts] = useState(build)
  const [fog] = useState(beamMaterial)
  const seams = useRef<THREE.MeshBasicMaterial>(null)
  const cut = useRef<THREE.MeshBasicMaterial>(null)
  const wash = useRef<THREE.MeshBasicMaterial>(null)
  const shafts = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>(null)

  useFrame((state) => {
    const { seam } = light
    seams.current?.color.copy(HOT).multiplyScalar(0.5 + seam * 0.7)
    cut.current?.color.copy(HOT).multiplyScalar(0.4 + seam * 0.6)
    wash.current?.color.copy(LIGHT).multiplyScalar(0.3 + seam * 0.5)
    if (shafts.current) {
      const { uniforms } = shafts.current.material
      uniforms.uStrength.value = 0.45 + seam * 0.55
      uniforms.uTime.value = state.clock.elapsedTime
    }
  })

  return (
    <>
      <mesh geometry={parts.steps} castShadow receiveShadow>
        <meshStandardMaterial map={parts.stone} roughness={1} flatShading side={THREE.DoubleSide} emissive="#c9cccb" emissiveIntensity={FLOOR} />
      </mesh>
      <mesh geometry={parts.disc} castShadow receiveShadow>
        <meshStandardMaterial map={parts.stone} roughness={1} flatShading side={THREE.DoubleSide} emissive="#c9cccb" emissiveIntensity={FLOOR} />
      </mesh>
      <mesh geometry={parts.seams}>
        <meshBasicMaterial ref={seams} toneMapped={false} />
      </mesh>
      <mesh geometry={parts.carving}>
        <meshBasicMaterial ref={cut} toneMapped={false} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
      </mesh>
      <mesh geometry={parts.wash}>
        <meshBasicMaterial
          ref={wash}
          vertexColors
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={shafts} geometry={parts.beams} material={fog} renderOrder={1} />
    </>
  )
}

const SPILL_SEGMENTS = 60
const SPILL_RINGS = 14
const SPILL_REACH = 1
const DOWN = new THREE.Vector3(0, -1, 0)

/** The light on the grass around the stone, laid over the real ground.
 *
 *  Every vertex is dropped onto the terrain once, when it has loaded. A flat
 *  disc would be under the hill on one side and in the air on the other, and
 *  a point light would do it properly at the cost of a light in every material
 *  on the island.
 *
 *  Placed in WORLD space: mount it outside any group that moves. */
export function RuneSpill({ position, light }: { position: [number, number, number]; light: { seam: number } }) {
  const mesh = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null)
  const laid = useRef(false)
  const [blank] = useState(() => {
    // From well inside the footing, which hides the start of it.
    const geometry = new THREE.RingGeometry(FOOT.r - 0.5, FOOT.r + SPILL_REACH, SPILL_SEGMENTS, SPILL_RINGS)
    geometry.rotateX(-Math.PI / 2)
    return geometry
  })

  useFrame((state) => {
    const node = mesh.current
    if (!node) return
    if (!laid.current) {
      const terrain = state.scene.getObjectByName("island-terrain")
      if (!terrain?.children.length) return
      const caster = new THREE.Raycaster()
      const from = new THREE.Vector3()
      const facing = new THREE.Vector3()
      const points = blank.getAttribute("position")
      const colors = new Float32Array(points.count * 3)
      terrain.updateWorldMatrix(true, true)
      for (let i = 0; i < points.count; i++) {
        const x = points.getX(i)
        const z = points.getZ(i)
        from.set(position[0] + x, position[1] + 1.2, position[2] + z)
        caster.set(from, DOWN)
        caster.far = 3
        // The ground, not the boulders standing on it.
        const hit = caster.intersectObject(terrain, true).find(({ object }) => {
          const { material } = object as THREE.Mesh
          return !Array.isArray(material) && material.name.startsWith("Isle")
        })
        points.setY(i, (hit ? hit.point.y - position[1] : -0.8) + 0.035)
        const t = THREE.MathUtils.clamp((Math.hypot(x, z) - FOOT.r) / SPILL_REACH, 0, 1)
        // Not down the cliffs, where the ring's triangles are too long to lie
        // flat on anything.
        const steep = hit?.face ? 1 - facing.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).y : 1
        const ledge = hit
          ? (1 - THREE.MathUtils.smoothstep(position[1] - hit.point.y, 1.1, 1.7)) * (1 - THREE.MathUtils.smoothstep(steep, 0.22, 0.45))
          : 0
        colors.fill(ledge * (1 - t) ** 2.2, i * 3, i * 3 + 3)
      }
      points.needsUpdate = true
      blank.setAttribute("color", new THREE.BufferAttribute(colors, 3))
      blank.computeBoundingSphere()
      node.visible = laid.current = true
    }
    node.material.color.copy(LIGHT).multiplyScalar(0.3 + light.seam * 0.45)
  })

  return (
    <mesh ref={mesh} geometry={blank} position={position} visible={false}>
      <meshBasicMaterial
        vertexColors
        transparent
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-1}
        polygonOffsetUnits={-1}
        toneMapped={false}
      />
    </mesh>
  )
}
