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

/** Left alone this long, the lens goes for a look round by itself, and it
 *  does so every time, not only on arrival. */
export const VISION_IDLE_SECONDS = 5
/** The look round: seconds for one hop, from a short one to one right across
 *  the screen; seconds stopped between hops; and how high a hop arcs, as a
 *  share of the screen's height. */
export const VISION_WANDER = { hop: [2.5, 4], pause: [0.6, 1.8], arc: 0.06 } as const
/** Where it may go, as shares of the screen across and down. */
export const VISION_WANDER_AREA = { left: 0.1, right: 0.9, top: 0.15, bottom: 0.8 }
/** Where it first shows when there is no pointer to show at and Erik is not in
 *  sight, as shares across and down. */
export const VISION_START = { x: 0.62, y: 0.45 }
/** Where it first shows on a touch screen: upper left, clear of the home logo,
 *  where it is seen at once and covers nothing a thumb is about to reach. */
export const VISION_START_TOUCH = { x: 0.3, y: 0.26 }

/** The beacon's blue. */
export const VISION_RIM_COLOR = "#1fb2f5"
