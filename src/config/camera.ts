/** The island camera's lens, and where the avatar stands. */

/** Vertical field of view on the island, degrees. */
export const ISLAND_FOV_Y = 50

/** The island's lens on a narrow frame.
 *
 *  The beach props are fixed world positions against a fixed lens, so a
 *  portrait frame pushes them to its left edge. Moving them to fit made the
 *  sign, the deck chair and the avatar pile into one corner ("it feels too
 *  squeezed in"), so the props stay where they were composed and the lens
 *  carries the cost: ndc scales with 1/tan(fov/2), and the sign's centre sits
 *  at ndc -1.25 on the 50-degree lens, so -1.25 * tan(25) / tan(36) = -0.80,
 *  inside the frame with room for the board's own width. */
export const ISLAND_FOV_Y_PORTRAIT = 72

/** Where the avatar rests on the island. */
export const AVATAR_BASE_POSITION: [number, number, number] = [-1.3, -1.94, 1]
