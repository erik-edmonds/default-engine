/** The phone-video reconstructions the site knows about.
 *
 *  WHAT THIS IS. A phone video, reconstructed: structure from motion recovers
 *  where the camera was for every frame and a sparse cloud of what it saw, an
 *  open-vocabulary detector runs over the frames, and the thousands of 2D boxes
 *  that come back are fused into distinct 3D instances.
 *
 *  SCALE IS NOT METRIC UNLESS SOMETHING MAKES IT SO. Monocular structure from
 *  motion recovers geometry up to an unknown similarity transform -- the shape
 *  is right and the size is arbitrary. `units` on a manifest records which case
 *  a given reconstruction is in, and nothing in the UI prints a measurement
 *  while it says "arbitrary". Emitting centimetres from a scale-free
 *  reconstruction is the quietest way to be confidently wrong.
 */

/** Where `sfm/export.py` writes, relative to `public/`. */
export const SFM_DIR = "/sfm"

/** A reconstruction the site knows about.
 *
 *  A table rather than a directory scan: `public/` is not readable at runtime
 *  on a static export, and a missing capture should be a typed absence rather
 *  than a 404 discovered in a fetch. */
export interface SfmReconstruction {
  id: string
  /** Shown as the heading wherever this reconstruction is presented. */
  label: string
  /** What was filmed, and on what. One line. */
  credit: string
  /** True once `sfm/` has actually produced the files under `public/sfm/<id>/`.
   *
   *  THE HONEST GATE. False until a capture exists, so nothing can render an
   *  empty scene that looks like a bug. Flipping it is the last step of the
   *  pipeline, not the first step of the UI. */
  ready: boolean
}

/** The captures, in the order they were made.
 *
 *  `ready: false` is the current and correct state: the pipeline in `sfm/` is
 *  real and runnable, and no video has been shot through it yet. Nothing here
 *  claims a result that does not exist on disk. */
export const RECONSTRUCTIONS: SfmReconstruction[] = [
  {
    id: "desk",
    label: "A desk, walked around once",
    credit: "handheld phone video · global SfM · open-vocabulary detection",
    ready: false,
  },
]

export const reconstructionById = (id: string) =>
  RECONSTRUCTIONS.find((r) => r.id === id) ?? null
