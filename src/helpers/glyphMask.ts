import * as THREE from "three"

/** An SVG path as a texture the contact hologram projects.
 *
 *  Three channels, all from the same raster:
 *  - R, the mark itself, filled even-odd;
 *  - G, the mark blurred, from which the shader takes the bright rim inside
 *    the edge and the faint halo outside it;
 *  - B, whatever `back` covers, for the wash that keeps a mark with holes in
 *    it (the octocat) reading as one shape.
 *
 *  A browser fills the path, so no SVG parser and no tessellator. The blur is
 *  done here rather than with the canvas `filter`, which Safari ignores. */

const GRID = 24
/** Room round the mark for the halo, in grid units, on every side. */
export const GLYPH_PAD = 2
const RES = 256
const BLUR = 4

function fill(path: string): Uint8ClampedArray {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = RES
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return new Uint8ClampedArray(RES * RES * 4)
  const scale = RES / (GRID + GLYPH_PAD * 2)
  ctx.scale(scale, scale)
  ctx.translate(GLYPH_PAD, GLYPH_PAD)
  ctx.fillStyle = "#fff"
  ctx.fill(new Path2D(path), "evenodd")
  return ctx.getImageData(0, 0, RES, RES).data
}

/** Box blur, rows then columns, twice: close enough to a gaussian. */
function blur(src: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  let a = src
  let b = new Float32Array(src.length)
  const span = BLUR * 2 + 1
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < RES; y++) {
      for (let x = 0; x < RES; x++) {
        let sum = 0
        for (let k = -BLUR; k <= BLUR; k++) sum += a[y * RES + Math.min(RES - 1, Math.max(0, x + k))]
        b[y * RES + x] = sum / span
      }
    }
    ;[a, b] = [b, a]
    for (let y = 0; y < RES; y++) {
      for (let x = 0; x < RES; x++) {
        let sum = 0
        for (let k = -BLUR; k <= BLUR; k++) sum += a[Math.min(RES - 1, Math.max(0, y + k)) * RES + x]
        b[y * RES + x] = sum / span
      }
    }
    ;[a, b] = [b, a]
  }
  return a
}

export function glyphMask(path: string, back: string): THREE.DataTexture {
  const mark = fill(path)
  const behind = fill(back)
  const alpha = new Float32Array(RES * RES)
  for (let i = 0; i < alpha.length; i++) alpha[i] = mark[i * 4 + 3] / 255
  const soft = blur(alpha)

  const data = new Uint8Array(RES * RES * 4)
  for (let y = 0; y < RES; y++) {
    // Rows written bottom up: a plane's v runs up, a canvas's rows run down.
    const row = (RES - 1 - y) * RES
    for (let x = 0; x < RES; x++) {
      const i = y * RES + x
      const o = (row + x) * 4
      data[o] = mark[i * 4 + 3]
      data[o + 1] = Math.round(soft[i] * 255)
      data[o + 2] = behind[i * 4 + 3]
      data[o + 3] = 255
    }
  }
  const texture = new THREE.DataTexture(data, RES, RES, THREE.RGBAFormat)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
