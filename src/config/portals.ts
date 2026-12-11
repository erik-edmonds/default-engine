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
export type PortalInteriorKind = "points" | "water" | "avatar" | "globe" | "minigame" | "vr"

export type PortalDestination =
  /** Entering offers a link out to another page. */
  | { kind: "route"; href: string; label: string }
  /** Entering offers a set of contact links, in the scene. */
  | { kind: "links"; links: { label: string; href: string }[] }
  /** Entering tells you something, in the scene, with nowhere else to go.
   *  The paragraphs are the destination. */
  | { kind: "prose"; paragraphs: string[] }
  /** Entering offers nothing yet, and says so rather than pretending. */
  | { kind: "pending"; note: string }
  /** Entering shows a gallery of places, and the panel is driven by what you
   *  hover rather than by this table.
   *
   *  The globe portal has no fixed caption: the whole point is that each pin
   *  carries its own link, so a paragraph printed under it would be saying
   *  something about nowhere in particular. config/places.ts is the content. */
  | { kind: "places" }
  /** Entering shows nothing at all, because the interior IS the destination.
   *
   *  Models is the case: you are floating in the pool with the four projects
   *  hanging in it. A title, a blurb and a "View the work" button on top of
   *  that would be telling you to go and see the thing you are looking at. */
  | { kind: "none" }

export interface PortalDefinition {
  /** Matches Card.tsx's `/item/:id` route. */
  id: string
  hotspotId: PortalHotspotId
  /** Shown on the portal face, and the heading of the panel behind it. */
  title: string
  /** The small print under the title on the portal face. Describes what is
   *  actually inside -- which is the whole reason the old value was wrong. */
  credit: string
  /** The portal scene's background once its light comes up. */
  bg: string
  interior: PortalInteriorKind
  destination: PortalDestination
  /** One line inside the panel, before the call to action. */
  blurb: string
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

/** True while the contact links are still the placeholders above. The panel
 *  reads this and says so, rather than presenting dead links as real ones. */
export const CONTACT_LINKS_ARE_PLACEHOLDERS = CONTACT_LINKS.some(
  (l) => l.href.includes("example.com") || l.href.includes("your-handle"),
)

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
    credit: "lidar · annotated in VR",
    bg: "#06222b",
    // THE WATER IS SHELVED, NOT DELETED.
    //
    // `WaterInterior` and its whole subsystem (components/canvas/water/,
    // FishSchool, config/pool.ts) stay in the tree and stay compiling; they
    // are simply unreferenced now, exactly as `PointCloudInterior` has been.
    // Changing this one line is the entire detachment, and putting it back is
    // the entire restoration.
    //
    // What replaces it is the thing this site is now for: a VR headset you
    // can walk up to.
    interior: "vr",
    blurb: "A lidar scan you can walk through in a headset, computer vision running in your browser, and the write-ups behind them.",
    // The whole of the work rather than one scan. It went straight to
    // /scan/autzen, which left every other project reachable only by typing.
    destination: { kind: "route", href: "/projects", label: "See the projects" },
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
    credit: "drive it · R3F + cannon",
    bg: "#101820",
    // THE GAME ITSELF, not the avatar that used to stand here.
    //
    // A portal should show what is behind it, and this one showed a figure
    // with no connection to a racing game. The track and the car are the
    // same models /mini-game loads, turning slowly -- no physics world, see
    // MiniGameInterior.
    interior: "minigame",
    // A ROUTE, LIKE PROJECTS, AND FOR THE SAME REASON.
    //
    // This portal was "Contact" and offered CONTACT_LINKS. It is now the
    // mini-game, and the three things a portal says -- its title, its blurb
    // and where entering it goes -- have to agree or the panel contradicts
    // the face you pressed. The game is a full page with its own canvas and
    // physics world; it could not be the interior of a window in the island
    // scene without running a second simulation behind the first.
    //
    // The contact links did not vanish with it: CONTACT_LINKS is still the
    // one table of them, and the contact hologram renders from it.
    blurb: "A little car racing game. Drive it with WASD.",
    destination: { kind: "route", href: "/mini-game", label: "Play it" },
  },
]

export const portalById = (id: string | null) =>
  id ? PORTALS.find((p) => p.id === id) ?? null : null
