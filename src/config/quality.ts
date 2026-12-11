/** The three quality levels, and everything that differs between them.
 *
 *  EVERY HANDWRITTEN EFFECT IS ON AT ALL THREE. The water, the hologram, the
 *  stone, the beams, the sky, the beacon and the glow are not in this table
 *  because they do not change. What is here is the cost of drawing them. */

export type QualityLevel = "high" | "medium" | "low"
export type QualityChoice = "auto" | QualityLevel

export interface QualityPreset {
  /** The most device pixels drawn per CSS pixel. A screen with fewer simply
   *  gets its own. 3 is as dense as any phone this will meet. */
  maxDpr: number
  /** The most pixels drawn in all, whatever the window.
   *
   *  A Mac set to a roomier size than its screen's own asks the page for more
   *  pixels than the screen has: 3420 across on a panel 2560 across, which it
   *  then shrinks back down. Every one of them was being lit, shaded and
   *  smoothed, and nobody could see the difference. */
  maxPixels: number
  /** The key light's shadow map, in texels a side. */
  shadowMap: number
  /** World-space radius below which a mesh casts no shadow. 0 is everything. */
  minCaster: number
  /** Ambient occlusion: the soft darkening in corners. */
  cornerShading: boolean
  /** SMAA. */
  edgeSmoothing: boolean
}

export const QUALITY: Record<QualityLevel, QualityPreset> = {
  high: { maxDpr: 3, maxPixels: 4.5e6, shadowMap: 2048, minCaster: 0, cornerShading: true, edgeSmoothing: true },
  medium: { maxDpr: 1.5, maxPixels: 3e6, shadowMap: 1024, minCaster: 0, cornerShading: false, edgeSmoothing: true },
  low: { maxDpr: 1, maxPixels: 2e6, shadowMap: 1024, minCaster: 1, cornerShading: false, edgeSmoothing: false },
}

export const QUALITY_LABELS: Record<QualityChoice, string> = {
  auto: "Auto",
  high: "High",
  medium: "Medium",
  low: "Low",
}

export const QUALITY_CHOICES: QualityChoice[] = ["auto", "high", "medium", "low"]

/** Best first. */
const ORDER: QualityLevel[] = ["high", "medium", "low"]

export const stepDown = (level: QualityLevel): QualityLevel =>
  ORDER[Math.min(ORDER.length - 1, ORDER.indexOf(level) + 1)]
export const stepUp = (level: QualityLevel): QualityLevel =>
  ORDER[Math.max(0, ORDER.indexOf(level) - 1)]
