"use client";

import * as THREE from "three";
import "@/helpers/darkLights";
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { Canvas } from "@react-three/fiber";
import { useProgress } from '@react-three/drei'
import { budgetPortalTargets } from '@/helpers/usePortalTargetBudget'
import { useAppState, raining, pointer, goHomeRequest, titleScreenActive, sfxEnabled, portalExitRequest, portalEnterRequest } from "@/helpers/StateProvider";
import { useSfx } from "@/helpers/useSfx";
import SoundToggle from "@/components/layout/SoundToggle";
import { AmbientBeds } from "@/components/layout/AmbientBeds";
import { Scene } from "@/components/canvas/Scene";
import { CameraController, type CameraControllerHandle } from "@/components/canvas/CameraController";
import { OpticsCamera } from "@/components/canvas/OpticsCamera";
import { opticsHoldsInput, opticsPhase } from "@/helpers/optics";
import { AvatarController } from "@/components/canvas/AvatarController";
import { Environment } from "@/components/canvas/Environment";
import { BLOOM_INTENSITY, bloomRun, PostEffects } from "@/components/canvas/PostEffects";
import { QualityWatch, SceneWarmup, ShadowCasters } from "@/components/canvas/SceneWarmup";
import { portalFillsFrame } from "@/helpers/portalLive";
import { initQuality, useMaxDpr, useQuality } from "@/helpers/quality";
import { useTimeOfDayCycle } from "@/helpers/useTimeOfDayCycle";
import { timeOfDay } from "@/helpers/timeOfDay";
import { PRESETS } from "@/components/canvas/environmentPresets";
import { PORTALS, portalById } from "@/config/portals";
import { PROJECT_CATEGORIES, categoryRoutes } from "@/config/projects";
import { PortalInterior } from "@/components/canvas/PortalInteriors";
import { PortalDestination } from "@/components/layout/PortalDestination";
import { ProjectSheet } from "@/components/layout/ProjectSheet";
import { openPortalId, portalLeftFrom } from "@/helpers/StateProvider";
import { SceneBoundary } from "@/components/layout/SceneBoundary";
import { SceneFallback } from "@/components/layout/SceneFallback";
import { useContextLoss } from "@/helpers/useContextLoss";
import {
  ISLAND_CAMERA_POSITION,
  ISLAND_CAMERA_ROTATION,
  UPPER_ISLAND_HOTSPOT_POSITION,
  UPPER_ISLAND_VIEWPOINT_POSITION,
  UPPER_ISLAND_VIEWPOINT_ROTATION,
  LEFT_TREE_HOTSPOT_POSITION,
  LEFT_TREE_VIEWPOINT_POSITION,
  LEFT_TREE_VIEWPOINT_ROTATION,
  MOON_ISLAND_HOTSPOT_POSITION,
  MOON_ISLAND_VIEWPOINT_POSITION,
  MOON_ISLAND_VIEWPOINT_ROTATION,
  HOME_HOTSPOT_POSITION,
} from "@/config/positions";
import { CameraHotspot } from "@/components/canvas/CameraHotspot";
import { HomeWatch } from "@/components/canvas/HomeWatch";
import { HotspotPortal, PORTAL_HEIGHT, portalTransformFor } from "@/components/canvas/HotspotPortal";
import { PortalRouteSync } from "@/components/canvas/PortalRouteSync";
import { HintAnchor } from "@/components/canvas/HintAnchor";
import { LensAnchor } from "@/components/canvas/LensAnchor";
import { SceneHint } from "@/components/layout/SceneHint";
import { LensPanel } from "@/components/layout/LensPanel";
import { useLensPanel } from "@/helpers/lensPanel";
import { CursorDriver } from "@/components/canvas/CursorDriver";
import { CameraLook } from "@/components/canvas/CameraLook";
import { JourneyPath } from "@/components/canvas/JourneyPath";
import { RainRefraction } from "@/components/canvas/RainRefraction";
import { XrTransition } from "@/components/xr/XrTransition";
import { armXr, xrArmed, xrPhase, xrRenderer } from "@/helpers/xr";
import { SceneCursor } from "@/components/layout/SceneCursor";
import { useHintDirector } from "@/helpers/useHintDirector";
import { useCoarsePointer } from "@/helpers/useCoarsePointer";
import { pointerState, setSceneInputSuppressed, trackPointer } from "@/helpers/cursor";
import { requestVisionFlood, setVisionAllowed, toggleVision } from "@/helpers/vision";
import { VisionDriver } from "@/components/canvas/VisionLens";
import { VisionHandle, VisionKeys, VisionPinch } from "@/components/layout/VisionControls";
import { VisionName } from "@/components/layout/VisionName";
import { useShortViewport } from "@/helpers/useShortViewport";
import {
  JOURNEY_SCROLL_SCREENS,
  JOURNEY_STOPS,
  JOURNEY_STOP_SCROLL,
  journeyUForScroll,
  routeBetween,
  type JourneyStopId,
} from "@/config/journey";
import { SiteMenu } from "@/components/layout/SiteMenu";
import { AchievementToast } from "@/components/layout/AchievementToast";
// Aliased: drei exports a useProgress too (the asset loader's), and it is
// already imported here for the loading screen.
import { useProgress as useAchievementProgress } from "@/helpers/achievements";
// The island's lens; CameraController widens it on a portrait frame.
import { ISLAND_FOV_Y } from "@/config/camera";

/** The camera's depth range.
 *
 *  Left at r3f's defaults (0.1 / 1000) this is a 10,000:1 ratio, and N8AO
 *  reconstructs view-space position from that depth buffer -- at the sky
 *  journey's altitude, against an 800-unit sky dome, the precision left at
 *  the far end is coarser than the 1.2-unit AO radius being asked for. Nothing
 *  in the scene is closer to the camera than the water surface inside a portal,
 *  so a half-unit near plane costs nothing and buys back four bits of depth. */
const CAMERA_NEAR = 0.5
const CAMERA_FAR = 1000
import { requestSceneFullscreen } from "@/helpers/fullscreen";
import { tweenDuration } from "@/helpers/motion";
import { stageRun } from "@/helpers/stage";
import RainScene from "@/components/canvas/RainScene";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import PhaseCube from "@/components/canvas/PhaseCube";
import { FestiveToggle } from "@/components/layout/FestiveToggle";
import { NavigationProvider } from "@/components/layout/Navigation";
import { LoadingScreen, type LoadingScreenHandle } from "@/components/layout/LoadingScreen";
import { JourneyRail } from "@/components/layout/JourneyRail";
import { ScrollHint } from "@/components/layout/ScrollHint";
import { MinimapStage } from "@/components/layout/MinimapStage";
import { MinimapMarker } from "@/components/canvas/MinimapRenderer";

// Debug

const STAMP_DURATION_MS = 420;
/** How long the ring labels stay up when the markers first appear. Long enough
 *  to read four short words, short enough not to become permanent chrome. */
const LABEL_INTRO_MS = 3500;



/* The hotspot rings and the destination viewpoints now live in
 * config/positions.ts, imported above.
 *
 * They were local to this file, and config/journey.ts kept a second, identical
 * set of literals for the sky journey's stops. Nothing tied the two together,
 * so turning the island corrected one and not the other and the same
 * destination got framed two different ways depending on whether you clicked a
 * ring or scrolled the journey into it. positions.ts carries the numbers and
 * the note on why they have to move when ISLAND_ROTATION_Y does. */

/** One label per hotspot id, read by the 3D ring markers. */
/** What the ring markers, both rails and the minimap call each destination.
 *
 *  DERIVED FROM config/portals.ts, not restated here. This used to be four
 *  hand-written strings, and they had already drifted once -- "Donate" against
 *  a portal whose title had said "About" all along, so the ring, the rails and
 *  the minimap all disagreed with the panel you landed on. Renaming two
 *  portals would have reintroduced exactly that, in exactly the same way.
 *
 *  Two stay literal, because no portal stands at them: home is the view of the
 *  whole island, and the moon island holds the contact hologram. */
const HOTSPOT_LABELS: Record<string, string> = {
  home: "Home",
  "moon-island": "Contact",
  ...Object.fromEntries(PORTALS.map((portal) => [portal.hotspotId, portal.title])),
};
const HOME_VIEWPOINT_POSITION = ISLAND_CAMERA_POSITION;
const HOME_VIEWPOINT_ROTATION = ISLAND_CAMERA_ROTATION;

// One portal standing permanently at each destination viewpoint, framed by a
// carved surround (HotspotPortal.tsx). The ring markers still own navigation --
// fly to a hotspot and its portal is what's waiting in front of the camera;
// double-clicking the portal is what enters it.
//
// Deliberately NOT one for "home": home's viewpoint is the establishing shot
// of the whole island, and a portal placed in front of that camera by the
// same rule would sit dead centre over the avatar and the scene. And not one
// for the moon island, where the contact hologram stands instead.
//
// id/name/author/bg/model values are lifted verbatim from app/portfolio's own
// <Frame> usages, so these are the same portals that page renders -- the only
// thing added here is where they stand. `hotspotId` is the island waypoint
// each one is parked in front of; `id` is what Card.tsx's Frame matches its
// own `/item/:id` route on.
/** Viewpoints by hotspot id, so config/portals.ts can stay free of geometry --
 *  it describes what each portal CONTAINS and where it GOES; where it stands is
 *  a property of the island. */
const HOTSPOT_VIEWPOINT_BY_ID = {
  "left-tree": { position: LEFT_TREE_VIEWPOINT_POSITION, rotation: LEFT_TREE_VIEWPOINT_ROTATION },
  upper: { position: UPPER_ISLAND_VIEWPOINT_POSITION, rotation: UPPER_ISLAND_VIEWPOINT_ROTATION },
} as const;

/** The routes a portal can send you to, so they are warm before you arrive.
 *
 *  `route` destinations, and every page a category's sheet or model leads to; `places` links out of the
 *  site and `none` goes nowhere at all. */
const PORTAL_PREFETCH = [
  ...new Set(
    PORTALS.flatMap((p) =>
      p.destination.kind === "route"
        ? [p.destination.href]
        : p.destination.kind === "categories"
          ? PROJECT_CATEGORIES.flatMap(categoryRoutes)
          : [],
    ),
  ),
]

const HOTSPOT_PORTALS = PORTALS.map((portal) => ({
  ...portal,
  ...portalTransformFor(HOTSPOT_VIEWPOINT_BY_ID[portal.hotspotId].position, HOTSPOT_VIEWPOINT_BY_ID[portal.hotspotId].rotation),
}));

// Nothing to preload for the portal interiors any more.
//
// This used to warm earth.glb for the About globe. All three interiors are now
// either generated (the point cloud, which moved to About) or already in the
// scene's cache (the avatar; the water's own assets load with WaterScene), so
// there is no third file left to fetch.

// Where the camera ends up when a portal is entered: just short of the plane,
// on the viewpoint side. The portal material's own blend (0 -> 1) is what
// actually takes you "through" -- the flight only has to close the distance.
const PORTAL_ENTER_INSET = 0.3;

// The viewpoint each portal is parked in front of, so backing out of a portal
// can return to exactly where you entered from.
const HOTSPOT_VIEWPOINTS: Record<string, { position: THREE.Vector3; rotation: THREE.Euler }> = {
  "left-tree": { position: LEFT_TREE_VIEWPOINT_POSITION, rotation: LEFT_TREE_VIEWPOINT_ROTATION },
  "moon-island": { position: MOON_ISLAND_VIEWPOINT_POSITION, rotation: MOON_ISLAND_VIEWPOINT_ROTATION },
  upper: { position: UPPER_ISLAND_VIEWPOINT_POSITION, rotation: UPPER_ISLAND_VIEWPOINT_ROTATION },
  home: { position: HOME_VIEWPOINT_POSITION, rotation: HOME_VIEWPOINT_ROTATION },
};

// Where the "double-click to enter" caption pins itself at each portal-bearing
// hotspot: on the axis of the portal, tucked just under its bottom edge. Below
// rather than on it, because the portal is the subject and covers most of the
// frame -- a caption over the middle of it would read as part of the artwork
// inside. `home` is absent on purpose: it has no portal, so the hint has
// nothing to point at there and simply never fires.
const PORTAL_HINT_TARGETS: Record<string, THREE.Vector3> = Object.fromEntries(
  HOTSPOT_PORTALS.map((portal) => [
    portal.hotspotId,
    portal.position.clone().setY(portal.position.y - PORTAL_HEIGHT / 2 - 0.3),
  ]),
);

// --- touch navigation: scrolling through the scene -------------------------
//
// The whole journey is one continuous scroll along an authored path (see
// config/journey.ts) that sweeps around the outside of the island cluster and
// passes through each destination's viewpoint on the way. Nothing here is
// automatic: the scroll position IS the camera's position along that path.
//
// How close to a destination's own point on the path counts as being parked
// there. Only inside this window does that destination's portal become
// enterable -- sweeping past one at speed should not let you fall into it.
// 0.012 of the path is roughly a second of unhurried scrolling.
const ARRIVAL_WINDOW = 0.012;
/** What hotspotNav reads as while between destinations. Matches no portal and
 *  no ring, which is the point. */
const IN_TRANSIT = "transit";

/** Which destination the camera is parked at, or IN_TRANSIT. */
function stopAt(u: number) {
  for (const stop of JOURNEY_STOPS) if (Math.abs(u - stop.u) <= ARRIVAL_WINDOW) return stop.id as string;
  return IN_TRANSIT;
}

/** The four ids routeBetween understands, as a set, so a nav id read from
 *  component state can be narrowed before being handed to it. */
const JOURNEY_STOP_ID_SET = new Set<string>(JOURNEY_STOPS.map((s) => s.id));
const asJourneyStop = (id: string | null): JourneyStopId | null =>
  id !== null && JOURNEY_STOP_ID_SET.has(id) ? (id as JourneyStopId) : null;

/** The destinations with a portal standing at them -- everywhere the rail may
 *  be used to leave from. Home is deliberately not one: it has no portal (see
 *  HOTSPOT_PORTALS), so there is nothing there to have arrived at. */
const PORTAL_STOP_IDS = new Set<string>(HOTSPOT_PORTALS.map((p) => p.hotspotId));

/** Where the scroll has to be put for the camera to be parked at a
 *  destination: the middle of its hold, so arriving does not leave it on the
 *  edge of moving off again. */
function scrollForStop(id: JourneyStopId) {
  const stop = JOURNEY_STOP_SCROLL.find((s) => s.id === id);
  return stop ? (stop.scroll + stop.holdUntil) / 2 : 0;
}

export default function IslandExperience() {
  const router = useRouter();
  const { setTheme } = useAppState();
  const [, startTransition] = useTransition();
  // Fixed initial value, corrected to the real time-of-day in an effect
  // below -- calling timeOfDay() directly in useState() runs it once on
  // the server and again at hydration, and a real-clock hour boundary
  // crossed in between (4/6/14/17/18) desyncs server vs. client (same class
  // of bug fixed for the theme atom in StateProvider.tsx). `day` also
  // auto-progresses through phases every couple minutes on its own -- see
  // useTimeOfDayCycle. `from` is the phase Environment/Scene/PhaseCube
  // should animate FROM if they're mounting mid-transition (the norm, since
  // they're Suspense-gated behind 3D asset loading and mount later than
  // this component does).
  /** The descent after Enter has landed on the home view (or was cut short
   *  by a flight). The UI arrives then, and only then does the time of day
   *  start its cycle: the visitor's phase holds through loading, the dive
   *  and the descent. */
  const [arrived, setArrived] = useState(false);
  const { from: dayFrom, phase: day, transitionSeconds, skipAhead, resetTo, currentPhase } = useTimeOfDayCycle("day", arrived);
  const progress = useProgress((state) => state.progress);
  /** The scene has been compiled and drawn behind the loading screen -- see
   *  SceneWarmup. Enter waits for it, because what Enter reveals is only smooth
   *  if this has finished. */
  const [warm, setWarm] = useState(false);
  const onWarm = useCallback(() => setWarm(true), []);
  const sceneReady = warm && progress >= 100;
  /** The island is warm but still behind the loading screen, which covers it
   *  completely: it stops drawing until the dive into the clouds has filled
   *  the screen, so the two canvases are not both drawing a full frame for as
   *  long as the visitor waits at Enter. */
  const [diveCovered, setDiveCovered] = useState(false);
  const { level: qualityLevel, preset: quality } = useQuality();
  const maxDpr = useMaxDpr(quality);
  // A portal is drawing the screen, so nothing needs to happen to the island.
  const portalFills = useAtomValue(portalFillsFrame);
  // drei tracks every asset that failed to load and nothing was reading it, so
  // a 404'd model was indistinguishable from one still downloading -- the
  // loader simply sat there. These are the URLs that will never arrive.
  const assetErrors = useProgress((state) => state.errors);
  const { lost: contextLost, onCreated: watchContext } = useContextLoss();
  /** Both bits of renderer setup that have to happen before the first bind:
   *  the context-loss listener, and zeroing the multisampling on drei's
   *  offscreen targets (see helpers/usePortalTargetBudget.ts -- done here
   *  rather than in an effect because an effect is already too late, and one
   *  93.8MB target escaped that way). */
  const onCanvasCreated = useCallback((state: Parameters<typeof watchContext>[0]) => {
    budgetPortalTargets(state.gl)
    initQuality(state.gl.getContext())
    // Reading a program's link log back blocks until the driver has finished
    // linking it, which turns a background compile into a frozen page: two
    // seconds of it here, over a hundred and forty programs. Development keeps
    // the log, since it is the only thing that names a broken shader.
    state.gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production"
    watchContext(state)
    // Where XrButton can reach it. It has to call requestSession
    // synchronously inside its click to keep the user activation, and it is
    // DOM chrome outside this Canvas -- see helpers/xr.ts.
    xrRenderer.current = state.gl
  }, [watchContext]);
  // Which portal is open, published by PortalRouteSync from the wouter route.
  // Outside <Canvas> nothing can call wouter (see PortalRouteSync's note), so
  // the atom is how the DOM layer learns a portal has been entered.
  const openPortal = portalById(useAtomValue(openPortalId));
  // The same value where a bare event listener can read it. onScrollTick runs
  // from a window listener registered once, so it reads every gate through a
  // ref rather than closing over the render's value -- see scrollNavActive.
  const openPortalRef = useRef(openPortal);
  // Written from an effect, not during render: the compiler's react-hooks/refs
  // rule rejects the latter, and a one-commit lag is immaterial to a listener
  // that only runs on a user gesture.
  useEffect(() => { openPortalRef.current = openPortal }, [openPortal]);
  const [islandMounted, setIslandMounted] = useState(false);
  // Gates the loading screen: once the scene can render (sceneReady) but
  // before `started`, the loading screen's clouds are up and the scene is
  // inert (see CameraHotspot below); clicking Enter runs LoadingScreen's
  // dive() and reveal(), and `started` flips once the reveal resolves.
  const [started, setStarted] = useState(false);
  const islandParked = warm && !started && !diveCovered;
  // How far through the arrival the reveal has got. The world used to arrive
  // in the single commit where `started` flipped -- bloom, the four hotspot
  // rings, the name, the HUD, all at once -- so the plate dissolved smoothly
  // and then everything popped. Each stage is a beat of that same arrival:
  // 1 the name stamps, 2 the HUD, 3 the hotspot rings.
  const [revealStage, setRevealStage] = useState(0);
  /** All four ring labels show together for a beat when the markers appear,
   *  then go hover-only. One clock here rather than four inside the markers,
   *  so they cannot drift apart. */
  const [labelsIntro, setLabelsIntro] = useState(false);
  /** Neither prop publishes a "used it" signal of its own, and hasInteracted
   *  is set by every hotspot flight, so it cannot stand in for these. */
  const loadingScreenRef = useRef<LoadingScreenHandle>(null);
  // Re-entrancy guard for handleEnter: set synchronously before any await,
  // so a second click during the dive can't start a second one.
  const startingRef = useRef(false);
  // Favicon.tsx (the home button) is rendered from layout.tsx, outside this
  // component's tree, so it needs this atom rather than local state to know
  // to hide itself while the loading screen is up.
  const setTitleScreenActive = useSetAtom(titleScreenActive);
  // Hidden from the first frame until the descent lands. Gating on
  // `sceneReady && !started` once only covered the window AFTER loading
  // finished but before Enter, so the logo sat on top of the loading screen
  // while assets loaded; gating on `started` showed it during the descent.
  useEffect(() => { setTitleScreenActive(!arrived); }, [arrived, setTitleScreenActive]);
  // The pointer, followed from the loading screen until SceneCursor mounts
  // with `started` and takes over -- so the lens and the cursor arrive where
  // the mouse already is. Touch is ignored inside it. See trackPointer.
  useEffect(() => {
    if (started) return;
    return trackPointer();
  }, [started]);
  const [nameStamped, setNameStamped] = useState(false);
  const [active, setActive] = useState(0);
  // A marker is hidden in exactly two cases:
  // - `current`: wherever the camera is at/heading to right now -- its own
  //   marker should never be visible in front of you.
  // - `departingFrom`: the single hotspot you *just* left -- hidden only
  //   for as long as it's still inside the camera's view frustum (checked
  //   continuously, see CameraHotspot's onOffscreen), so it can't pop back
  //   into view mid-flight. Once it's actually off-screen it reappears on
  //   its own -- every other non-current marker is visible all the time,
  //   with no click-gating. And a beat after the flight lands it comes back
  //   regardless (see arriveAt): from Contact the camera looks straight back
  //   at Home, so the Home ring never left the frame and stayed gone for the
  //   rest of the visit, the one way back hidden.
  const [hotspotNav, setHotspotNav] = useState<{ current: string; departingFrom: string | null }>({
    current: "home",
    departingFrom: null,
  });
  // Hidden while you are AT its destination, and while you are leaving it.
  //
  // "At its destination" is decided by the MARKER, from the live camera -- see
  // CameraHotspot's `viewpoint` prop. It cannot be decided here: this reads the
  // journey's scroll index, and the index and the camera come apart the moment
  // you drag to orbit. Keyed to the index alone the Home ring stayed hidden
  // after you had swung the camera right away from Home, which is exactly when
  // you want it; exempting Home from the rule instead -- which is what I tried
  // -- left it showing while you were standing at Home, which is exactly when
  // you do not. Both are the same bug, and the fix is to ask the camera.
  // The lights go down at Contact. See helpers/stage.ts.
  const atContact = hotspotNav.current === "moon-island";
  useEffect(() => {
    stageRun.here = atContact;
  }, [atContact]);
  const isHotspotHidden = (id: string) => hotspotNav.current === id || hotspotNav.departingFrom === id;
  const isHotspotPendingOffscreen = (id: string) => hotspotNav.departingFrom === id;
  const handleHotspotOffscreen = useCallback((id: string) => {
    setHotspotNav((prev) => (prev.departingFrom === id ? { ...prev, departingFrom: null } : prev));
  }, []);
  // Instant, atomic state transition -- the *only* thing that decides a
  // marker's hidden-ness updates here, synchronously on click, never gated
  // on the camera actually finishing its flight.
  const beginHotspotTransition = useCallback((id: string) => {
    setHotspotNav((prev) => (id === prev.current ? prev : { current: id, departingFrom: prev.current }));
  }, []);
  /** A flight to `id` has landed: after a beat, the marker left behind comes
   *  back even if it is still in view. Nothing if another flight has begun
   *  since, which is also what an interrupted flight resolving looks like. */
  const ARRIVAL_REVEAL_MS = 600;
  const arrivalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arriveAt = useCallback((id: string) => {
    if (arrivalTimer.current) clearTimeout(arrivalTimer.current);
    arrivalTimer.current = setTimeout(() => {
      setHotspotNav((prev) => (prev.current === id && prev.departingFrom ? { ...prev, departingFrom: null } : prev));
    }, ARRIVAL_REVEAL_MS);
  }, []);
  useEffect(() => () => {
    if (arrivalTimer.current) clearTimeout(arrivalTimer.current);
  }, []);
  /** The camera is standing at Home. From the camera rather than from
   *  hotspotNav, which says "home" from the instant a flight there BEGINS, and
   *  goes on saying it while the beacon has the camera somewhere else. */
  const [cameraHome, setCameraHome] = useState(true);
  const [rainTriggered, setRainTriggered] = useState(false);
  /** The Atlas: the map and the menu, as one overlay. Opened from the menu
   *  button, or from the corner map on desktop. See MinimapStage. */
  const [atlasOpen, setAtlasOpen] = useState(false);
  const closeAtlas = useCallback(() => setAtlasOpen(false), []);
  // Make the world inert while full-screen chrome covers it.
  //
  // All three of these hide the scene completely, and until now the scene did
  // not know: the custom cursor bypasses r3f's event system entirely, so from
  // inside a portal it still magnetised to clouds and hotspot rings behind the
  // portal and a click still fired them. See setSceneInputSuppressed.
  //
  // THE MENU IS THE THIRD, and it was missing. Its scrim covers the viewport
  // and does absorb r3f's own events, but the cursor's magnets and its
  // assisted click come off capture-phase window listeners that no scrim can
  // intercept -- so with the modal open the cursor went on locking onto
  // hotspots behind it, and a click still fired them.
  //
  // Where the beacon is in its run. Four values over a whole sequence, which
  // is why this one piece of optics state is an atom and the clock behind it
  // is not -- see helpers/optics.ts. Declared here rather than with the other
  // atom reads below because the effect that follows is the first thing that
  // needs it.
  const opticsPhaseValue = useAtomValue(opticsPhase);
  // Not an atom: the panel is opened from module scope (Scene.tsx's
  // startOptics), which a jotai setter cannot be called from without assuming
  // the default store. helpers/lensPanel.ts says why in full.
  const { open: lensOpen } = useLensPanel();
  // THE OPTICS RUN IS THE FOURTH, and it is not full-screen chrome -- it is
  // the one case where the scene is fully visible and still must not be
  // touched. While the beacon is flying off its base and the camera is pulling
  // back, a click would start a hotspot flight into a camera that is already
  // moving. It stands down again the moment the sweep begins: by then the
  // camera has arrived and the scan is something you watch, not something that
  // holds you still.
  useEffect(() => {
    setSceneInputSuppressed(
      // `lensOpen` joins the list for the reason the others are on it: the
      // panel has a focused text input, and a keystroke or a click meant for
      // it must not also drive the camera underneath.
      Boolean(openPortal) || atlasOpen || lensOpen || opticsHoldsInput(opticsPhaseValue),
    );
    // Restoring on unmount matters more than it looks: the flag is module
    // state, so a page that unmounted while suppressed would leave the next
    // mount's scene dead.
    return () => setSceneInputSuppressed(false);
  }, [openPortal, atlasOpen, lensOpen, opticsPhaseValue]);
  // Entering/leaving a portal is expressed entirely as the wouter route
  // Card.tsx's Frame already reads (`/item/:id`), so there's no separate
  // "which portal is open" state here. All wouter calls live in
  // PortalRouteSync (inside <Canvas>) because wouter reads `location` at
  // render and this page is statically prerendered; this atom is how we ask
  // it to close an open portal.
  const requestPortalExit = useSetAtom(portalExitRequest);
  /** Close an open portal on the way somewhere else. The caller is already
   *  flying, so PortalRouteSync must not also fly back out to the portal's
   *  viewpoint -- see portalExitRequest. */
  const closePortal = useCallback(
    () => requestPortalExit((prev) => ({ seq: prev.seq + 1, flyBack: false })),
    [requestPortalExit],
  );
  /** Open the portal standing at a given destination.
   *
   *  The keyboard's way in. Entering is otherwise a double-click or a
   *  press-and-hold on the portal mesh, so before this a keyboard user could
   *  fly to a destination and then had no way to go into it. Routed through the
   *  same wouter /item/:id that a double-click writes, via PortalRouteSync --
   *  one way a portal opens, not two. */
  const requestPortalEnter = useSetAtom(portalEnterRequest);
  const enterPortalByKeyboard = useCallback(
    (stop: JourneyStopId) => {
      const portal = HOTSPOT_PORTALS.find((p) => p.hotspotId === stop);
      if (!portal) return;
      requestPortalEnter((prev) => ({ seq: prev.seq + 1, id: portal.id }));
    },
    [requestPortalEnter],
  );

  /** Step back out of a portal to where it is seen from, and stop there. The
   *  home button's meaning while a portal is open. */
  const exitPortal = useCallback(
    () => requestPortalExit((prev) => ({ seq: prev.seq + 1, flyBack: true })),
    [requestPortalExit],
  );
  // "The visitor has engaged with the scene at least once." Flips true on
  // the first genuine interaction (a pointer move, a hotspot,
  // or the Gear).
  //
  // It used to gate the "Click to Explore" caption, which is gone. It is
  // still read: useHintDirector folds it into `introFinished`, which both
  // opens the gate on the contextual hints and resets their idle clock.
  const [hasInteracted, setHasInteracted] = useState(false);
  // SSR-safe (fixed on the first render, corrected in an effect) -- same
  // pattern as timeOfDay() in helpers/timeOfDay.ts. Gates the heaviest postprocessing passes,
  // which are the single biggest mobile GPU-performance risk in this scene.
  // Lifted into a shared hook because Card.tsx needs the same answer to decide
  // between double-click and press-and-hold portal entry.
  const isCoarsePointer = useCoarsePointer();
  const isShortViewport = useShortViewport();
  const isRaining = useAtomValue(raining);
  const [dragged, setDragged] = useAtom(pointer);
  const goHomeRequestValue = useAtomValue(goHomeRequest);
  const setSfxEnabled = useSetAtom(sfxEnabled);
  const playSfx = useSfx();
  const cameraControllerRef = useRef<CameraControllerHandle>(null);
  /** The portal a link took you out of, if that is how you left the island
   *  last -- see portalLeftFrom. Read at Enter, and spent there. */
  const [leftFrom, setLeftFrom] = useAtom(portalLeftFrom);
  // Set when we move the scroll ourselves, so our own listener doesn't read
  // the resulting event as the visitor scrolling. Declared up here, ahead of
  // its main users below, because handleEnter needs it too.
  const suppressScrollUntil = useRef(0);
  const handleEnter = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    // Synchronously, before any await: a fullscreen request made after one is
    // judged to have lost its user gesture and is refused. Does nothing on
    // iPhone, which has no Fullscreen API for ordinary elements -- that is
    // what the scroll spacer below is for.
    requestSceneFullscreen();
    // A real user gesture -- flips sound on here (not before) so every
    // gated Howl (SoundToggle's waves.mp3, Speaker's music.mp3, Sky.tsx's
    // rain.mp3) can start playing with no autoplay restriction to work
    // around. Set before playSfx("click") so the Enter click's own sound
    // is included, not silently swallowed by the switch still being off.
    setSfxEnabled(true);
    playSfx("click");
    // The loading screen dives into its clouds until the screen is all
    // cloud. intro() snaps the camera to its start high over the island
    // under that veil, so what the veil clears from is a camera already
    // coming down rather than a still frame that then starts moving.
    await loadingScreenRef.current?.dive();
    setDiveCovered(true);
    // BACK FROM A PAGE A PORTAL LED TO: land in front of that portal, where
    // the home button inside it would have put you, rather than at the
    // establishing shot. Not on /item/:id, which opens a portal of its own.
    const returning = window.location.pathname.startsWith("/item/")
      ? undefined
      : HOTSPOT_PORTALS.find((p) => p.id === leftFrom);
    const stop = returning ? asJourneyStop(returning.hotspotId) : null;
    setLeftFrom(null);
    // Under the veil, so the rings, the rail and the next trip all start from
    // the stop the camera is heading for.
    if (stop) beginHotspotTransition(stop);
    const settled = cameraControllerRef.current?.intro(undefined, stop ? HOTSPOT_VIEWPOINTS[stop] : undefined);
    // `started` (which wakes the hotspots/UI back up) only flips once the
    // veil has cleared.
    await loadingScreenRef.current?.reveal();
    setStarted(true);
    await settled;
    if (stop) {
      arriveAt(stop);
      // As travel() does on touch: the scroll is the itinerary there, and left
      // at 0 the first swipe would spring the camera across from Home.
      if (isCoarsePointer) {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        suppressScrollUntil.current = performance.now() + 250;
        window.scrollTo(0, scrollForStop(stop) * max);
        const u = JOURNEY_STOPS.find((s) => s.id === stop)?.u ?? 0;
        cameraControllerRef.current?.setJourney(u, u);
      }
    }
    setArrived(true);
  }, [playSfx, setSfxEnabled, leftFrom, setLeftFrom, beginHotspotTransition, arriveAt, isCoarsePointer]);

  // The staggered reveal. gsap rather than a setTimeout chain so it matches
  // the loading screen's idiom and cleans itself up on unmount; tweenDuration collapses
  // the whole sequence to near-instant under prefers-reduced-motion.
  useEffect(() => {
    if (!started) return;
    // Ramp the bloom in over the same window instead of popping it. The effect
    // is already mounted (at intensity 0, from the click), so its shader
    // compile happened under the opaque plate rather than on a bare screen.
    // Held so it can be killed: unmounting during the 1.6s ramp otherwise
    // leaves a tween writing .intensity onto a disposed postprocessing effect.
    let bloomTween: gsap.core.Tween | null = null;
    bloomRun.arrived = true;
    if (bloomRun.effect) {
      bloomTween = gsap.to(bloomRun.effect, { intensity: BLOOM_INTENSITY, duration: tweenDuration(1.6), ease: "power2.out" });
    }
    return () => { bloomTween?.kill(); bloomRun.arrived = false; };
  }, [started]);
  // The UI's beats, from the landing: the scene is the show until then.
  useEffect(() => {
    if (!arrived) return;
    const timeline = gsap.timeline();
    timeline.call(() => setRevealStage(1), undefined, tweenDuration(0.5));
    timeline.call(() => setRevealStage(2), undefined, tweenDuration(0.9));
    timeline.call(() => setRevealStage(3), undefined, tweenDuration(1.4));
    return () => { timeline.kill(); };
  }, [arrived]);

  // PREFETCH WHAT THE PORTALS ACTUALLY OPEN, read from the one table that
  // says so. This prefetched "/portfolio" -- the index of the written work --
  // and that route no longer exists: the work is under
  // /projects and the island reaches it through its portals. A prefetch
  // of a deleted route is a 404 on every visit, which is exactly the bug
  // app/projects/(work)/layout.tsx's header records from the last time this drifted.
  //
  // Derived rather than listed, so adding a portal cannot leave this behind.
  useEffect(() => {
    for (const href of PORTAL_PREFETCH) router.prefetch(href);
    const mountTimer = setTimeout(() => startTransition(() => setIslandMounted(true)), 0);
    return () => clearTimeout(mountTimer);
  }, [router, startTransition]);

  useEffect(() => { resetTo(timeOfDay()); }, [resetTo]);

  // Keyed to the reveal, not to sceneReady. The <h1>'s animate-stamp used to
  // play the moment loading finished -- underneath the loading screen, where
  // nobody could see it -- so by the time you entered, the name could only
  // fade in flat. Both it and the tagline that follows it now land on the
  // first beat of the arrival.
  useEffect(() => {
    if (revealStage < 1) return;
    const timer = setTimeout(() => setNameStamped(true), STAMP_DURATION_MS);
    return () => clearTimeout(timer);
  }, [revealStage]);

  const triggerRain = useCallback(() => setRainTriggered(true), []);
  useEffect(() => {
    if (isRaining) triggerRain();
  }, [isRaining, triggerRain]);

  // The onboarding hint stays up until the user actually moves the pointer --
  // it's telling them the scene is interactive, so it should persist for
  // exactly as long as they haven't worked that out. This replaces a fixed 8s
  // auto-dismiss, which could time out while someone was still reading it.
  // (Real interactions -- a hotspot, the Gear -- also set this,
  // elsewhere.)
  useEffect(() => {
    if (!started) return;
    const dismiss = () => setHasInteracted(true);
    // Capture phase: the pointer spends most of its time over the r3f canvas,
    // which handles pointer events itself and can stop them propagating up to
    // window. Capturing runs on the way DOWN from window, so this sees the
    // move regardless of what the canvas does with it afterwards.
    const opts = { once: true, capture: true } as const;
    window.addEventListener("pointermove", dismiss, opts);
    return () => window.removeEventListener("pointermove", dismiss, opts);
  }, [started]);

  // Contextual hints, the only screen chrome the scene gets now: how to open
  // a portal on arrival, and how to leave one from inside. At most one on
  // screen at a time, each at most once per load.
  //
  // It used to nudge toward the guitar and the clouds too.
  // Those are the avatar's to say now -- the same hook still owns the queue
  // he says them from, because both halves key off the same discovery state;
  // see its own header. It infers what's already been found from atoms that
  // exist anyway (musicEnabled, rainRequest, openPortalId), so nothing in the
  // scene has to report to it.
  useHintDirector({
    started,
    hasInteracted,
    currentHotspot: hotspotNav.current,
    portalTargets: PORTAL_HINT_TARGETS,
  });

  // The markers mount at revealStage 3; hold their labels open long enough to
  // read all four, then let them go hover-only.
  useEffect(() => {
    if (revealStage < 3) return;
    setLabelsIntro(true);
    const timer = setTimeout(() => setLabelsIntro(false), LABEL_INTRO_MS);
    return () => clearTimeout(timer);
  }, [revealStage]);

  // NOTHING CAPTURES THE WHEEL. The touch journey is a real document (see
  // the spacer at the bottom of this file), so the browser does the
  // scrolling. All that is left is suppressing the trackpad's elastic
  // rubber-band when there is genuinely nothing to scroll.
  useEffect(() => {
    const handleWheel = (event: WheelEvent) => {
      // preventDefault ONLY when there is nothing to scroll.
      //
      // This used to be unconditional, written when the page had no
      // scrollable content at all. Once the spacer arrived and the document
      // became the navigation, that same line swallowed it: a one-finger
      // touch drag still scrolled, but a two-finger trackpad scroll, a mouse
      // wheel on a tablet, and Chrome's device emulation on a laptop all did
      // nothing at all.
      //
      // Requires the listener below to be non-passive, or preventDefault is
      // a silent no-op.
      if (document.documentElement.scrollHeight <= window.innerHeight + 1) event.preventDefault();
    };
    window.addEventListener("wheel", handleWheel, { passive: false });
    return () => window.removeEventListener("wheel", handleWheel);
  }, []);

  // Kept in an effect rather than a click handler: with auto-progression,
  // most phase changes never pass through a click, and a handler-only
  // setTheme would leave the favicon frozen on the last *clicked* phase.
  useEffect(() => { setTheme(day); }, [day, setTheme]);

  // Desktop's ring markers, and handleGoHome. Touch navigates by scrolling the
  // path instead and never calls this.
  const flyToHotspot = (id: string, position: THREE.Vector3, rotation: THREE.Euler) => {
    setHasInteracted(true);
    const from = asJourneyStop(hotspotNav.current);
    const to = asJourneyStop(id);
    beginHotspotTransition(id);
    playSfx("whoosh");
    // Leaving for any hotspot closes whatever portal was open -- otherwise a
    // blended-in portal would stay blended while the camera flew away from it.
    closePortal();
    // The same authored routes the rail's jumps use. These clicks used to fly
    // a straight line between two viewpoints, which nothing had ever checked
    // for clearance -- the route curves are verified against the terrain.
    const route = from && to ? routeBetween(from, to) : null;
    const flight = route
      ? cameraControllerRef.current?.flyRoute(route)
      : cameraControllerRef.current?.flyTo(position, rotation);
    return flight?.then(() => arriveAt(id));
  };
  const handleUpperIslandHotspotClick = () => flyToHotspot("upper", UPPER_ISLAND_VIEWPOINT_POSITION, UPPER_ISLAND_VIEWPOINT_ROTATION);
  const handleLeftTreeHotspotClick = () => flyToHotspot("left-tree", LEFT_TREE_VIEWPOINT_POSITION, LEFT_TREE_VIEWPOINT_ROTATION);
  const handleMoonIslandHotspotClick = () => flyToHotspot("moon-island", MOON_ISLAND_VIEWPOINT_POSITION, MOON_ISLAND_VIEWPOINT_ROTATION);
  const handleHomeHotspotClick = () => flyToHotspot("home", HOME_VIEWPOINT_POSITION, HOME_VIEWPOINT_ROTATION);



  // --- touch navigation: scrolling through the scene -----------------------
  //
  // Driven off the document's own scroll (the spacer at the bottom of this
  // file), NOT off captured wheel/touch events. That is deliberate and it is
  // load-bearing: a mobile browser only retracts its toolbar in response to a
  // real scroll, so preventDefault-ing the gesture to read it would silently
  // undo the fix the spacer exists for and cost the scene 60-100px of height.
  // Here the navigation and the toolbar collapse are the same gesture.
  // suppressScrollUntil is declared above handleEnter, which uses it too.
  // Whether to draw the journey path overlay. Read through
  // useSyncExternalStore rather than as state corrected in an effect: this
  // page is statically prerendered, so the server has to say `false` while the
  // client reads the real URL, and that is exactly the split this hook exists
  // for. The subscribe function is a no-op because the flag cannot change
  // without a navigation.
  const showJourneyPath = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).has("path"),
    () => false,
  );

  /** THE WHOLE VR STAND-DOWN, REACHABLE WITHOUT A HEADSET.
   *
   *  `?xr=arm` holds the island in the `arming` phase: the composer off,
   *  every frame-loop subscriber at priority 0, the camera writers stood
   *  down -- but no session, so this runs on an ordinary laptop. (The DOM
   *  chrome deliberately stays up under this flag. It is not composited into
   *  a headset at all, so it is not part of what this flag is for, and
   *  leaving it visible keeps the armed page navigable.) That is deliberate,
   *  and it
   *  is the most valuable switch in the feature. The expensive failure here
   *  is a black headset, its cause is fiber's render-gate counter
   *  (helpers/xr.ts), and that counter is observable from a desktop page.
   *  Debug it on a screen or debug it with a headset on; this chooses.
   *
   *  Same idiom as `?path` above -- read once at mount, never subscribed. */
  const forceXrArm = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("xr") === "arm",
    () => false,
  );
  const xrPhaseValue = useAtomValue(xrPhase);
  const xrArmedValue = useAtomValue(xrArmed);
  // THE LENS HAS A PLACE WHEREVER THE ISLAND DOES. Not over a portal or a panel,
  // not while the beacon has the world, and not at Contact, where the lights
  // are down and there is nothing to see.
  // A mouse's circle comes in with the scene; a finger's waits for the
  // reveal, as the handle it is held by needs somewhere clear to start.
  // `visionPlace` is all of it but the menu, which turns it off while open
  // and offers it as an item: so the item shows where closing the menu would
  // give it a place.
  const visionPlace =
    started && revealStage >= (isCoarsePointer ? 3 : 0) && !atContact && !openPortal && !lensOpen &&
    !xrArmedValue && (opticsPhaseValue === "idle" || opticsPhaseValue === "companion");
  const visionHere = visionPlace && !atlasOpen;
  useEffect(() => {
    setVisionAllowed(visionHere);
    return () => setVisionAllowed(false);
  }, [visionHere]);
  const setXrPhase = useSetAtom(xrPhase);
  useEffect(() => {
    if (!forceXrArm || !started) return;
    // armXr() sets the module ref and RETURNS the phase, so the ref can
    // never lag the atom by a frame. See the invariant in helpers/xr.ts.
    setXrPhase(armXr());
  }, [forceXrArm, started, setXrPhase]);

  const scrollFraction = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max <= 0) return 0;
    return Math.min(1, Math.max(0, window.scrollY / max));
  };

  // `!openPortalRef.current` is a bug fix, not bookkeeping for the new scroll.
  // Without it, a document scroll on touch while you are standing inside a
  // portal called setJourney(u) -- restarting the journey spring, which then
  // writes camera.position every frame and drags you off the portal plane while
  // the material blend stays at 1 -- and beginHotspotTransition could flip the
  // open portal's own `interactive` prop off underneath it.
  const scrollNavActive = () =>
    isCoarsePointer && started && !isJumping.current && !openPortalRef.current;

  // --- jumping: a direct flight to a destination ---------------------------
  //
  // The rail's taps. Deliberately not a scroll animation to the destination's
  // place in the itinerary: that is what "scroll past Models to reach
  // Contact" would be, and it announces a destination you did not ask for.
  // routeBetween builds a curve straight there instead, the short way round
  // the cluster.
  const reportProgress = useAchievementProgress();
  /** Which portals have been stepped through this visit.
   *
   *  A ref rather than state: nothing renders from it, it exists only to
   *  notice the third one. Per visit, like the achievements themselves. */
  const portalsSeen = useRef<Set<string>>(new Set());

  const isJumping = useRef(false);
  const [jumping, setJumping] = useState(false);
  /** Set for the WHOLE gesture, where isJumping covers only the flight.
   *
   *  The two cannot be one flag. isJumping gates scrollNavActive(), so while
   *  it is set the document's scroll no longer drives the camera -- which is
   *  exactly what finishing a passage needs it to do. Raising it before the
   *  passage would freeze the camera and leave the scroll sliding under a
   *  still picture. So re-entry is guarded here, and isJumping goes up only
   *  once there is a flight to protect. */
  const travelPending = useRef(false);

  /** The destination a passage already in progress is heading for.
   *
   *  Asked for mid-passage, where the camera is between two stops and
   *  `routeBetween` -- which joins one named destination to another -- has
   *  nothing to work with. Reading the document rather than hotspotNav
   *  because hotspotNav says only IN_TRANSIT here, which is the problem. */
  const nextStopFromScroll = (): JourneyStopId => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const progress = max > 0 ? window.scrollY / max : 0;
    const ahead = JOURNEY_STOP_SCROLL.find((s) => s.scroll >= progress - 0.004);
    return (ahead ?? JOURNEY_STOP_SCROLL[JOURNEY_STOP_SCROLL.length - 1]).id;
  };

  /** Carry the document the rest of the way to a destination, and resolve
   *  when it arrives.
   *
   *  Deliberately a document scroll and not a camera flight: the camera is
   *  already following the scroll here, so letting the scroll finish its own
   *  passage reuses the motion the reader was already watching instead of
   *  cutting to a second, different one halfway through.
   *
   *  The deadline is not optional. A smooth scroll can be interrupted -- by
   *  the reader's own finger, by a browser that declines to animate, by a
   *  target the document cannot actually reach -- and without a bound the
   *  await never settles and the rail is dead for the rest of the session. */
  const finishPassageTo = (id: JourneyStopId) =>
    new Promise<void>((resolve) => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max <= 0) return resolve();
      const target = scrollForStop(id) * max;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: target, behavior: reduced ? "auto" : "smooth" });
      const deadline = performance.now() + 2500;
      const poll = () => {
        if (Math.abs(window.scrollY - target) < 2 || performance.now() > deadline) return resolve();
        requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    });

  const handleJump = async (to: JourneyStopId) => {
    if (travelPending.current || isJumping.current) return;
    travelPending.current = true;
    setJumping(true);
    try {
      await travel(to);
    } finally {
      travelPending.current = false;
      setJumping(false);
    }
  };

  const travel = async (to: JourneyStopId) => {
    let from = asJourneyStop(hotspotNav.current);

    // MID-PASSAGE: ARRIVE SOMEWHERE FIRST, THEN LEAVE FROM THERE.
    //
    // A route runs between two named destinations, so being between them is
    // not a departure point and this used to simply return -- the tap did
    // nothing and the rail looked broken. Finishing the passage the reader
    // was already making gives the route the end it needs, and reads as the
    // journey completing a thought rather than being yanked sideways
    // out of one.
    if (!from) {
      const arriving = nextStopFromScroll();
      await finishPassageTo(arriving);
      from = arriving;
      // The passage WAS the ask -- they tapped the place they were already
      // heading for, and are now standing in it.
      if (from === to) return;
    }

    const route = from !== to ? routeBetween(from, to) : null;
    if (!route) return;

    isJumping.current = true;
    // try/finally, not a straight line: isJumping gates scrollNavActive(), so
    // anything that throws between here and the end would leave the flag set
    // and silently disable scroll navigation for the rest of the session --
    // with nothing on screen to say why. The same reasoning applies to
    // isSequenceRunning in handleGoHome and handleUpClick.
    try {
      setHasInteracted(true);
      beginHotspotTransition(to);
      playSfx("whoosh");
      closePortal();
      await cameraControllerRef.current?.flyRoute(route);
      arriveAt(to);

      // Re-seat the scroll onto the destination, so the itinerary and the
      // camera agree again and the next scroll carries on from here instead of
      // yanking back to wherever the document was left. The one programmatic
      // scroll in the design, and it fires at the end of a discrete tap --
      // never during a gesture, which is what made the earlier version of this
      // feel like the page was fighting you.
      // Touch only. The rail is the only caller that could be on a coarse
      // pointer anyway, and on desktop the journey spring is never taken up --
      // handing it the camera there would pin the view to the path until the
      // next flight killed it.
      if (isCoarsePointer) {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        suppressScrollUntil.current = performance.now() + 250;
        window.scrollTo(0, scrollForStop(to) * max);
        const u = JOURNEY_STOPS.find((s) => s.id === to)?.u ?? 0;
        // Hand the camera back to the journey spring, seeded where the flight
        // left it, or the next scroll would spring it across from u = 0.
        cameraControllerRef.current?.setJourney(u, u);
      }
    } finally {
      isJumping.current = false;
    }
  };

  const onScrollTick = () => {
    if (performance.now() < suppressScrollUntil.current) return;
    if (!scrollNavActive()) return;
    setHasInteracted(true);

    // The whole of it. journeyUForScroll turns the scroll fraction into a
    // distance along the path -- travelling for most of it, and holding still
    // while parked at a destination so the camera stops at the portal rather
    // than sweeping past it. setJourney only sets a target; the spring in
    // CameraController is what moves, which is where the weight comes from.
    // No committed flights and no state machine: scrolling back retraces the
    // way you came, exactly.
    const u = journeyUForScroll(scrollFraction());
    cameraControllerRef.current?.setJourney(u);
    // Keeps the portals' `interactive` gate honest. Safe to call on every
    // scroll event: it returns the previous state unchanged when the id
    // already matches, so React bails out.
    beginHotspotTransition(stopAt(u));
  };

  // The latest-ref pattern, and not a nicety here. Everything above closes over
  // render-scoped values (playSfx, closePortal, `started`, the hotspot
  // helpers); a listener subscribed once with useCallback deps would either go
  // stale mid-session or re-subscribe on every render. A ref reassigned each
  // render means the listener is registered once and always calls the current
  // version.
  const scrollTickRef = useRef(onScrollTick);
  // Deliberately no dependency array: this has to re-point after every commit,
  // and a scroll event cannot be delivered between a render and its effects,
  // so the listener never sees a stale one. (Assigning during render instead
  // would be equivalent here, but react-hooks/refs rightly flags it.)
  useEffect(() => {
    scrollTickRef.current = onScrollTick;
  });

  useEffect(() => {
    if (!isCoarsePointer || !started) return;
    // Browsers restore the scroll position across a reload, so without this a
    // refresh could hand the first scroll event a point part-way along the
    // path and jump the camera there. Start every session at the top, where
    // u = 0 is exactly the pose intro() just landed on.
    if (window.scrollY !== 0) {
      suppressScrollUntil.current = performance.now() + 250;
      window.scrollTo(0, 0);
    }

    const onScroll = () => scrollTickRef.current();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [isCoarsePointer, started]);

  // THE PAGE HOLDS STILL INSIDE A PORTAL. On touch the document is the
  // journey, and nothing reads its scroll while a portal is open
  // (scrollNavActive), so a swipe there used to slide the page along unseen:
  // 4200px became 4500 with nothing moving on screen. That swipe is one the
  // projects sheet should have had -- a fixed scroller over a scrollable page
  // is exactly where a phone hands the gesture to the page instead -- and on
  // the way out the journey picked up from wherever the page had drifted to
  // rather than from the portal. So the root stops scrolling for as long as
  // a portal is open, and is put back exactly where it was.
  useEffect(() => {
    if (!isCoarsePointer || !openPortal) return;
    const root = document.documentElement;
    const at = window.scrollY;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = "";
      if (Math.abs(window.scrollY - at) > 1) {
        suppressScrollUntil.current = performance.now() + 250;
        window.scrollTo(0, at);
      }
    };
  }, [isCoarsePointer, openPortal]);

  /** Fly back to the establishing shot from wherever on the island you are --
   *  the same route, sound and portal-close as any other trip, because it is
   *  the same trip. handleJump already returns early when you are stood at the
   *  destination, so pressing home at home does nothing. */
  const travelHome = () => handleJump("home");

  const handleGoHome = async () => {
    // Inside a portal, home means "get me out of this portal" -- back to the
    // viewpoint it is seen from, a step you can see yourself take. It does NOT
    // mean fly to the establishing shot: that throws away where you were, and
    // it is what this button started doing when travelHome became an
    // unconditional handleJump("home"). Press it again, now outside, and the
    // branch below takes you home properly.
    //
    // It also matters for the scroll. handleJump ends by re-seating the
    // document scroll onto its destination, and Home's seat is exactly 0 --
    // Home has no hold band to sit in the middle of -- so flying home from a
    // portal left the page pinned to the top of a 15-screen document with the
    // camera already at the end of the trip. Small scroll gestures then moved
    // nothing, which is why two-finger scrolling looked broken afterwards
    // while a big finger drag still worked. Exiting the portal touches the
    // scroll not at all.
    if (openPortal) {
      exitPortal();
      return;
    }
    await travelHome();
  };

  // Escape leaves a portal, from anywhere.
  //
  // The convention a visitor will try first, and before this it did nothing at
  // all -- the only ways out were the home button in the corner and, on touch,
  // a ring tap. Uses exitPortal, so Escape means exactly what pressing home
  // inside a portal means: step back out to the viewpoint it is seen from,
  // rather than fly to Home.
  // Mark the document once the visitor is navigating by keyboard, so the
  // journey rail can show itself before focus actually reaches it (see
  // .keyboard-rail). Tab only -- arrow keys and Enter are also used by the
  // scene itself, and a mouse user who happens to press one should not be
  // handed navigation chrome they did not ask for.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      document.documentElement.dataset.keyboard = "true";
      window.removeEventListener("keydown", onKeyDown);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Depends on openPortal rather than reading it through a latest-ref: a
  // keydown listener that re-subscribes when a portal opens costs nothing, and
  // the ref version needed a write during render that react-hooks/refs rightly
  // rejects.
  useEffect(() => {
    if (!openPortal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Already dealt with: the projects sheet closes on the first Escape,
      // and the portal is left on the next.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      exitPortal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openPortal, exitPortal]);

  // The latest-ref pattern, as with scrollTickRef above: handleGoHome closes
  // over render-scoped values, and the listener below must always reach the
  // current one without re-subscribing.
  const goHomeRef = useRef(handleGoHome);
  useEffect(() => {
    goHomeRef.current = handleGoHome;
  });

  // Keyed on the counter alone, and de-duplicated by hand. The atom is a
  // monotonically rising number that never returns to 0, so an effect which
  // also depended on the handler would re-fire it on every render that
  // recreated the handler. That was harmless only while handleGoHome opened
  // with a guard that happened to early-return off the island -- it no longer
  // does, because off the island is now exactly when it has work to do.
  // Seeded with the count as it stands when the island mounts, not 0: the atom
  // outlives the island, so a press from an earlier visit would otherwise be
  // replayed on every return, under the loading screen.
  const lastGoHomeHandled = useRef(goHomeRequestValue);
  useEffect(() => {
    if (goHomeRequestValue > 0 && goHomeRequestValue !== lastGoHomeHandled.current) {
      lastGoHomeHandled.current = goHomeRequestValue;
      goHomeRef.current();
    }
  }, [goHomeRequestValue]);


  /** The name belongs to Home. Leaving hides it on the click; coming back
   *  shows it on arrival. */
  const nameHidden =
    revealStage < 1 || !!openPortal || !cameraHome || hotspotNav.current !== "home" || atlasOpen;
  /** The scroll hint sits over the name, so it is up only where the name is. */
  const scrollHintReady = sceneReady && started && revealStage >= 3 && !nameHidden && !jumping;

  return (
    <NavigationProvider>
      {/* fixed, so the document underneath can scroll without dragging the
          scene with it -- the <Canvas> sits in normal flow inside here, and
          every absolute overlay resolves against this box. h-[100dvh] rather
          than inset-0 on purpose: on iOS a fixed element's inset-0 resolves
          against the LARGE viewport, which is exactly the "taller than what
          you can see" problem dvh was added to solve. w-full rather than
          w-screen because 100vw overflows by the scrollbar width once the
          page is scrollable. */}
      <div className="fixed inset-x-0 top-0 h-[100dvh] w-full overflow-hidden">
        {/* The name lockup, and the one piece of chrome that genuinely changes
            shape rather than size.

            With room, it sits bottom-left at full size over two lines. On a
            landscape phone -- ~350-430px of height, where the stamp, the HUD
            and the journey rail were all competing for the same few hundred
            pixels -- it moves to the TOP-left, beside the home button, on one
            line with the tagline dropped. That clears the entire bottom edge
            for the rail and stops two elements fighting over one corner.

            The left offset in that state clears the 56px home button plus a
            gap, so the two read as a single lockup rather than a collision. */}
        {/* Hidden while a portal is open. The name sits bottom-left and the
            destination panel sits bottom-centre, and on a phone those are the
            same place: "ERIK EDMONDS / Data Scientist" in orange ran directly
            under the panel's buttons. Faded rather than unmounted so it comes
            back the way it left, and hidden rather than moved because inside a
            portal the island's own title is not what you are looking at.
            aria-hidden and pointer-events-none together keep it out of the
            way of a screen reader and the cursor while it is invisible. */}
        <div
          aria-hidden={nameHidden}
          className={`pointer-events-none absolute z-10 transition-opacity duration-300 ${nameHidden ? "opacity-0" : "opacity-100"}`}
          style={
            isShortViewport
              ? {
                  top: "calc(1.25rem + var(--safe-top))",
                  left: "calc(1.25rem + 56px + 0.75rem + var(--safe-left))",
                }
              : {
                  bottom: "calc(2.5rem + var(--safe-bottom))",
                  left: "calc(2.5rem + var(--safe-left))",
                }
          }
        >
          {revealStage >= 1 && <VisionName hidden={nameHidden} stamped={nameStamped} short={isShortViewport} />}
          {/* Touch moves by scrolling (see the spacer at the bottom of this
              file); this says so, once, centred over the name. On a landscape
              phone the name is up top, so it goes to the foot instead. */}
          {isCoarsePointer && (
            <ScrollHint ready={scrollHintReady} dismissed={opticsPhaseValue !== "idle"} place={isShortViewport ? "foot" : "above-name"} />
          )}
        </div>
        {/* Padded by 0.75rem all round and pulled out by the same, so the
            controls sit where they always did but a click that lands just off
            one, or between two, hits this row and does nothing. The drawn
            cursor trails the real one by up to about fifteen pixels, so a
            click that looks to be on the tree can be just beside it; without
            the margin it fell through to the scene, where a click on nothing
            turns machine view on. */}
        <div
          className={`flex flex-row items-center gap-2 p-3 absolute z-10 transition-opacity duration-300 ${(sceneReady && revealStage < 2) || atlasOpen ? "invisible opacity-0" : "visible opacity-100"}`}
          style={{ top: "calc(0.5rem + var(--safe-top))", right: "calc(0.5rem + var(--safe-right))" }}
        >
          {/* THE SOUND TOGGLE LIVES IN THE ATLAS, along its foot. It owns no
              audio -- the beds are AmbientBeds, mounted once below -- so it
              can be rendered wherever suits. */}
          {/* The ambient beds, mounted once and never moved. The switch
              above is free to be rendered wherever the menu wants it; this
              is the thing that must not be torn down. */}
          {/* `started` as well as the sound switch: coming back from the scan
              viewer is a client-side navigation, so `sfxEnabled` survives from
              the previous visit while this remounts with the loading screen
              up. See the note on the early return in AmbientBeds. */}
          <AmbientBeds currentPhase={currentPhase} started={started} />
          <VisionKeys />
          <VisionPinch />
          <FestiveToggle />
          <SiteMenu open={atlasOpen} onOpen={() => setAtlasOpen(true)} />
          <PhaseCube from={dayFrom} phase={day} transitionSeconds={transitionSeconds} onAdvance={skipAhead} />
          {/* NO VR BUTTON HERE ANY MORE. The way into VR is the headset
              standing in the Models portal -- a 3D object you walk up to,
              not a control in a corner. Its session logic lives on in
              helpers/useEnterXr.ts. */}
        </div>
        {/* Touch navigates by scrolling through the scene and gets no rail:
            ScrollHint, beside the name above, says so once. Desktop has four
            labelled ring markers in the world, and the rail below only as the
            keyboard's way in. */}
        {!isCoarsePointer && (
          /* The rail, as the keyboard's way into a scene that is otherwise
             pure 3D picking. Hidden until focus enters it (see .keyboard-rail
             in globals.css), so a mouse user still sees only the ring markers.

             On desktop the camera is always AT a discrete stop, Home
             included -- so the current stop is simply where you are. */
          <div className="keyboard-rail">
            <JourneyRail
              labels={HOTSPOT_LABELS}
              visible={sceneReady && started && !openPortal}
              // NOT gated on `jumping`.
              //
              // Disabling every stop mid-flight drops keyboard focus: a focused
              // button that becomes disabled hands focus back to <body>, so
              // pressing Enter to travel somewhere silently ejected the user
              // from the rail and they had to Tab all the way back in.
              // beginHotspotTransition already sets hotspotNav to the
              // destination synchronously, so showing it as current throughout
              // the flight keeps the buttons alive and focus where it was.
              // Mashing Enter mid-flight is harmless -- handleJump returns
              // early while isJumping is set.
              parkedAt={asJourneyStop(hotspotNav.current)}
              // Never gated, for the same focus reason as parkedAt above:
              // disabling the buttons mid-flight drops keyboard focus to
              // <body>. handleJump returns early while a flight is running.
              canTravel
              onJump={handleJump}
              onEnterPortal={enterPortalByKeyboard}
              enterableStops={PORTAL_STOP_IDS}
            />
          </div>
        )}
        {/* "percentage" (PCFShadowMap), not "soft" (PCFSoftShadowMap) --
            three.js has deprecated PCFSoftShadowMap and silently substitutes
            PCFShadowMap for it at runtime anyway (with a console warning),
            so this is the same shadow map already actually in effect,
            requested directly instead of through the deprecated name. The
            softness Environment.tsx's directional light relies on comes
            from its own shadow-radius, not this type. */}
        <SceneBoundary label="island-scene">
        <Canvas id="three-scene-canvas" onCreated={onCanvasCreated} shadows="percentage" camera={{ position: ISLAND_CAMERA_POSITION, rotation: ISLAND_CAMERA_ROTATION, fov: ISLAND_FOV_Y, near: CAMERA_NEAR, far: CAMERA_FAR }}
          onPointerDown={() => {
            setDragged(true)
          }}
          onPointerUp={() => setDragged(false)}
          // A click on nothing. Not one the cursor was holding something for:
          // what it holds is often not what is under it. And only one that
          // landed on the canvas itself, not on an overlay drawn into its
          // wrapper, which r3f hears too.
          onPointerMissed={(event) => {
            if (event.type !== "click" || isCoarsePointer || pointerState.downOnTarget) return;
            if (!(event.target instanceof HTMLCanvasElement)) return;
            toggleVision();
          }}
          dpr={[1, maxDpr]} frameloop={islandParked ? "never" : "always"} style={{ width: "100%", height: "100dvh" }}>
          {/* Everything about how hard this scene works the GPU is the quality
              level's to decide: config/quality.ts has the table, and this is the
              only thing that writes the resolution above. */}
          {/* UNMOUNTED for a session: a headset's frame rate says nothing about
              the desktop's. `idle` rather than `!armed`, because the frame that
              ends a session is the most expensive one the page ever renders. */}
          {started && xrPhaseValue === "idle" && <QualityWatch />}
          <ShadowCasters minRadius={quality.minCaster} />
          <PostEffects
            enabled={!xrArmedValue && !portalFills}
            level={qualityLevel}
            isCoarsePointer={isCoarsePointer}
          />
          <color attach="background" args={["#0a0a0a"]} />
          {islandMounted && <Suspense fallback={null}>
            <Environment from={dayFrom} target={day} transitionSeconds={transitionSeconds} />
            <group>
              <Scene showSeagulls={currentPhase !== "night"} />
              <AvatarController />
              <HomeWatch position={HOME_VIEWPOINT_POSITION} onChange={setCameraHome} />
              {/* <ContactShadows> removed. Its plane sat at y = -10, but the
                  water surface resolves to about y = -3.44 -- so it was 6.6
                  units UNDERWATER, and with the camera at y = -1.33 pitched up
                  ~8 degrees the bottom of frame only reaches y = -10 some 34
                  units out, well past the island's ~14 unit radius. It was
                  never in shot. It was not free either: drei defaults
                  frames={Infinity} and renders the whole scene again with an
                  override material every frame, plus four fullscreen blur
                  passes. Real cast shadows (Environment.tsx's key, now at
                  2048 over a +/-26 frustum, with the props actually flagged to
                  cast -- see helpers/useShadows.ts) do the job properly. */}
              {/* Rings hidden on mobile/touch -- their hover-preview affordance
                  (grow, glow, sonar pulse) needs a real hover state that
                  touch doesn't have, and most of the 4 are off-screen at
                  once on a narrow mobile viewport anyway. Touch travels by
                  scrolling instead, so it needs no markers to aim at. */}
              {/* `!openPortal` joins the gate for a reason the others don't
                  share: the rings draw with depthTest={false} and renderOrder
                  998-1000, so an open portal -- which fills the screen -- had
                  them floating ON TOP of its interior. Every other piece of
                  chrome (the rail, the minimap, the name stamp, the hint)
                  already checks this; the rings were the one that didn't. */}
              {/* `opticsPhaseValue !== "scanning"` joins the gate for the same
                  reason `!openPortal` did: these rings draw with
                  depthTest={false} at renderOrder 998-1000, so during a sweep
                  they would sit on top of the detection brackets rather than
                  behind them. They come back the moment the sweep clears. */}
              {/* A boundary of their own, like everything that mounts after the
                  loading screen has gone. Without one, whatever they wait for
                  hides the whole island until it arrives. */}
              {sceneReady && revealStage >= 3 && !isCoarsePointer && !openPortal && opticsPhaseValue !== "scanning" && <Suspense fallback={null}>
                {/* <group visible={!motion}><NavTotems onUp={() => { setMotion(true); handleUpClick(); }} onDown={() => { setMotion(true); handleDownClick(); }} /></group> */}
                <CameraHotspot label={HOTSPOT_LABELS["upper"]} labelsIntro={labelsIntro} position={UPPER_ISLAND_HOTSPOT_POSITION} onClick={handleUpperIslandHotspotClick} hidden={isHotspotHidden("upper")} viewpoint={HOTSPOT_VIEWPOINTS["upper"].position} pendingOffscreen={isHotspotPendingOffscreen("upper")} onOffscreen={() => handleHotspotOffscreen("upper")} />
                <CameraHotspot label={HOTSPOT_LABELS["left-tree"]} labelsIntro={labelsIntro} position={LEFT_TREE_HOTSPOT_POSITION} onClick={handleLeftTreeHotspotClick} hidden={isHotspotHidden("left-tree")} viewpoint={HOTSPOT_VIEWPOINTS["left-tree"].position} pendingOffscreen={isHotspotPendingOffscreen("left-tree")} onOffscreen={() => handleHotspotOffscreen("left-tree")} />
                <CameraHotspot label={HOTSPOT_LABELS["moon-island"]} labelsIntro={labelsIntro} position={MOON_ISLAND_HOTSPOT_POSITION} onClick={handleMoonIslandHotspotClick} hidden={isHotspotHidden("moon-island")} viewpoint={HOTSPOT_VIEWPOINTS["moon-island"].position} pendingOffscreen={isHotspotPendingOffscreen("moon-island")} onOffscreen={() => handleHotspotOffscreen("moon-island")} />
                <CameraHotspot label={HOTSPOT_LABELS["home"]} labelsIntro={labelsIntro} position={HOME_HOTSPOT_POSITION} onClick={handleHomeHotspotClick} hidden={isHotspotHidden("home")} viewpoint={HOTSPOT_VIEWPOINTS["home"].position} pendingOffscreen={isHotspotPendingOffscreen("home")} onOffscreen={() => handleHotspotOffscreen("home")} />
              </Suspense>}
              {/* Outside the ring-marker gate above: the portals are real
                  objects standing in the world, not overlay markers, so they
                  stay put on touch devices too (where the joystick, not the
                  rings, does the navigating). */}
              {/* Permanently in the scene -- they never appear or disappear.
                  Note this means two MeshPortalMaterials each render their
                  whole interior to a framebuffer every frame, on top of N8AO +
                  Bloom + the shadow map; if frame time becomes a problem, the
                  portals' `resolution` is the first dial. */}
              {HOTSPOT_PORTALS.map((portal) => (
                <HotspotPortal
                  key={portal.id}
                  position={portal.position}
                  rotation={portal.rotation}
                  id={portal.id}
                  name={portal.title}
                  bg={portal.bg}
            // The colour the scene fades its own distant geometry to. A portal
            // you have not walked up to then reads as glass in the sky rather
            // than as the black rectangle it used to be.
            sleepBg={PRESETS[day].fogColor}
                  // Openable only from its own hotspot. The portals are
                  // permanently in the scene, so several are in shot from
                  // home -- and entering one from there put the camera inside
                  // a portal while hotspotNav still said "home", so on exit
                  // the flight landed at that hotspot's viewpoint with its
                  // own marker still showing, right in front of you.
                  // Also interactive while it is the portal you are inside:
                  // a shared /item/:id link lands you in the room without ever
                  // passing through its hotspot, so hotspotNav still says
                  // "home" and the portal would otherwise stay inert and dark.
                  interactive={hotspotNav.current === portal.hotspotId || openPortal?.id === portal.id}
                  open={openPortal?.id === portal.id}
                >
                  <PortalInterior kind={portal.interior} open={openPortal?.id === portal.id} />
                </HotspotPortal>
              ))}
            </group>
            <CameraController ref={cameraControllerRef} />
            {/* Beside the controller because this is where the handle lives.
                The beacon's own flight belongs to BeaconCompanion, down in
                Scene where the beacon is; neither component knows about the
                other and both read the same clock. */}
            <OpticsCamera
              controller={cameraControllerRef}
              blocked={Boolean(openPortal) || xrArmedValue}
            />
            {/* Inside the Canvas on purpose -- it owns every wouter call, and
                wouter reads `location` at render, which would break this
                page's static prerender if it ran at the page's top level. */}
            <PortalRouteSync
              portals={HOTSPOT_PORTALS}
              viewpoints={HOTSPOT_VIEWPOINTS}
              cameraControllerRef={cameraControllerRef}
              enterInset={PORTAL_ENTER_INSET}
              // Record WHERE the portal is, not just that one opened. Arriving
              // by double-click has already set this on the way in, but a
              // shared /item/:id link opens a portal with no flight at all --
              // and without this the rail, the ring markers and every route
              // computed from here would still believe you were stood at Home.
              onEnter={(portal) => {
                playSfx("whoosh")
                beginHotspotTransition(portal.hotspotId)
                portalsSeen.current.add(portal.id)
                // A running count, so the panel can show 1/2 on the way.
                reportProgress("wanderer", portalsSeen.current.size)
              }}
            />
            {/* Same split as NavigationProjector above: the projection needs
                the camera so it lives in here, while the thing it positions is
                a DOM node outside the canvas (SceneHint, below). */}
            <HintAnchor />
            {/* Same split again: the projection needs the camera so it lives
                in here, while the panel it positions is a DOM node outside
                the canvas (LensPanel, below). */}
            <LensAnchor />
            {/* Projects the avatar's head so his bubble can hang off it.
                He has been a named node since the sky sequence needed to
                find a subject with no skeleton; this is the first thing to
                ask where he actually is on screen. */}
            {/* Same split as the projectors above: the driver needs the camera
                so it lives in here, while the thing it positions is a DOM node
                outside the canvas (SceneCursor, below). Desktop only -- there
                is no pointer to replace on a touch device, which is also why
                the hotspot rings are gated this way. */}
            {/* Inside the Canvas so the drawing-buffer copy happens in the frame
                loop rather than from a timer -- see RainRefraction.tsx. */}
            <RainRefraction />
            {started && !isCoarsePointer && <CursorDriver />}
            {/* After the cursor, whose place it takes. */}
            {started && <VisionDriver coarse={isCoarsePointer} />}
            {/* The view follows the cursor; the camera never moves. Same
                desktop-only gate as CursorDriver -- it reads the same
                pointerState, which SceneCursor only populates where there is a
                hovering pointer to read. */}
            {/* Stays mounted through the journey. It eases its own amplitude to zero
              when the journey starts -- unmounting it instead dropped up to 4
              degrees of yaw in one frame, onto the frame that already carried
              the camera's hand-over. */}
          {started && !isCoarsePointer && <CameraLook />}
            {/* The scroll journey's path, drawn in the scene, for tuning the
                waypoints in config/journey.ts. Off unless the URL says
                otherwise, so it can be switched on against a deployed build. */}
            {showJourneyPath && <JourneyPath />}
            {/* Writes the camera's position onto the minimap's dot every
                frame. Stays in THIS canvas, not the map's own: the dot says
                where the PLAYER is, and this is the camera that knows.

                Its sibling used to be MinimapRenderer, which photographed the
                island into a 512-square texture. The map renders itself now. */}
            {(!isCoarsePointer || atlasOpen) && <MinimapMarker />}
            <SceneWarmup onReady={onWarm} />
          </Suspense>}
          {/* Outside the island's Suspense on purpose: the transition has to
              be able to run whether or not the scene's assets have landed,
              and it renders nothing anyway. */}
          <XrTransition />
        </Canvas>
        </SceneBoundary>
        {/* What the portal actually delivers. Entering used to blend a window
            fullscreen onto a model and stop there -- no content, nothing to do
            and no way onward. */}
        {/* The Atlas: the map and the menu as one place. On desktop it lives in
            the corner as the map until opened; a phone has the rail for "where
            am I" and gets the Atlas only from the menu button, so there is no
            corner map there.

            The corner map hides with the rest of the chrome inside a portal. */}
        {/* ONE ELEMENT, NOT TWO. The corner widget and the expanded map are
            the same map, scaled -- so the open really is the small one growing
            rather than a second one appearing where the first had been.

            It also puts the page back to THREE live WebGL contexts. The old
            pair ran a second MinimapFace inside the overlay, and the cost of
            building that fourth context is precisely what made the grow
            invisible: measured at +146ms to first draw, by which time the
            tween was 90% done. See MinimapStage.tsx. */}
        <MinimapStage
          open={atlasOpen}
          // With the header, on the second beat after landing.
          visible={sceneReady && revealStage >= 2 && !openPortal}
          corner={!isCoarsePointer}
          labels={HOTSPOT_LABELS}
          currentStop={hotspotNav.current}
          onOpen={() => setAtlasOpen(true)}
          onPick={(id) => {
            setAtlasOpen(false);
            handleJump(id);
          }}
          onClose={closeAtlas}
          phase={day}
          soundToggle={<SoundToggle currentPhase={currentPhase} bare />}
          onMachineView={visionPlace ? () => {
            requestVisionFlood();
            setAtlasOpen(false);
          } : undefined}
        />
        {/* No exit control of its own: the home button in the corner is the
            single way out of a portal.

            GATED ON `started`, WHICH IT WAS NOT, AND THAT BROKE SHARED LINKS.
            Opening /item/02 directly mounts the scene with that portal
            already open, so this panel rendered at z-index 30 on top of the
            loading screen -- directly over the Enter button, which is
            centred. Measured with elementFromPoint: on "/" the Enter button
            is topmost at its own centre, and on "/item/02" this panel is,
            so the one control that starts the site could not be clicked at
            all. Anyone following a link to a portal met a dead button. */}
        {started && openPortal && <PortalDestination portal={openPortal} />}
        {/* The Projects portal's sheet of cards, over the room when a model
            is chosen. Nothing while it is down. */}
        {started && openPortal && <ProjectSheet />}
        {/* A lost GPU context used to be a black canvas and nothing else. This
            says so, and clears itself if the browser hands the context back --
            which it only can because the listener calls preventDefault(). */}
        {contextLost && (
          <SceneFallback
            title="Rendering stopped"
            detail="The browser released the graphics context, usually to free memory for another tab. It may come back on its own."
            action="Reload"
            onAction={() => window.location.reload()}
          />
        )}
        {/* An asset that 404s can never finish loading, so without this the
            loader simply sat at whatever percentage it had reached, forever,
            looking identical to a slow connection. */}
        {!started && assetErrors.length > 0 && (
          <SceneFallback
            title="Some of the scene didn't load"
            detail={`${assetErrors.length} file${assetErrors.length === 1 ? "" : "s"} failed to download. The scene may be missing pieces.`}
            action="Try again"
            onAction={() => window.location.reload()}
          />
        )}
        {/* Above the clouds, in a small canvas of its own -- see
            LoadingScreen.tsx and boot/BootScene.tsx. Unmounted (not just
            hidden) once `started` flips, so its canvas and loop actually go. */}
        {!started && (
          <LoadingScreen ref={loadingScreenRef} progress={warm ? progress : Math.min(progress, 99)} phase={day} isCoarsePointer={isCoarsePointer} onEnter={handleEnter} />
        )}
        {/* The "Click to Explore" / "Scroll to Explore" caption that used to
            sit here is gone. It was screen chrome over a scene that is the
            page's actual content, and it sat in the way of it.

            `hasInteracted` stays: useHintDirector folds it into
            `introFinished`, which gates the scene hints below AND resets
            their idle clock. */}
        {/* Not gated on pointer type: everything these point at is reachable
            by touch too, and the copy adapts to the gesture that actually
            works there (see HINTS). */}
        {/* "Achievement unlocked", top-right under the menu. */}
        <AchievementToast />
        <SceneHint />
        {/* The beacon's second click opens this; see Scene.tsx's startOptics.
            Always mounted, so LensAnchor has a stable node to write to. */}
        <LensPanel />
        {/* THE GLOBE'S PINS WENT WITH THE GLOBE.
            `<GlobeMarker />` stood here -- the DOM half of the place pins,
            always mounted so the node PlacePinsAnchor projected onto was
            stable. Portal 02 is the phone reconstruction now
            (config/portals.ts says why), so nothing inside the Canvas ever
            places those nodes again. They would have stayed invisible -- each
            Pin renders with `visibility: hidden` until a projected frame
            clears it -- but they would still have been two mounted subtrees
            and a jotai subscription serving a portal that no longer exists.
            GlobeMarker.tsx, helpers/globeMarker.ts and the .globe-pin rules in
            globals.css all stay in the tree and stay compiling; restoring the
            globe is this line plus the `interior:` line in config/portals.ts. */}
        {/* Not before entering: the loading screen is ordinary chrome with a
            button to press, so it keeps the ordinary OS pointer. The custom
            cursor is part of the scene and arrives with it. Unmounted rather
            than hidden, so SceneCursor's own cleanup puts the OS pointer back
            and the driver does no per-frame work while the plate is up. */}
        {started && !isCoarsePointer && <SceneCursor />}
        {started && isCoarsePointer && <VisionHandle />}
        {rainTriggered && <RainScene />}
      </div>
      {/* The scroll spacer -- now the travel axis for touch navigation, and
          still the entire reason the stage above is fixed.

          It began as a toolbar fix: a mobile browser only retracts its chrome
          in response to a real scroll, and this page had none (the wrapper was
          exactly one viewport tall with overflow hidden, so scrollHeight ===
          clientHeight). It still does that job -- the same swipe that flies
          the camera also collapses the toolbar, which is precisely why this
          navigation reads the document's scroll instead of capturing the
          gesture.

          One viewport taller than the scroll range it has to provide: the
          stage is fixed and contributes nothing to flow, so the spacer IS the
          document, and a document's scrollable range is its height minus one
          viewport. The range itself is the journey's -- travel plus the holds
          at each destination -- so it comes from config/journey.ts rather than
          being restated here, where it would drift the first time the pacing
          changed. Nothing moves while it scrolls; the camera is what responds.

          Touch only. On desktop the wheel handler still preventDefaults (it
          guards a real trackpad rubber-band), so a taller document would only
          add a scrollbar that could never move. */}
      {isCoarsePointer && (
        <div
          aria-hidden="true"
          className="pointer-events-none w-full"
          style={{ height: `${(JOURNEY_SCROLL_SCREENS + 1) * 100}dvh` }}
        />
      )}

    </NavigationProvider>
  );
}
