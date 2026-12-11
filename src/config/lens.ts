/** Everything the lens panel SAYS, separated from everything it does.
 *
 *  The panel is a chat window hanging off a glowing orb; the words in it are
 *  the part most likely to change, and the part least likely to be changed by
 *  whoever is editing the component. Keeping them here means rewording the
 *  assistant never involves opening a file full of SVG path maths.
 */

/** She has a name. The panel never prints "the assistant" or "AI" at the
 *  visitor, because a thing with a name is easier to talk to than a category.
 *
 *  Deliberately NOT baked into the `LensTurn` role union in lib/lens/ask.ts.
 *  Roles there are "assistant" and "visitor", so renaming her is this one
 *  line rather than a refactor across every file that handles a turn. */
export const LENS_ASSISTANT_NAME = "Brema"

/** The header. Says what the panel IS, not what it can do -- the chat below it
 *  does that far better than a subtitle would. */
export const LENS_HEADER = "New Chat"

export const LENS_STATUS_LABEL = {
  ready: "Ready",
  thinking: "Thinking",
  offline: "Offline",
} as const

export const LENS_PLACEHOLDER = `Ask ${LENS_ASSISTANT_NAME}`

/** Shown in her own slot when the seam throws, so an `Offline` pill never sits
 *  over an empty panel. Plain about what happened, with no apology and no
 *  advice to "try again later" that the visitor cannot act on. */
export const LENS_OFFLINE_LINE = `${LENS_ASSISTANT_NAME} can't reach her notes right now.`

/** Openers, shown only while nothing has been asked.
 *
 *  FOUR, not three -- see CLAUDE.md. More to the point, every one of them is
 *  answerable from content/lens/resume.txt as it actually stands: perception
 *  models for robot- and vehicle-mounted cameras, multi-sensor calibration,
 *  the path from labelling through deployment and drift monitoring, and the
 *  PowerPollen years. A starter prompt that the assistant cannot answer is a
 *  worse first impression than no starter prompt at all. */
export const LENS_STARTERS = [
  "What does Erik build?",
  "Which sensors has he calibrated?",
  "How does he get a model into production?",
  "What did he do at PowerPollen?",
] as const

/* ---------------------------------------------------------------------------
   SIZE.

   Fluid, not fixed. One width expression covers every viewport, because the
   phone case falls out of the clamp's floor meeting the gutter:

     min(clamp(MIN, VW, MAX), 100vw - 2 * GUTTER)

   1920 -> 820 (ceiling) | 1440 -> 634 | 1024 -> 480 (floor) | 393 -> 361.
   --------------------------------------------------------------------------- */

/** Floor. Below this the chat stops being a chat and becomes a column of
 *  two-word lines. */
export const LENS_PANEL_MIN_WIDTH = 480

/** The share of the window the panel takes while there is room for it. */
export const LENS_PANEL_VW = 44

/** Ceiling. A chat column keeps reading well up to about this; past it the
 *  eye loses the start of the next line. */
export const LENS_PANEL_MAX_WIDTH = 820

/** The gutter kept either side on a phone, matching the rest of the site's
 *  16px edge. */
export const LENS_PANEL_GUTTER = 16

/** How tall the panel gets, as a share of the viewport. The real height is
 *  this capped by `--lens-room`, which LensAnchor measures -- the space that
 *  actually exists between the orb and the top of the window. */
export const LENS_PANEL_VH = 64

/** Portrait gets a little more: the orb is smaller there (the FOV swaps to
 *  72 and its screen radius drops by a third), so there is more room above
 *  it, and a narrow column needs the height to hold the same words. */
export const LENS_PANEL_VH_PORTRAIT = 68

/** Floor, for a landscape phone where `--lens-room` is genuinely tiny. Below
 *  this the header and the input alone fill the frame. */
export const LENS_PANEL_MIN_HEIGHT = 240

/** The gap left between the orb's EDGE and the panel's lower edge, in px.
 *
 *  Measured from the edge, not the centre -- which is what the constant it
 *  replaced got wrong. 26px above the orb's CENTRE put the panel 19px INSIDE
 *  an orb whose screen radius is about 45px on a 900px-tall desktop, and the
 *  radius is not a constant: it changes with the window, and portrait swaps
 *  the FOV out from under it. LensAnchor computes the radius per frame and
 *  adds this. */
export const LENS_PANEL_CLEARANCE = 14
