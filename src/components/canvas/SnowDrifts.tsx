"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import {
  BLANKET,
  BLANKET_DEPTH,
  BLANKET_GROUND,
  DRIFT_DEPTH,
  DRIFT_SPOTS,
  PRESS_SPOTS,
} from "@/config/christmas"
import { fallMaterial, seaMaterial } from "@/components/canvas/OceanWater"
import { festiveRun } from "@/helpers/festive"
import { islandTop, useSettledIsland } from "@/helpers/settledIsland"
import { scanUniforms } from "@/lib/optics/scanMaterial"
import { snowCover, snowNoise } from "@/lib/snowCover"

/** Distance between the downward rays, world units. Fine enough that a snow
 *  edge on the beach is a slope rather than a stair. */
const SPACING = 0.15
/** A neighbour this much higher or lower is a prop or a ledge, not ground the
 *  snow can lie across. */
const STEP = 0.18
/** How far under the ground snow with no depth is tucked, so where it ends
 *  it meets the island in the dusting rather than on a visible edge. */
const TUCK = 0.04

const smooth = THREE.MathUtils.smoothstep

/** Distance from (x, z) to the segment a-b. */
function toSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax
  const dz = bz - az
  const len2 = dx * dx + dz * dz
  const t = len2 > 0 ? Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / len2, 0), 1) : 0
  return Math.hypot(x - (ax + t * dx), z - (az + t * dz))
}

/** How far the blanket is pressed down at (x, z): 1 untouched, 0 flat. */
function pressAt(x: number, z: number) {
  let k = 1
  for (const p of PRESS_SPOTS) {
    const d = toSegment(x, z, p.x, p.z, p.to?.x ?? p.x, p.to?.z ?? p.z)
    k *= smooth(d, p.r * 0.5, p.r)
  }
  return k
}

type Ground = { y: number; normalY: number; onBlanketGround: boolean }

/** One patch of thick snow, after the lesson's: a surface that follows the
 *  ground under it, pinches out against anything standing in it, and grows
 *  in with Christmas mode. Built from a grid of downward rays, once.
 *
 *  `depthAt` says how deep the snow is over a piece of ground; the blanket
 *  and the drifts differ only in that. */
function buildSnow(
  root: THREE.Object3D,
  cx: number,
  cz: number,
  r: number,
  depthAt: (x: number, z: number, d: number, g: Ground) => number,
) {
  const grid = Math.max(8, Math.ceil((2 * r) / SPACING))
  const n = grid + 1
  const at = (i: number) => (i / grid - 0.5) * 2 * r
  const ground = new Float32Array(n * n).fill(NaN)
  const depth = new Float32Array(n * n)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = cx + at(i)
      const z = cz + at(j)
      const d = Math.hypot(x - cx, z - cz) / r
      if (d > 1) continue
      const hit = islandTop(root, x, z)
      if (!hit || !hit.face) continue
      // No snow lies on the sea, the river or the dock.
      const m = (hit.object as THREE.Mesh).material as THREE.Material
      if (m === seaMaterial || m === fallMaterial || m.userData.snowless) continue
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
      ground[j * n + i] = hit.point.y
      depth[j * n + i] = depthAt(x, z, d, {
        y: hit.point.y,
        normalY: normal.y,
        onBlanketGround: hit.object.name === BLANKET_GROUND,
      })
    }
  }
  // Pinch out against props and ledges, then soften so the pinch is a slope.
  const pinched = depth.slice()
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const h = ground[j * n + i]
      if (Number.isNaN(h)) continue
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di
        const jj = j + dj
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue
        const g = ground[jj * n + ii]
        if (Number.isNaN(g) || Math.abs(g - h) > STEP) pinched[j * n + i] = 0
      }
    }
  }
  const soft = pinched.slice()
  for (let pass = 0; pass < 3; pass++) {
    const src = pass === 0 ? pinched : soft.slice()
    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i
        if (src[k] === 0) continue
        soft[k] = Math.min(src[k], (src[k] * 2 + src[k - 1] + src[k + 1] + src[k - n] + src[k + n]) / 6)
      }
    }
  }

  const positions: number[] = []
  const thick: number[] = []
  const index: number[] = []
  const vertex = new Int32Array(n * n).fill(-1)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i
      if (Number.isNaN(ground[k])) continue
      vertex[k] = positions.length / 3
      positions.push(cx + at(i), ground[k] - TUCK, cz + at(j))
      thick.push(soft[k] + (soft[k] > 0 ? TUCK : 0))
    }
  }
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const k = [j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1]
      const [a, b, c, d] = k.map((q) => vertex[q])
      if (a < 0 || b < 0 || c < 0 || d < 0) continue
      // Only cells with some snow in them: the rest would lie buried.
      if (k.every((q) => soft[q] === 0)) continue
      // Never across a prop's edge or a ledge: a cell joining a chair seat to
      // the sand under it would stand up as a thin white sheet.
      const hs = k.map((q) => ground[q])
      if (Math.max(...hs) - Math.min(...hs) > STEP) continue
      index.push(a, c, b, b, c, d)
    }
  }
  if (index.length === 0) return null
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute("aThick", new THREE.Float32BufferAttribute(thick, 1))
  g.setIndex(index)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  // Bounds at full depth, so grown snow is never culled by its flat self.
  if (g.boundingSphere) g.boundingSphere.radius += Math.max(BLANKET_DEPTH, DRIFT_DEPTH) + TUCK
  return g
}

/** The beach's blanket: as deep as the dusting is white, on the island's own
 *  ground only, a little uneven on top, and pressed down around the things
 *  standing in it. Only on the flatter top: on the slope down to the sea the
 *  low-poly facets alternate either side of "up", and a blanket there would
 *  end in a row of teeth; the dusting alone covers the slope, and the
 *  blanket finishes in a soft lip at the top of it. */
const blanketDepth = (x: number, z: number, _d: number, g: Ground) =>
  g.onBlanketGround
    ? BLANKET_DEPTH *
      snowCover(x, z, g.normalY) *
      smooth(g.normalY, 0.72, 0.86) *
      pressAt(x, z) *
      (0.8 + 0.4 * snowNoise(x * 1.3 + 40, z * 1.3))
    : 0

/** A drift on the floating islands: a soft mound, rough on top, on ground
 *  that faces up. */
const driftDepth = (x: number, z: number, d: number, g: Ground) =>
  DRIFT_DEPTH *
  Math.pow(1 - d * d, 1.4) *
  (0.7 + 0.6 * snowNoise(x * 1.3, z * 1.3)) *
  smooth(g.normalY, 0.6, 0.85)

/** Christmas snow with depth: a blanket over the beach, and a few drifts on
 *  the floating islands. */
export function SnowDrifts({ island }: { island: React.RefObject<THREE.Group | null> }) {
  const [geometries, setGeometries] = useState<THREE.BufferGeometry[]>([])
  useSettledIsland(island, (root) => {
    const built = [
      buildSnow(root, BLANKET.x, BLANKET.z, BLANKET.r, blanketDepth),
      ...DRIFT_SPOTS.map((s) => buildSnow(root, s.x, s.z, s.r, driftDepth)),
    ]
    setGeometries(built.filter((g): g is THREE.BufferGeometry => g !== null))
  })
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries])

  const material = useMemo(() => {
    // The dusting's white and its cool lift (scanMaterial.ts), so the two
    // read as one snow.
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.97, 0.99, 1.0),
      emissive: new THREE.Color(0.8, 0.88, 1.0),
      emissiveIntensity: 0.07,
      roughness: 0.9,
      flatShading: true,
    })
    // Grown from the ground by the same amount as the island's dusting, so
    // the two come and go together.
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uSnow = scanUniforms.uSnow
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aThick;\nuniform float uSnow;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y += aThick * uSnow;")
    }
    m.customProgramCacheKey = () => "snow-drift-v1"
    return m
  }, [])
  useEffect(() => () => material.dispose(), [material])

  const group = useRef<THREE.Group>(null)
  // Drawn for a couple of frames once built, while flat and tucked under the
  // sand, so the shader compiles before the mode comes in rather than
  // stalling its first frame.
  const warm = useRef(2)
  useFrame(() => {
    const g = group.current
    if (!g) return
    if (warm.current > 0 && g.children.length > 0) {
      warm.current--
      g.visible = true
      return
    }
    g.visible = festiveRun.amount > 0.001
  })

  return (
    <group ref={group} name="snow-drifts" visible={false}>
      {geometries.map((g, i) => (
        <mesh key={i} geometry={g} material={material} receiveShadow raycast={() => null} />
      ))}
    </group>
  )
}
