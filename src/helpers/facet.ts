import * as THREE from "three"

/** Cuts a surface into small uneven triangles, and leaves on each what a
 *  shader needs to move them as one skin: see canvas/OceanWater.ts.
 *
 *  `aOut`   which way is out, the same for every triangle meeting at a corner
 *  `aSeed`  a random number for the corner, likewise
 *  `aFace`  the middle of the triangle, and a random number for it
 *  `normal` the triangle's own, for flat light
 *
 *  Lengths are in world units; `unit` is how many of those one of the
 *  geometry's own is. */
export function facet(
  source: THREE.BufferGeometry,
  { unit = 1, edge = Infinity, jitter = 0.28 }: { unit?: number; edge?: number; jitter?: number } = {},
) {
  const random = mulberry(7)
  const at = source.getAttribute("position")
  const index = source.getIndex()
  const count = index ? index.count : at.count

  // Weld: a model splits a corner wherever its normals differ, and corners
  // that are not shared come apart as soon as they move.
  const points: THREE.Vector3[] = []
  const known = new Map<string, number>()
  const corner = (i: number) => {
    const p = new THREE.Vector3().fromBufferAttribute(at, index ? index.getX(i) : i)
    const key = p.toArray().map((n) => Math.round((n * unit) / 1e-3)).join()
    const found = known.get(key)
    if (found !== undefined) return found
    known.set(key, points.length)
    return points.push(p) - 1
  }
  let tris: [number, number, number][] = []
  for (let i = 0; i < count; i += 3) {
    const t: [number, number, number] = [corner(i), corner(i + 1), corner(i + 2)]
    if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) tris.push(t)
  }
  const original = points.length

  // Halve every edge that is too long, until none is. Whether to is decided by
  // the edge alone, so the two triangles either side of it always agree and no
  // crack opens between them.
  const longest = edge / unit
  for (let pass = 0; pass < 6; pass++) {
    const middles = new Map<string, number>()
    const middle = (a: number, b: number) => {
      if (points[a].distanceTo(points[b]) <= longest) return -1
      const key = a < b ? `${a}_${b}` : `${b}_${a}`
      const found = middles.get(key)
      if (found !== undefined) return found
      const id = points.push(points[a].clone().lerp(points[b], 0.5)) - 1
      middles.set(key, id)
      return id
    }
    const next: typeof tris = []
    for (const [a, b, c] of tris) {
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)]
      const ring = [a, ab, b, bc, c, ca].filter((id) => id >= 0)
      if (ring.length === 6) next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca])
      // Otherwise a fan from a middle, never from a corner that has a whole
      // edge beside it, which would make a triangle of no area.
      else if (ring.length > 3) {
        const start = ring.findIndex((id) => id === ab || id === bc || id === ca)
        const turned = [...ring.slice(start), ...ring.slice(0, start)]
        for (let i = 1; i < turned.length - 1; i++) next.push([turned[0], turned[i], turned[i + 1]])
      } else next.push([a, b, c])
    }
    tris = next
    if (middles.size === 0) break
  }

  const out = points.map(() => new THREE.Vector3())
  const across = new THREE.Vector3()
  const along = new THREE.Vector3()
  const face = new THREE.Vector3()
  const cross = ([a, b, c]: [number, number, number]) =>
    face.crossVectors(across.subVectors(points[b], points[a]), along.subVectors(points[c], points[a]))
  for (const t of tris) {
    cross(t)
    for (const id of t) out[id].add(face)
  }
  out.forEach((v) => v.normalize())

  // Nudge the new corners about, along the surface and not off it, or it is
  // plainly the same triangle cut in four. A nudge that would fold one of the
  // triangles round it over another, or pinch it to a sliver, is halved until
  // it doesn't.
  const round: [number, number, number][][] = points.map(() => [])
  for (const t of tris) for (const id of t) round[id].push(t)
  const upright = new THREE.Vector3()
  for (let id = original; id < points.length; id++) {
    const home = points[id].clone()
    const before = round[id].map((t) => cross(t).clone())
    const nudge = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2 * jitter * longest)
    nudge.addScaledVector(out[id], -nudge.dot(out[id]))
    for (let go = 0; go < 4; go++) {
      points[id].copy(home).add(nudge)
      const good = round[id].every((t, i) => {
        upright.copy(before[i])
        return cross(t).dot(upright) > 0.35 * upright.lengthSq()
      })
      if (good) break
      points[id].copy(home)
      nudge.multiplyScalar(0.5)
    }
  }

  const seeds = points.map(() => random())
  const n = tris.length * 3
  const position = new Float32Array(n * 3)
  const normal = new Float32Array(n * 3)
  const aOut = new Float32Array(n * 3)
  const aSeed = new Float32Array(n)
  const aFace = new Float32Array(n * 4)
  tris.forEach((t, k) => {
    cross(t).normalize()
    const [a, b, c] = t.map((id) => points[id])
    const seed = random()
    t.forEach((id, j) => {
      const v = k * 3 + j
      points[id].toArray(position, v * 3)
      face.toArray(normal, v * 3)
      out[id].toArray(aOut, v * 3)
      aSeed[v] = seeds[id]
      aFace.set([(a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3, seed], v * 4)
    })
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3))
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3))
  geometry.setAttribute("aOut", new THREE.BufferAttribute(aOut, 3))
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(aSeed, 1))
  geometry.setAttribute("aFace", new THREE.BufferAttribute(aFace, 4))
  return geometry
}

/** Seeded, so that the sea is the same sea every visit. */
function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
