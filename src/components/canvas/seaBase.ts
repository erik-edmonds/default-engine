import * as THREE from "three"

// The rock the island's sea sits in.
//
// The sea (New_Water in merged.glb) is a bowl of water: a flat top and an
// underside that curves down to a point, all of it the moving water shader.
// Seen from below, as the arrival's descent and the far journey stops see it,
// that underside reads as water running down the sides of nothing. This is a
// faceted rock wrapped round it, like the floating islands around it: a bank
// that rises out of the water and stands above it all the way round, grassed
// on top like the pond on the upper island, then rings that taper to a ragged
// point well below the bowl's own.
//
// The bank is steep where it crosses the water. The waves move the surface
// about 5 of these units either way, and an earlier version with a shelf just
// under the surface showed through every trough as brown patches in the sea.
// Against a wall the water just laps, and its moving edge is inside the rock.
//
// Built in the water mesh's own space and drawn with its position and scale,
// so it follows the sea wherever the sea goes. Measured from merged.glb: the
// surface is at y -3 with a radius of 185.6, and the bowl's widest rings are
// 178.6 at y -19, 162 at -45, 124 at -69, down to its point at -91.

/** [y, radius] from the inside out and down, in the water mesh's own units.
 *  The first five are the bank: its foot under the water inside the edge, the
 *  wall up through the waterline, the crest about a world unit above the
 *  water, a nearly flat top, and the shoulder outside it. The rest are the
 *  rock below, every ring outside the bowl after its facets cut the corners. */
const RINGS: readonly (readonly [number, number])[] = [
  [-16, 176],
  [4, 184],
  [13, 190],
  [11, 197],
  [5, 202],
  [-28, 197],
  [-62, 162],
  [-105, 116],
  [-150, 70],
  [-185, 32],
]
const TIP_Y = -215
const SIDES = 16

/** The upper island's own ground and grass, from merged.glb's IsleGround and
 *  IsleGreen materials. */
const ROCK = new THREE.Color().setRGB(0.52, 0.156, 0.061)
const ROCK_DEEP = new THREE.Color().setRGB(0.27, 0.085, 0.04)
const GRASS = new THREE.Color().setRGB(0.076, 0.332, 0.054)
/** The bands of faces that are grass: from the crest over the flat top to
 *  the shoulder. By band rather than by which way a face points, which left
 *  the top a patchwork of grass and rock. The inner bank, below it, is rock,
 *  like the pond's. */
const GRASS_BANDS = [2, 3]

export function createSeaBase() {
  let state = 41
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }

  const step = (Math.PI * 2) / SIDES
  // One set of bearings for the whole height, each nudged, so the facets run
  // down the rock in rough columns rather than spiralling.
  const bearing = Array.from({ length: SIDES }, (_, i) => (i + (random() - 0.5) * 0.5) * step)
  const rings = RINGS.map(([y, r], k) =>
    bearing.map((a) => {
      // The foot and the wall hold their place, so the wall stays steep
      // through the waterline. The crest and shoulder rise and fall, so the
      // top of the bank is uneven; lower down, anything goes.
      const wall = k < 2
      const bank = k < 5
      const radius = r * (wall ? 1 : bank ? 0.99 + random() * 0.03 : 0.98 + random() * 0.07)
      const a2 = a + (wall ? 0 : (random() - 0.5) * (bank ? 0.06 : 0.12))
      const lift = wall ? 0 : bank ? (random() - 0.4) * 7 : (random() - 0.5) * 8
      return new THREE.Vector3(Math.cos(a2) * radius, y + lift, Math.sin(a2) * radius)
    }),
  )
  const tip = new THREE.Vector3((random() - 0.5) * 18, TIP_Y, (random() - 0.5) * 18)

  const positions: number[] = []
  const push = (...points: THREE.Vector3[]) => points.forEach((p) => positions.push(p.x, p.y, p.z))
  for (let k = 0; k < rings.length - 1; k++) {
    const upper = rings[k]
    const lower = rings[k + 1]
    for (let i = 0; i < SIDES; i++) {
      const j = (i + 1) % SIDES
      push(upper[i], upper[j], lower[i])
      push(upper[j], lower[j], lower[i])
    }
  }
  const last = rings[rings.length - 1]
  for (let i = 0; i < SIDES; i++) push(last[i], last[(i + 1) % SIDES], tip)

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  // Not indexed, so each face keeps its own normal: flat light, cut stone.
  geometry.computeVertexNormals()

  // One colour a face, darker with depth, each a little off its neighbours;
  // grass along the top of the bank. Faces were pushed a band at a time, two
  // to a side.
  const colors: number[] = []
  const color = new THREE.Color()
  for (let f = 0; f < positions.length / 9; f++) {
    const y = (positions[f * 9 + 1] + positions[f * 9 + 4] + positions[f * 9 + 7]) / 3
    if (GRASS_BANDS.includes(Math.floor(f / (SIDES * 2)))) color.copy(GRASS)
    else color.copy(ROCK).lerp(ROCK_DEEP, THREE.MathUtils.clamp((-y - 20) / 180, 0, 1))
    color.multiplyScalar(0.88 + random() * 0.24)
    for (let v = 0; v < 3; v++) colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeBoundingSphere()
  return geometry
}
