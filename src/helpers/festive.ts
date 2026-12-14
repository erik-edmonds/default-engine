/** Christmas mode as the scene sees it.
 *
 *  `festiveOn` (StateProvider) is the switch; this is how far the scene has
 *  followed it, 0 to 1. One number that the snow, the island's dusting and
 *  drifts, the hat and beard and the tree with presents all read, so they come
 *  and go together. A plain module object for the same reason as opticsRun and
 *  stageRun: it changes every frame while easing, and a React value would
 *  re-render on each of those frames. Written only by FestiveDriver. */
export const festiveRun = { amount: 0 }

/** Seconds for the mode to come in or go out: long enough for the swap (the
 *  palms whirling away one by one, the tree spinning up), see SWAP in
 *  config/christmas.ts. */
export const FESTIVE_FADE_SECONDS = 2.6

/** How far through its own stretch [from, to] of festiveRun.amount one part
 *  of the swap is, 0 to 1. amount moves at a constant rate, so each stretch
 *  is a fixed slice of time, and as everything is a function of amount the
 *  whole sequence plays backward as the mode goes out. */
export function festiveWindow(amount: number, from: number, to: number) {
  return Math.min(1, Math.max(0, (amount - from) / (to - from)))
}
