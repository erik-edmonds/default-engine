/** Christmas mode: where things go and how much of them there is.
 *
 *  Fit values are in the avatar's `head` bone space (base.glb), measured
 *  against the idle pose from front, three-quarter and side views. The bone
 *  carries the avatar's 1.4 scale, so one unit here is 1.4 in the world. */

export interface Fit {
  position: [number, number, number]
  /** Which way the model is turned, inside the tilt. */
  rotation: [number, number, number]
  /** How the turned model is leaned on the head, applied outside the turn,
   *  so leaning it never swings where it points. */
  tilt?: [number, number, number]
  scale: number
}

/** Perched on top of his afro rather than pulled down over it: the brim rests
 *  on the hair at about the height of its top edge, centred over it (the hair
 *  sits a little behind the bone, hence z), and the head itself is left
 *  alone. Turned a quarter so the tail, which the model hangs straight back,
 *  flops out to his left where the camera sees it, then rolled about 17
 *  degrees toward that side and leaned back about 12, so the brim lifts off
 *  his brow. Just wide enough to cover the top of the hair. */
export const HAT_FIT: Fit = {
  position: [0, 0.36, -0.028],
  rotation: [0, -Math.PI / 2, 0],
  tilt: [-0.21, 0, 0.3],
  scale: 0.855,
}

/** The model's own node turns it 26 degrees off square (gltfjsx's 2.687 rad
 *  about its up axis, rather than pi), so this turns it back: the half turn
 *  plus 0.455, which leaves its two sides at the same depth. Its origin sits
 *  at its bottom edge, hence y and z. x is measured, not eyeballed: the
 *  beard's left-right midpoint on the face's centre line, which runs through
 *  the nose tip at x -0.008 in head-bone space. */
export const BEARD_FIT: Fit = { position: [-0.008, -0.336, -0.2], rotation: [0, Math.PI + 0.455, 0], scale: 0.0245 }

/** Falling snow. Counts per quality level: the box is about 40 x 24 x 40
 *  around the camera, so even the high count is far denser than the
 *  reference's 15,000 flakes over a 2000-unit box: a steady snowfall you
 *  notice at once. Flakes stay small, so it never hides the name or the
 *  markers. */
export const SNOW_COUNT = { high: 5400, medium: 3300, low: 1800 } as const
/** Size of the box of snow kept around the camera, world units. */
export const SNOW_BOX: [number, number, number] = [40, 24, 40]
/** Flake diameter in world units, before the per-flake spread (0.6 to 1.4x). */
export const SNOW_FLAKE_SIZE = 0.065
/** The largest a flake may draw, CSS pixels, so one passing the lens never
 *  fills a corner of the screen. */
export const SNOW_MAX_PX = 26

/** The pine with presents: where it stands (x, z; its height comes from the
 *  island under it), which way it faces, and how big. It takes the near
 *  palm's place, the leftmost tree from the home camera, while the palms
 *  step aside. The model puts the tree at its origin and the gifts out along
 *  its +x, so the yaw (about 260 degrees) points the pile from the trunk
 *  toward the camera, down the open sand between the chair and the beach's
 *  western edge: the most level ground near the palm and clear of him. */
export const TREE_SPOT = { x: -2.92, z: -1.57, yaw: (260 * Math.PI) / 180, scale: 1.5 }

/** THE SWAP, as stretches of festiveRun.amount (a constant rate, so these are
 *  slices of FESTIVE_FADE_SECONDS). The palms go one after another, far to
 *  near: each winds up, then whirls down into the sand at its trunk, and goes
 *  out in a burst of gold sparkles and snow. The tree spins up out of the
 *  last burst, where the near palm stood, and the hat and beard pop on as it
 *  lands. Going out, all of it runs backward: the tree whirls away, then
 *  sparkles gather and each palm unwinds back up out of them. */
export const SWAP = {
  /** Where each palm starts to go, by its name in Scene.tsx. */
  palms: { "palm-right": 0, "palm-left": 0.12, "palm-near": 0.24 } as Record<string, number>,
  /** How long one palm takes, wind-up included. */
  palmSpan: 0.32,
  /** Each burst starts as its palm begins to whirl (the spiral climbs round
   *  it while it spins), and lasts this long. */
  burstLead: 0.16,
  burstSpan: 0.42,
  tree: [0.52, 0.94] as [number, number],
  dress: [0.62, 1] as [number, number],
  /** Santa's team appears out of a sparkle burst in the sky, Rudolph first
   *  and the sleigh last, and goes back into one. */
  team: [0.6, 0.98] as [number, number],
}

/** Santa's sleigh team (models from scripts/blender/santa_team.py), flying a
 *  wide loop round the island while the mode is on.
 *
 *  The loop is an ellipse about a point behind the island, low at the front
 *  where it passes nearest the camera (so it stays under the top of the
 *  frame) and high at the back (so it shows above the island there). Going
 *  round from the front it heads +x, so the near pass crosses the screen
 *  left to right. The team follows the curve like a train: each animal at
 *  its own distance along it, facing along it, leaning into the turn. */
export const SLEIGH_FLIGHT = {
  center: { x: 0, z: -3.5 },
  radius: { x: 9.5, z: 6.5 },
  altitude: { front: 2.6, back: 5.8 },
  /** World units a second along the loop: about half a minute a lap. */
  speed: 1.8,
  /** Model units to world. The reindeer model stands 3.9 tall, antlers
   *  included, so they fly at about 0.86. */
  scale: 0.22,
  /** Model units ahead of the sleigh's centre: the four pairs, then Rudolph
   *  alone. Evened out from the source scene's layout (5.2, 8.2, 11.2, 13.7,
   *  16.9) to leave a little air between rows in flight. */
  rows: [5.2, 8.5, 11.8, 15.1],
  rudolph: 18.4,
  /** How far each animal of a pair is from the centre line, model units. */
  pairSpread: 1.45,
  /** Height of the bodies above the hooves, model units: what rides on the
   *  curve, so the team's middle follows it, not its feet. */
  body: 1.5,
  /** Lean into the turns: up is tipped toward the turn's centre by this times
   *  the curvature. About 20 degrees at the ends of the loop. */
  bank: 3,
  /** Rein thickness and sag, world units and a share of each span's length. */
  rein: { radius: 0.012, sag: 0.05 },
}

/** The far end of the gift pile, in the model's own units, and where that
 *  lands on the beach. */
const PILE_END = { x: 1.75, z: -0.25 }
const pileEnd = {
  x: TREE_SPOT.x + TREE_SPOT.scale * (PILE_END.x * Math.cos(TREE_SPOT.yaw) + PILE_END.z * Math.sin(TREE_SPOT.yaw)),
  z: TREE_SPOT.z + TREE_SPOT.scale * (-PILE_END.x * Math.sin(TREE_SPOT.yaw) + PILE_END.z * Math.cos(TREE_SPOT.yaw)),
}

/** The blanket of real snow over the main island's beach, after the Three.js
 *  Journey lesson's thick snow floor: centre (x, z) and a radius that takes
 *  in the whole island top. It rises where the dusting is white (see
 *  lib/snowCover.ts) and only on the island's own ground mesh, so it opens
 *  around the chair, the ball, the surfboard and the rest by itself. */
export const BLANKET = { x: 0, z: -0.2, r: 6.8 }
/** Snow depth at full cover, world units. */
export const BLANKET_DEPTH = 0.25
/** The name of the beach's ground mesh in merged.glb: the only thing the
 *  blanket lies on. Every prop modelled into the island is a separate mesh. */
export const BLANKET_GROUND = "Island"

/** Where the blanket is pressed down around things standing on the beach
 *  that are not part of the island model: a centre (x, z), a radius, and
 *  for a trodden path an end point `to`. Snow thins from the rim in to
 *  nothing at half the radius.
 *
 *  His path runs from his feet toward the front of the beach, along the home
 *  camera's line of sight: the camera looks across the sand so nearly level
 *  with it that the ground in front of him clears the line to his soles by
 *  only a few centimetres for two and a half units, and any snow there would
 *  hide his shoes. Read as the track he made walking up. */
export const PRESS_SPOTS: { x: number; z: number; r: number; to?: { x: number; z: number } }[] = [
  { x: -1.3, z: 1.0, r: 0.9, to: { x: -1.8, z: 3.9 } }, // the avatar and his path
  { x: -0.16, z: 0.99, r: 0.8 }, // the guitar
  { x: TREE_SPOT.x, z: TREE_SPOT.z, r: 1.6, to: pileEnd }, // the tree and its gifts
]

/** Thick snow drifts on the floating islands, where there is no blanket:
 *  centre (x, z) and radius, world units, picked from a top-down map of the
 *  island's heights and slopes. Each sits on flat ground clear of the
 *  hotspot markers, the portals and the hologram. Water never takes snow. */
export const DRIFT_SPOTS: { x: number; z: number; r: number }[] = [
  // The floating rock beside its river, the rock's far lobe, and the left
  // tree island's ground beside (not under) its portal, where a drift would
  // sit behind the "Double-click" hint.
  { x: -3.4, z: -18.3, r: 1.4 },
  { x: 2.5, z: -24.5, r: 1.8 },
  { x: -16.8, z: -12.4, r: 1.2 },
]
/** Snow at the middle of a drift, world units. */
export const DRIFT_DEPTH = 0.45
