/** The frame the camera is actually looking through, republished every frame
 *  by CameraController, which owns the lens.
 *
 *  Module state rather than an atom: it changes whenever the window does and
 *  is read inside frame callbacks, and a React render per change would be
 *  absurd. The defaults are a 16:10 window on the island lens, so a reader
 *  that comes before the first frame gets something sensible. */
export const cameraFrame = {
  /** tan of the vertical half-angle. Multiply by a distance to get the
   *  half-height of the frame at that distance, in world units. */
  tanV: 0.4663,
  /** width / height of the canvas. */
  aspect: 1.6,
  /** Whether the picture is narrow enough to need its own composition rather
   *  than a scaled-down version of the wide one. See PORTRAIT_ASPECT. */
  portrait: false,
}

/** Below this aspect the frame counts as portrait.
 *
 *  Deliberately an ASPECT and not a width in pixels: a landscape iPhone is
 *  844px wide. What decides whether two things fit side by side is the shape
 *  of the frame, not how many pixels it has. 0.9 rather than 1.0, as a wide
 *  layout stops having room some way before the picture is square. */
export const PORTRAIT_ASPECT = 0.9

export function publishCameraFrame(fovDegrees: number, aspect: number) {
  cameraFrame.tanV = Math.tan((fovDegrees * Math.PI) / 360)
  cameraFrame.aspect = aspect
  cameraFrame.portrait = aspect < PORTRAIT_ASPECT
}

/** Half-height of the frame in world units at a given distance from the camera. */
export function frameHalfHeight(distance: number) {
  return Math.max(0, distance) * cameraFrame.tanV
}
