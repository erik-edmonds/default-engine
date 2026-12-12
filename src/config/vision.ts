/** The Lens: a circle of machine vision that goes where the cursor goes.
 *
 *  CALLED `vision` IN CODE, because `LensPanel` was already taken by the
 *  beacon's chat. */

/** The circle's radius, as a share of the window's shorter side and then held
 *  between two sizes in CSS pixels. */
export const VISION_RADIUS = { share: 0.17, min: 92, max: 210 }

export const visionRadius = (width: number, height: number) =>
  Math.min(VISION_RADIUS.max, Math.max(VISION_RADIUS.min, Math.min(width, height) * VISION_RADIUS.share))

/** How far a pinch can shrink it, as a share of the size above, which is also
 *  the largest it gets. Pinched on past `offBelow`, it goes away altogether,
 *  and `back` is how far a pinch the other way has to open before it returns.
 *  `step` is one press of [ or ]. */
export const VISION_SIZE = { min: 0.35, offBelow: 0.27, back: 1.3, step: 0.1 }
/** Never smaller than this in CSS pixels, so it is always more than the cursor. */
export const VISION_SMALLEST_PX = 30

/** How many points the island is measured into, and how many of them are drawn
 *  where there is less to draw them with. They are kept in a random order, so
 *  the first so many are a thinner copy of the whole and not a corner of it. */
export const VISION_POINTS = 100_000
export const VISION_POINTS_FEW = 40_000

/** Seconds for the machine view to fill the screen. */
export const VISION_FLOOD_SECONDS = 0.95
/** ...and for anybody who would rather things did not move. */
export const VISION_FADE_SECONDS = 0.15

/** Left alone this long on arrival, the lens goes for a look by itself. */
export const VISION_IDLE_SECONDS = 4
export const VISION_DRIFT_SECONDS = 4.5

/** The beacon's blue. */
export const VISION_RIM_COLOR = "#1fb2f5"
