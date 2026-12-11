/** An SVG path, as a cloud of points filling its extruded solid.
 *
 *  Rasterise, then sample. The alternative is triangulating the path and
 *  sampling its faces by area, which needs an SVG parser, a tessellator that
 *  survives self-touching contours, and separate handling for the sides. A
 *  192-pixel mask answers "is this inside" for any path a browser can fill. */

const GRID = 24
const RES = 192

/** Small, seeded, and good enough for dust: the same glyph every load, so a
 *  screenshot can be compared with the last one. */
function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Glyph {
  /** xyz triples. */
  points: Float32Array
  /** One per point: 1 for the mark itself, 0 for the orange fill behind it. */
  face: Float32Array
}

function mask(path: string): (x: number, y: number) => boolean {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = RES
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return () => false
  ctx.scale(RES / GRID, RES / GRID)
  ctx.fill(new Path2D(path), "evenodd")
  const { data } = ctx.getImageData(0, 0, RES, RES)
  return (x, y) => x >= 0 && y >= 0 && x < RES && y < RES && data[(y * RES + x) * 4 + 3] > 127
}

/** `count` points, centred on the origin, `size` across and `depth` thick.
 *  Grains sit on the SURFACE of the solid, where they can be seen, with a
 *  minority inside so that parting it with the cursor does not show an empty
 *  shell. Whatever `back` covers and `path` does not is filled too, set just
 *  back from each face: any deeper and it is lost at an angle. */
export function glyphPoints(
  path: string,
  back: string,
  count: number,
  size: number,
  depth: number,
  seed: number,
): Glyph {
  const points = new Float32Array(count * 3)
  const face = new Float32Array(count)
  const inside = mask(path)
  const behind = mask(back)
  const fill: number[] = []
  const edge: number[] = []
  const gap: number[] = []
  for (let y = 0; y < RES; y++) {
    for (let x = 0; x < RES; x++) {
      if (!inside(x, y)) {
        if (behind(x, y)) gap.push(y * RES + x)
        continue
      }
      fill.push(y * RES + x)
      if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) edge.push(y * RES + x)
    }
  }
  if (fill.length === 0) return { points, face }

  const rand = mulberry(seed)
  const px = size / RES
  // Grains go where the area is: two caps against one wall of side against
  // the fill, so a thin mark does not end up all rim.
  const caps = fill.length * px * px * 2
  const wall = edge.length * px * depth
  const core = caps * 0.15
  const hollow = gap.length * px * px * 1.6
  const total = caps + wall + core + hollow
  for (let i = 0; i < count; i++) {
    const r = rand() * total
    let from = fill
    let z = rand() - 0.5
    face[i] = 1
    if (r < hollow) {
      from = gap
      z = (z < 0 ? -1 : 1) * (0.28 + rand() * 0.12)
      face[i] = 0
    } else if (r < hollow + wall) from = edge
    else if (r < hollow + wall + caps) z = rand() < 0.5 ? -0.5 : 0.5
    const cell = from[Math.min(from.length - 1, Math.floor(rand() * from.length))]
    points[i * 3] = ((cell % RES) + rand() - RES / 2) * px
    points[i * 3 + 1] = -(Math.floor(cell / RES) + rand() - RES / 2) * px
    points[i * 3 + 2] = z * depth
  }
  return { points, face }
}
