/** Where the torches stand: one per island, and only on islands that carry a
 *  portal.
 *
 *  "I want 1 torch per island, and only on islands with portals. The torch
 *  should be visible, planted firmly on the island, on the right side of the
 *  portal." So three torches, not eight -- the fourth floating island has no
 *  portal and now has no torch either.
 *
 *  WORLD SPACE, AND MEASURED RATHER THAN EYEBALLED.
 *
 *  The floating islands are hand-placed nodes inside the gltfjsx dump
 *  `components/models/MergedScene.tsx`, under one `Sketchfab_model` subtree
 *  whose own transform is then composed with `<Merged>`'s
 *  `translate(0,-5.5,0) · rotateY(100°) · scale(3)` (Scene.tsx). There is no
 *  table of island transforms to hang children off, and two of the four
 *  island groups carry a mesh-level offset INSIDE them, so a torch added as a
 *  child of those groups hangs in open air.
 *
 *  WHY THESE ARE MEASURED FROM THE HOTSPOT AND NOT FROM THE PORTAL.
 *
 *  "Right of the portal" sounds like it should be the portal's position plus
 *  its own right vector, and that is what I tried first. It does not work,
 *  because a portal is not on its island: `portalTransformFor` puts it
 *  PORTAL_VIEW_DISTANCE in front of the VIEWPOINT -- the camera -- and the
 *  camera stands well back. Measured, by scanning every island mesh for the
 *  highest surface under each spot:
 *
 *    portal 01  [-25.91, 3.44, -16.28]   nothing below it anywhere in a
 *                                        7x7 metre grid. It floats eight
 *                                        metres clear of its island.
 *    portal 02  [ 12.46, 5.99, -20.14]   ground 0.6 below -- this one is
 *                                        close to its island.
 *    portal 03  [ -9.82, 14.82, -24.79]  ground 0.7 below at +1.5m right.
 *
 *  So the anchor is the HOTSPOT -- a point over the island by construction,
 *  since it is the ring you stand on -- stepped sideways along the PORTAL's
 *  right vector, which keeps "right" meaning right as a visitor looking at
 *  that portal sees it.
 *
 *  AND THEN CHECKED ON SCREEN, which is where the first attempt came apart
 *  twice over. Stepping two metres right put the torch at screen x 844
 *  inside a portal whose silhouette runs 588 to 955 -- behind it, not beside
 *  it, because the portal is four metres from the lens and the island is
 *  fifteen. And the height was wrong too: a scan for "the highest surface
 *  under this spot" returns the top of a TREE as readily as the ground, so
 *  the hotspot read 3.5 where the island is really 1.3. Both are settled by
 *  projecting every candidate cell from the hotspot's own camera and keeping
 *  only those that are on plausible ground AND land clear of the portal's
 *  screen box. The screen positions are quoted below so the next person can
 *  tell whether they still hold.
 */

export interface TorchSite {
  /** Which island, and therefore which portal it stands beside. */
  island: string
  /** The portal it belongs to, for readers -- unused by the code. */
  portal: string
  position: [number, number, number]
  /** Turned so the three do not read as a matched set. */
  rotationY: number
  /** Where it is seen from further off than the others. TORCH_SCALE if absent. */
  scale?: number
}

/** How big a torch is drawn. 0.8 of the model's own scale makes it about 1.9
 *  units tall, against a portal frame of 2.43 -- "the torch should be
 *  visible", and at the previous 0.6 it was a thirty-pixel sliver from the
 *  home viewpoint. Shoulder-height beside the portal is the read. */
export const TORCH_SCALE = 0.8

/** The torch model is 2.32 units tall at scale 1, so its flame sits at about
 *  0.86 of that. Derived rather than typed, so changing the scale moves the
 *  light with the fire instead of leaving it floating at the old height. */
export const TORCH_FLAME_HEIGHT = 2.32 * 0.86

export const TORCH_SITES: TorchSite[] = [
  // PLACED BY HAND, BY ERIK, as marks drawn on screenshots of each viewpoint.
  // Each is the point where a ray through the foot of the drawn torch met the
  // ground, so the surveys described above no longer apply to these three.

  // Right of the Projects portal. Twelve units from the lens, against seven
  // for the other two, and drawn the largest: hence the size.
  { island: "left-tree", portal: "01", position: [-19.61, 1.3, -12.2], rotationY: 1.3745 - Math.PI / 12, scale: 1.6 },

  // Left of the contact hologram's stone. The mark itself was over the sea;
  // this is the nearest rock to it.
  { island: "moon-island", portal: "none -- the contact hologram", position: [14.12, 3.08, -17.94], rotationY: -0.4255 - Math.PI / 12 },

  // Right of the mini-game portal, on the near slope.
  { island: "upper", portal: "03", position: [-8.21, 12.6, -22.96], rotationY: 0.6745 - Math.PI / 12 },
]
