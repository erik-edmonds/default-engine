import { MOON_ISLAND_VIEWPOINT_POSITION } from "@/config/positions"
import { CONTACT_LINKS } from "@/config/portals"

/** THE CONTACT HOLOGRAM: a rune stone on the moon island, and the mark of
 *  wherever you would be writing to, standing over it in grains of stone.
 *
 *  Every number that shapes it is here; components/canvas/ContactHologram.tsx
 *  is only the machinery. */

/** Where the stone stands, in world units. Toward the front of the shelf, with
 *  ground showing behind it, and 0.3 or so above the ground in the middle,
 *  because the hill climbs behind it: any lower and the back of the bottom step
 *  is underground.
 *
 *  Raycast, not eyeballed. The moon island's grass is a shelf about three
 *  units across, falling off on every side, steeper the further forward. The rock stack that
 *  used to stand here is gone (see RockTree001_29 in models/MergedScene.tsx):
 *  there is room for one thing. */
export const CONTACT_POSITION: [number, number, number] = [13.12, 3.36, -19.26]

/** Which way the stone's top faces, in world space. The ground there is
 *  [0.12, 1, -0.54]; this keeps the part of that which falls toward the
 *  viewpoint, so that the stone lies into the slope and turns its carving up
 *  to be read, and a third of the part that runs across the picture, which
 *  obeyed in full looks like it is sliding off. The foot takes up the rest. */
export const CONTACT_GROUND_NORMAL: [number, number, number] = [0.17, 1, -0.35]

/** Turned to face whoever has flown to the moon-island viewpoint. Derived, so
 *  re-aiming that viewpoint turns the hologram with it. */
export const CONTACT_YAW = Math.atan2(
  MOON_ISLAND_VIEWPOINT_POSITION.x - CONTACT_POSITION[0],
  MOON_ISLAND_VIEWPOINT_POSITION.z - CONTACT_POSITION[2],
)

/** Beyond this the cloud is a static mesh: no simulation, no upload. From the
 *  beach it is a few dozen pixels, and springs nobody can see still cost. */
export const CONTACT_LIVE_DISTANCE = 16
/** Inside this the arrows and labels can be hovered, clicked and locked on
 *  to. Tighter than the above, so they never tug at a cursor that is only
 *  passing over the moon island from somewhere else. */
export const CONTACT_REACH = 10

/** The stone's light, from 0 to 1, and how long it takes to breathe. It never
 *  goes out: the first version faded to nothing for half of every cycle, and
 *  a light you catch off is a light that is not there. */
export const CONTACT_SEAM = { low: 0.7, high: 1, period: 10 }

// --- the stage ------------------------------------------------------------

/** How much of the world's own light is left while you are here. */
export const STAGE_DIM = 0.018
/** How quickly the lights go down, and come back. */
export const STAGE_LAMBDA = 2.2
/** How thick the beams themselves are in the air. */
export const STAGE_BEAM = 0.4
/** The two lamps: where each hangs from the stone, as whoever is looking sees
 *  it (`above`, `across` to the right, and `toward` them), how wide its beam
 *  opens, and how strong it is. */
export const STAGE_LAMPS = [
  { colour: "#516b53", across: -10, above: 16, toward: 4, angle: 0.13, intensity: 1.8 },
  { colour: "#72999c", across: 10, above: 16, toward: 4, angle: 0.13, intensity: 1.7 },
]

// --- the cloud ------------------------------------------------------------

/** Grains per icon. The same number for each, because switching icons is a
 *  straight per-grain move from one set to the next. */
export const CONTACT_GRAINS = 9000
export const CONTACT_GRAINS_TOUCH = 4400
/** Fewer grains, so bigger ones: at one size for both, the octocat on a phone
 *  is mostly the palm tree behind it. */
export const CONTACT_GRAIN_RADIUS = 0.02
export const CONTACT_GRAIN_RADIUS_TOUCH = 0.027
/** Height of the glyph's centre above the stone, its size, its thickness. */
export const CONTACT_GLYPH = { y: 2.15, size: 1.4, depth: 0.14 }
/** How far the icon and its net follow the stone's lean. At 0 they stand
 *  plumb and, from the side, hang off the back of it; at 1 they are square to
 *  its face and hang off the front. */
export const CONTACT_LEAN = 0.3

/** Spring back to shape, and the drag on the way. Slightly under-damped, so
 *  the shape arrives with a little give instead of snapping shut. */
export const CONTACT_SPRING = 26
export const CONTACT_DRAG = 7
/** The cursor's reach into the cloud in world units, and how hard it pushes. */
export const CONTACT_PUSH_RADIUS = 0.42
export const CONTACT_PUSH = 46

/** Seconds to turn once, all the way round. */
export const CONTACT_TURN_SECONDS = 9
/** A name that has only just come to the middle does not open its link yet, or
 *  the second half of a double-click would. */
export const CONTACT_SETTLE_MS = 500
/** How the grains move when nothing is touching them.
 *
 *  `drift` is how far the whole surface crawls, in world units, and `speed` how
 *  fast. `loose` is how hard the wandering patches pull grains out of place.
 *  Past about twice this the LinkedIn mark stops being readable. */
export const CONTACT_ALIVE = { drift: 0.026, speed: 1.9, loose: 1.6 }
export const CONTACT_SWITCH_SECONDS = 0.9

// --- the icons ------------------------------------------------------------

export interface ContactIcon {
  label: string
  href: string
  /** SVG path on a 24-unit grid, filled even-odd. Drawn here rather than
   *  loaded: no font this site ships carries either company's mark. */
  path: string
  /** The same outline with nothing cut out of it. What the mark leaves open
   *  is filled, set back, in orange grains: without that the octocat is a hole
   *  with a palm tree in it. */
  back: string
}

const PATHS: Record<string, string> = {
  // An envelope with its flap cut through as a V.
  Email:
    "M1.5 5.4 L1.5 18.6 Q1.5 20 2.9 20 L21.1 20 Q22.5 20 22.5 18.6 L22.5 5.4 L22.5 7.1 L12 14.6 L1.5 7.1 Z M2.3 4 L21.7 4 Q22.3 4 22.2 5.1 L12 12.3 L1.8 5.1 Q1.7 4 2.3 4 Z",
  GitHub:
    "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
  LinkedIn:
    "M3 1 L21 1 Q23 1 23 3 L23 21 Q23 23 21 23 L3 23 Q1 23 1 21 L1 3 Q1 1 3 1 Z M4.6 9.3 L4.6 19.4 L7.7 19.4 L7.7 9.3 Z M6.15 4.3 A1.8 1.8 0 1 0 6.15 7.9 A1.8 1.8 0 1 0 6.15 4.3 Z M9.7 9.3 L9.7 19.4 L12.8 19.4 L12.8 14.2 Q12.8 11.9 14.4 11.9 Q16 11.9 16 14.2 L16 19.4 L19.2 19.4 L19.2 13.5 Q19.2 9.1 15.6 9.1 Q13.7 9.1 12.7 10.7 L12.7 9.3 Z",
}

const BACKS: Record<string, string> = {
  Email: "M2.9 4 L21.1 4 Q22.5 4 22.5 5.4 L22.5 18.6 Q22.5 20 21.1 20 L2.9 20 Q1.5 20 1.5 18.6 L1.5 5.4 Q1.5 4 2.9 4 Z",
  GitHub: "M12 .9 A11.4 11.4 0 1 0 12 23.7 A11.4 11.4 0 1 0 12 .9 Z",
  LinkedIn: "M3 1 L21 1 Q23 1 23 3 L23 21 Q23 23 21 23 L3 23 Q1 23 1 21 L1 3 Q1 1 3 1 Z",
}

/** Paired to CONTACT_LINKS by label, which stays the one place an address is
 *  written down. A link with no mark drawn for it is simply not an icon. */
export const CONTACT_ICONS: ContactIcon[] = CONTACT_LINKS.flatMap(({ label, href }) =>
  PATHS[label] ? [{ label, href, path: PATHS[label], back: BACKS[label] }] : [],
)
