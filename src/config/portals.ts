/** What each portal contains, and where it goes.
 *
 *  The journey exists to arrive at these, and for a long time all of them held
 *  the same `earth.glb` at three different scales with another artist's name
 *  printed on the face -- a credit inherited verbatim from the drei portals
 *  example, where it belongs to that example's pickles/tea/orange models. The
 *  arrival was the one part of the experience nobody had designed.
 *
 *  One table so a destination cannot drift out of step with itself: the rail,
 *  the ring marker, the portal face and the panel behind it all read from here.
 */

/** The island waypoint a portal stands in front of.
 *
 *  `moon-island` is a destination with NO portal: the contact hologram stands
 *  there instead. See config/contact.ts. */
export type PortalHotspotId = "left-tree" | "upper"

/** Which interior renders inside the portal's own scene. */
export type PortalInteriorKind = "points" | "water" | "avatar" | "globe" | "minigame" | "vr" | "categories" | "empty"

export type PortalDestination =
  /** Entering offers a link out to another page. */
  | { kind: "route"; href: string; label: string }
  /** Entering shows a gallery of places, and the panel is driven by what you
   *  hover rather than by this table.
   *
   *  Each pin carries its own link. config/places.ts is the content. */
  | { kind: "places" }
  /** Entering offers the kinds of work, one at a time, with arrows between
   *  them; the name of the one in front is the link. config/projects.ts
   *  PROJECT_CATEGORIES is the content. */
  | { kind: "categories" }
  /** Entering shows nothing at all, because the interior IS the destination.
   *
   *  The shelved pool is the case: a link there would be telling you to go and
   *  see the thing you are looking at. */
  | { kind: "none" }

export interface PortalDefinition {
  /** Matches Card.tsx's `/item/:id` route. */
  id: string
  hotspotId: PortalHotspotId
  /** What the ring markers, the rails and the minimap call it. */
  title: string
  /** The portal scene's background once its light comes up. */
  bg: string
  interior: PortalInteriorKind
  destination: PortalDestination
}

// ---------------------------------------------------------------------------
// THINGS ONLY YOU CAN FILL IN
//
// Two answers came back without their specifics and I would not invent either.
// Both live here, together, so they are one edit rather than a hunt:
//
//   1. CONTACT_LINKS is now real -- nothing to do there.
//   2. ABOUT_PARAGRAPHS below is the About Me tab's copy. Replacing it is this
//      one array -- nothing else moves.
// ---------------------------------------------------------------------------

/** The real ones, supplied by Erik. Published deliberately and on request --
 *  putting an address on a public site is the site owner's call, which is why
 *  these sat as declared placeholders rather than being guessed at. */
export const CONTACT_LINKS: { label: string; href: string }[] = [
  { label: "Email", href: "mailto:erikedmonds2019@u.northwestern.edu" },
  { label: "GitHub", href: "https://github.com/erik-edmonds" },
  { label: "LinkedIn", href: "https://www.linkedin.com/in/erik-edmonds/" },
]

/** The About Me tab's copy (layout/SiteMenu.tsx).
 *
 *  Every line here is true of what is in this repository or of what Erik has
 *  said. Nothing about employers, dates or titles appears, by his choice: the
 *  tab is prose, and the career detail is something to ask Brema for. */
export const ABOUT_PARAGRAPHS: string[] = [
  "Data scientist. I work where a model has to meet the world — scenes reconstructed from photographs, driving policies tested in simulation, detectors scored on the cases that actually matter.",
  "Also a digital nomad and a certified scuba diver, which between them explain most of the choices made on this island.",
  "Available for freelance and contract work.",
]

export const PORTALS: PortalDefinition[] = [
  {
    id: "01",
    hotspotId: "left-tree",
    title: "Projects",
    bg: "#000000",
    // THE WATER IS SHELVED, NOT DELETED.
    //
    // `WaterInterior` and its whole subsystem (components/canvas/water/,
    // FishSchool, config/pool.ts) stay in the tree and stay compiling; they
    // are simply unreferenced now, exactly as `PointCloudInterior` has been.
    // Changing this one line is the entire detachment, and putting it back is
    // the entire restoration.
    //
    // What replaced it was a VR headset you could walk up to, and what
    // replaces that is a turntable of the kinds of work -- the headset is now
    // one of three, each the way on to its own kind.
    interior: "categories",
    destination: { kind: "categories" },
  },
  // THERE IS NO "02", AND THE GAP IS DELIBERATE. It was Reconstruction, on the
  // moon island, opening /detection -- which is on the /projects page with
  // everything else now. Contact stands in its place, as an object in the world
  // rather than a window onto one. "03" keeps its id because /item/03 is a URL
  // people can have shared.
  {
    id: "03",
    hotspotId: "upper",
    title: "Mini-Game!",
    bg: "#000000",
    // EMPTY FOR NOW. This held the racing game's track and car, turning
    // slowly; the game moved to the Projects portal, as the controller on its
    // turntable, and what goes in here is still to come. MiniGameInterior stays
    // in the tree, and "minigame" here brings it back.
    interior: "empty",
    // No link either: the game is reached from Projects now. The contact
    // links that this portal once offered live in CONTACT_LINKS, and the
    // contact hologram renders from them.
    destination: { kind: "none" },
  },
]

export const portalById = (id: string | null) =>
  id ? PORTALS.find((p) => p.id === id) ?? null : null
