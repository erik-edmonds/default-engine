import { STAGE_DIM } from "@/config/contact"
import {
  OPTICS_COMPANION_CONTACT,
  OPTICS_COMPANION_CONTACT_TALL,
  OPTICS_COMPANION_DROP,
  OPTICS_COMPANION_DROP_PORTRAIT,
  OPTICS_COMPANION_SCALE,
  OPTICS_DIM,
} from "@/config/optics"
import { opticsRun } from "@/helpers/optics"
import { cameraFrame } from "@/helpers/cameraFrame"

/** The house lights going down at Contact.
 *
 *  `here` is whether Contact is where the visitor is, or is on the way to;
 *  `dim` is how far down the lights have gone, 0 to 1. IslandExperience writes
 *  the first and ContactHologram the second, which is damped. */
export const stageRun = { here: false, dim: 0 }

/** What to multiply the world's own light by. The beacon's scan and the stage
 *  both turn it down, and neither all the way. */
export const litShare = () =>
  (1 - opticsRun.dim * (1 - OPTICS_DIM)) * (1 - stageRun.dim * (1 - STAGE_DIM))

/** The same for the sky. It lights itself, it is most of the picture, and the
 *  tone mapper lifts the last of it into a brown wash: so on the stage it goes
 *  further down than the rest. */
export const skyShare = () => litShare() * (1 - stageRun.dim * 0.75)

/** The same for whatever adds light over the top of the picture: the sun's
 *  disc, the aurora, haze, highlights on the water. These go right out. A
 *  fortieth of something that bright is still a wash. */
export const glowShare = () => (1 - opticsRun.dim) * (1 - stageRun.dim)

/** Where the parked beacon sits, and how big, which Contact changes. */
const contactSpot = () => (cameraFrame.portrait ? OPTICS_COMPANION_CONTACT_TALL : OPTICS_COMPANION_CONTACT)
export const companionDrop = () => {
  const drop = cameraFrame.portrait ? OPTICS_COMPANION_DROP_PORTRAIT : OPTICS_COMPANION_DROP
  return drop + (contactSpot().drop - drop) * stageRun.dim
}
export const companionScale = () => OPTICS_COMPANION_SCALE * (1 + (contactSpot().size - 1) * stageRun.dim)
