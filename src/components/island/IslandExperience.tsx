"use client";

import * as THREE from "three";
import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor, Preload, useProgress } from '@react-three/drei'
import { budgetPortalTargets } from '@/helpers/usePortalTargetBudget'
import { skyScroll, resetSkyScroll } from '@/helpers/skyScroll'
import { useSkyLenis, SKY_SCROLL_SCREENS } from '@/helpers/useSkyLenis'
import { Bloom, EffectComposer, N8AO, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useAppState, raining, clicked, pointer, inSkyJourney, goHomeRequest, musicEnabled, titleScreenActive, sfxEnabled, portalExitRequest, portalEnterRequest , skySequenceStarted} from "@/helpers/StateProvider";
import { useSfx } from "@/helpers/useSfx";
import SoundToggle from "@/components/layout/SoundToggle";
import { AmbientBeds } from "@/components/layout/AmbientBeds";
import { Scene } from "@/components/canvas/Scene";
import { CameraController, type CameraControllerHandle } from "@/components/canvas/CameraController";
import { OpticsCamera } from "@/components/canvas/OpticsCamera";
import { opticsHoldsInput, opticsPhase } from "@/helpers/optics";
import { AvatarController, type AvatarControllerHandle } from "@/components/canvas/AvatarController";
import { Environment } from "@/components/canvas/Environment";
import { SunFlare } from "@/components/canvas/SunFlare";
import { useTimeOfDayCycle } from "@/helpers/useTimeOfDayCycle";
import { timeOfDay } from "@/helpers/timeOfDay";
import { PRESETS } from "@/components/canvas/environmentPresets";
import { PORTALS, portalById } from "@/config/portals";
import { PortalInterior } from "@/components/canvas/PortalInteriors";
import { PortalDestination } from "@/components/layout/PortalDestination";
import { openPortalId } from "@/helpers/StateProvider";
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
import type { PokeballHandle } from "@/components/models/Pokeball";
import { setSceneInputSuppressed } from "@/helpers/cursor";
import { useShortViewport } from "@/helpers/useShortViewport";
import {
  JOURNEY_SCROLL_SCREENS,
  JOURNEY_STOPS,
  JOURNEY_STOP_SCROLL,
  journeyUForScroll,
  routeBetween,
  type JourneyStopId,
} from "@/config/journey";
import {
  SKY_TEXT_CUES,
  SKY_TEXT_LEAD,
} from "@/config/skyJourney";
import { SkyCaption } from "@/components/layout/SkyCaption";
import { SkyContact } from "@/components/layout/SkyContact";
import { SiteMenu } from "@/components/layout/SiteMenu";
import { AchievementToast } from "@/components/layout/AchievementToast";
// Aliased: drei exports a useProgress too (the asset loader's), and it is
// already imported here for the loading screen.
import { useProgress as useAchievementProgress } from "@/helpers/achievements";
// The island's lens. The sky narrows to SKY_FOV_Y during the climb (see
// CameraController), and the corridor's geometry is derived from THAT.
import { ISLAND_FOV_Y } from "@/config/paperSky";

/** N8AO's intensity while the paper world is up.
 *
 *  NOT zero, and the difference is the black spots. n8ao's composite shader
 *  ends with `float finalAo = pow(texel.r, intensity)` (n8ao/dist/N8AO.js:671),
 *  and pow(0.0, 0.0) is explicitly UNDEFINED in the GLSL ES spec. Drivers
 *  typically evaluate pow as exp2(y * log2(x)), so x=0 gives log2(0) = -inf,
 *  0 * -inf = NaN, and every fully-occluded pixel comes out NaN. <Bloom
 *  mipmapBlur levels={7}> then averages that NaN across seven mip levels and
 *  AgX clamps the result to black -- which is how a handful of bad pixels
 *  becomes the big soft black blobs that flicker in and out. Undefined
 *  behaviour is per-driver, which is why it looked intermittent.
 *
 *  Small enough to be invisible (pow(x, 1e-3) is within 0.7% of 1 for any x
 *  above 0.001), large enough to be defined. */
const AO_OFF = 0.001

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
import { NavigationProvider } from "@/components/layout/Navigation";
import { LoadingScreen, type LoadingScreenHandle } from "@/components/layout/LoadingScreen";
import { JourneyRail } from "@/components/layout/JourneyRail";
import { MinimapStage } from "@/components/layout/MinimapStage";
import { MinimapMarker } from "@/components/canvas/MinimapRenderer";

// Debug

const STAMP_DURATION_MS = 420;
// Where the bloom lands once the arrival has ramped it up from 0.
const BLOOM_INTENSITY = 0.85;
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
 *  Only `route` destinations: `prose`/`links`/`none` go nowhere at all. */
const PORTAL_PREFETCH = PORTALS.flatMap((p) =>
  p.destination.kind === "route" ? [p.destination.href] : [],
)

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
  const { from: dayFrom, phase: day, transitionSeconds, skipAhead, resetTo, currentPhase } = useTimeOfDayCycle("day");
  const progress = useProgress((state) => state.progress);
  const sceneReady = progress >= 100;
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
  /** The Poke Ball, so returning home can shut it. */
  const pokeballRef = useRef<PokeballHandle>(null);
  const openPortalRef = useRef(openPortal);
  // Written from an effect, not during render: the compiler's react-hooks/refs
  // rule rejects the latter, and a one-commit lag is immaterial to a listener
  // that only runs on a user gesture.
  useEffect(() => { openPortalRef.current = openPortal }, [openPortal]);
  const [motion, setMotion] = useState(false);
  const [islandMounted, setIslandMounted] = useState(false);
  // Gates the loading screen: once the scene can render (sceneReady) but
  // before `started`, LoadingScreen's point cloud is up and the scene is
  // inert (see CameraHotspot below); clicking Enter runs LoadingScreen's
  // burst() dissolve, which only flips `started` once it resolves.
  const [started, setStarted] = useState(false);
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
  // Upper bound on device pixel ratio, walked by PerformanceMonitor below.
  const [dprCeiling, setDprCeiling] = useState(2);
  /** Set once the ceiling has reached its floor, or the monitor has given up.
   *  Every change of it reallocates the scene's render targets, so the point
   *  is to stop changing it -- see the note on PerformanceMonitor. */
  const dprPinned = useRef(false);
  // Flips on the click, before burst() has even started -- `started` is 420ms
  // later. Only <Bloom> uses it, so its shader compile is paid while the black
  // plate still covers the screen instead of on a bare frame.
  const [entering, setEntering] = useState(false);
  const loadingScreenRef = useRef<LoadingScreenHandle>(null);
  // The Bloom effect instance, ramped by gsap rather than by React state --
  // driving intensity through state would re-render this component and the
  // whole canvas tree every frame across the one second where smoothness
  // matters most.
  const bloomRef = useRef<{ intensity: number } | null>(null);
  // Re-entrancy guard for handleEnter: set synchronously before any await,
  // so a second click during burst() can't fire a second burst.
  const startingRef = useRef(false);
  // Favicon.tsx (the home button) is rendered from layout.tsx, outside this
  // component's tree, so it needs this atom rather than local state to know
  // to hide itself while the loading screen is up.
  const setTitleScreenActive = useSetAtom(titleScreenActive);
  // Must match the LoadingScreen's own mount condition below, which is plain
  // `!started`. Gating on `sceneReady && !started` only covered the window
  // AFTER loading finished but before Enter -- so for the whole time assets
  // were actually loading (sceneReady false), the logo sat on top of the
  // loading screen.
  useEffect(() => { setTitleScreenActive(!started); }, [started, setTitleScreenActive]);
  const [nameStamped, setNameStamped] = useState(false);
  /** Which of SKY_TEXT_CUES is current, or -1 before the first. */
  const [skyCueIndex, setSkyCueIndex] = useState(-1);
  const [active, setActive] = useState(0);
  // A marker is hidden in exactly two cases:
  // - `current`: wherever the camera is at/heading to right now -- its own
  //   marker should never be visible in front of you.
  // - `departingFrom`: the single hotspot you *just* left -- hidden only
  //   for as long as it's still inside the camera's view frustum (checked
  //   continuously, see CameraHotspot's onOffscreen), so it can't pop back
  //   into view mid-flight or the instant you arrive somewhere new. Once
  //   it's actually off-screen it reappears on its own -- every other
  //   non-current marker is visible all the time, with no click-gating.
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
  /** The camera is standing at Home. From the camera rather than from
   *  hotspotNav, which says "home" from the instant a flight there BEGINS, and
   *  goes on saying it while the beacon has the camera somewhere else. */
  const [cameraHome, setCameraHome] = useState(true);
  const [rainTriggered, setRainTriggered] = useState(false);
  /** The island map, expanded. Desktop only -- see the Minimap mount below. */
  const [mapOpen, setMapOpen] = useState(false);
  /** The site menu's modal, reported up so it can join the list below.
   *  Owned by SiteMenu; mirrored here because the suppression flag has one
   *  writer and this is it. */
  const [menuOpen, setMenuOpen] = useState(false);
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
      Boolean(openPortal) || mapOpen || menuOpen || lensOpen || opticsHoldsInput(opticsPhaseValue),
    );
    // Restoring on unmount matters more than it looks: the flag is module
    // state, so a page that unmounted while suppressed would leave the next
    // mount's scene dead.
    return () => setSceneInputSuppressed(false);
  }, [openPortal, mapOpen, menuOpen, lensOpen, opticsPhaseValue]);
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
  // the first genuine interaction (a pointer move, a hotspot, the Poke Ball,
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
  const rotate = useAtomValue(clicked);
  const [dragged, setDragged] = useAtom(pointer);
  const setInSkyJourneyAtom = useSetAtom(inSkyJourney);
  // THE PAPER WORLD IS NOT PRE-WARMED WHILE THE JOURNEY IS PARKED.
  //
  // This used to flip `skyWorldMounted` 2.5s after the island started, so the
  // ~21MB of cardboard cloud and star would be fetched and their textures
  // uploaded while nothing was animating -- rather than on the Poke Ball
  // click, where the stall landed inside zoomIn's tween and gsap's
  // lagSmoothing(0) turned it into a visible jump.
  //
  // That was the right fix for a journey you could enter. There is no longer
  // a click to protect, so all it did was download twenty-one megabytes and
  // build an invisible world on every island visit. Restoring it is this
  // effect again -- see the re-enable list at the top of config/skyJourney.ts.

  const setSkySequenceStarted = useSetAtom(skySequenceStarted);
  const skySequenceValue = useAtomValue(skySequenceStarted);
  // Read, not just written: the journey rail hides while the sky sequence
  // owns the camera, since the scroll no longer means anything then.
  const isInSkyJourneyValue = useAtomValue(inSkyJourney);
  // The journey's scroll. Alive only up in the paper world; see useSkyLenis.
  useSkyLenis(isInSkyJourneyValue);
  const goHomeRequestValue = useAtomValue(goHomeRequest);
  const setMusicEnabled = useSetAtom(musicEnabled);
  const setSfxEnabled = useSetAtom(sfxEnabled);
  const playSfx = useSfx();
  const cameraControllerRef = useRef<CameraControllerHandle>(null);
  const avatarControllerRef = useRef<AvatarControllerHandle>(null);
  const isSequenceRunning = useRef(false);
  const isInSkyJourney = useRef(false);
  const skyCueRef = useRef(-1);
  const handleEnter = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    // Synchronously, before any await: a fullscreen request made after one is
    // judged to have lost its user gesture and is refused. Does nothing on
    // iPhone, which has no Fullscreen API for ordinary elements -- that is
    // what the scroll spacer below is for.
    requestSceneFullscreen();
    setEntering(true);
    // A real user gesture -- flips sound on here (not before) so every
    // gated Howl (SoundToggle's waves.mp3, Speaker's music.mp3, Sky.tsx's
    // rain.mp3) can start playing with no autoplay restriction to work
    // around. Set before playSfx("click") so the Enter click's own sound
    // is included, not silently swallowed by the switch still being off.
    setSfxEnabled(true);
    playSfx("click");
    // Started alongside the burst, not after it: intro() snaps the camera to
    // its pulled-back start immediately, and doing that while the plate is
    // still opaque is what makes the dissolve reveal a moving camera rather
    // than a static frame that then starts moving.
    const settled = cameraControllerRef.current?.intro();
    // `started` (which wakes the hotspots/UI back up) only flips once the
    // burst/dissolve animation has actually finished.
    await loadingScreenRef.current?.burst();
    setStarted(true);
    await settled;
  }, [playSfx, setSfxEnabled]);

  // The staggered reveal. gsap rather than a setTimeout chain so it matches
  // burst()'s idiom and cleans itself up on unmount; tweenDuration collapses
  // the whole sequence to near-instant under prefers-reduced-motion.
  useEffect(() => {
    if (!started) return;
    // Ramp the bloom in over the same window instead of popping it. The effect
    // is already mounted (at intensity 0, from the click), so its shader
    // compile happened under the opaque plate rather than on a bare screen.
    // Held so it can be killed: unmounting during the 1.6s ramp otherwise
    // leaves a tween writing .intensity onto a disposed postprocessing effect.
    let bloomTween: gsap.core.Tween | null = null;
    if (bloomRef.current) {
      bloomTween = gsap.to(bloomRef.current, { intensity: BLOOM_INTENSITY, duration: tweenDuration(1.6), ease: "power2.out" });
    }
    const timeline = gsap.timeline();
    timeline.call(() => setRevealStage(1), undefined, tweenDuration(0.5));
    timeline.call(() => setRevealStage(2), undefined, tweenDuration(0.9));
    timeline.call(() => setRevealStage(3), undefined, tweenDuration(1.4));
    return () => { timeline.kill(); bloomTween?.kill(); };
  }, [started]);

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
  // (Real interactions -- a hotspot, the Poke Ball, the Gear -- also set this,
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
  // It used to nudge toward the guitar, the clouds and the Poke Ball too.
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

  // THE SKY JOURNEY NO LONGER CAPTURES THE WHEEL.
  //
  // There used to be a hundred lines here: a wheel handler that called
  // preventDefault and pushed the delta into a hand-written integrator, plus
  // a touch handler synthesising deltas from clientY because "there's no
  // wheel event on a touchscreen at all". Both are gone. The journey is a
  // real document now -- see the spacer at the bottom of this file and
  // useSkyLenis -- so the browser does the scrolling, which means the
  // trackpad, the scrollbar, the keyboard and the mobile toolbar's own
  // retraction all behave without anything here knowing about them.
  //
  // Two bugs went with it. The capture also swallowed the site menu's own
  // overflow scroll whenever the menu was opened mid-journey, because the
  // handler ran on window and did not check. And the touch path integrated
  // its own momentum, so a swipe on a phone coasted differently from a
  // trackpad flick on a desktop.
  //
  // What is left is the non-journey case, which still has to suppress the
  // trackpad's elastic rubber-band when there is genuinely nothing to
  // scroll.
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
    if (route) return cameraControllerRef.current?.flyRoute(route);
    return cameraControllerRef.current?.flyTo(position, rotation);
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
  // Set when we move the scroll ourselves, so our own listener doesn't read
  // the resulting event as the visitor scrolling.
  const suppressScrollUntil = useRef(0);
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
    isCoarsePointer && started && !isInSkyJourney.current && !isSequenceRunning.current
    && !isJumping.current && !openPortalRef.current;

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

  // THE JOURNEY'S OWN CLOCK.
  //
  // Lenis advances the scroll from gsap's ticker (see useSkyLenis); this
  // reads the result once a frame and hands it on. It used to own the
  // integrator too -- a coast, a magnet and a settle, all removed with the
  // wheel capture above.
  //
  // Still a frame loop rather than a scroll listener, because the scroll
  // keeps easing after the input stops: a `scroll` event fires on input, not
  // on every frame of the coast, and the scene has to follow the coast.
  useEffect(() => {
    if (!isInSkyJourneyValue) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      // THE DAMPED VALUE, not the target. `skyScroll.target` is where the
      // scroll has been taken; `display` is where it has actually eased to,
      // and the scene is drawn at the latter. Driving the controllers from
      // the target would put them a coast ahead of everything that reads
      // `display` -- measured once as a block showing on the left while the
      // corridor had already switched to keeping the right clear.
      // READ, NOT PUSHED. The camera, the avatar, the corridor, the text and
      // the cards all read `skyScroll.display` for themselves inside r3f's
      // own loop, so this rAF no longer hands the number to anyone -- it
      // only derives React state from it. Pushing it here made this loop a
      // second clock, and whichever of the two ran first decided whether the
      // camera and the subject agreed on where they were that frame.
      const shown = skyScroll.display;
      // The "voyager" unlock stood here. It is parked with the achievement
      // itself -- see config/achievements.ts -- because this whole loop is
      // gated on being in a journey that can no longer be entered.
      // Same span rule skyTextFocus uses to lean the camera, and they have to
      // agree or the camera leans toward a block that is not there. Below the
      // lead there is no block at all: the sky is deliberately wordless for
      // the first stretch, so you land and look before it starts talking.
      let nextCue = shown < SKY_TEXT_LEAD ? -1 : 0;
      for (let i = SKY_TEXT_CUES.length - 1; i >= 0; i--) {
        if (shown >= SKY_TEXT_CUES[i].threshold) {
          nextCue = i;
          break;
        }
      }
      if (nextCue !== skyCueRef.current) {
        skyCueRef.current = nextCue;
        setSkyCueIndex(nextCue);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // The exhaustive-deps suppression that stood here is gone with the thing
    // it excused: it named `unlock`, and the "voyager" unlock was parked out
    // of this loop with the achievement itself. The rule reports nothing now,
    // so the directive was dead and lint said so.
  }, [isInSkyJourneyValue]);

  // PARKED. Nothing calls this.
  //
  // It is the sky journey's launch sequence -- materialise the dragonite,
  // dolly in, capture the origin, lift off, climb, and hand the camera to the
  // scroll-driven corridor. The journey is deferred (see the note at the top
  // of config/skyJourney.ts) and the Pokeball that rang this doorbell is
  // scenery now, so this has no caller.
  //
  // Kept verbatim rather than deleted: it is the only place the eight-step
  // hand-off between LoadingScreen, CameraController, AvatarController and
  // the sky atoms is written down in the right order, and re-deriving that
  // from the pieces is how the hand-off bugs got made the first time.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const handleUpClick = async () => {
    setHasInteracted(true);
    if (isSequenceRunning.current) return;
    isSequenceRunning.current = true;
    try {
      setMusicEnabled(false);
      // The stamp and the rest of the island's chrome leave NOW, not when the
      // camera finally arrives seven seconds later.
      setSkySequenceStarted(true);
      // The expanded island map has no sky gating of its own, so if it happened
      // to be open it would sit over the entire sequence. Everything else in
      // the chrome fades on the atom above; this one has to be told.
      setMapOpen(false);
      await avatarControllerRef.current?.materializeDragonite();
      await cameraControllerRef.current?.zoomIn();
      // Anchor the sky to where the avatar actually stands before anything
      // climbs. The camera's flyUp target is derived from the avatar's sky
      // pose, so this has to happen first -- otherwise the sequence assumes
      // AVATAR_BASE_POSITION and the avatar teleports away from the camera on
      // the first sky frame, halving its size between two frames.
      avatarControllerRef.current?.captureSkyOrigin();
      // The Dragonite leaves the ground FIRST. The camera used to start its
      // climb on the same frame the sequence began, pulling away from a
      // character still standing on the sand.
      await avatarControllerRef.current?.liftOff();
      // THE CAMERA GOES UP ALONE, AND ARRIVES FIRST.
      //
      // These used to run together for five seconds, so the whole ascent was
      // spent looking at a character parked in the middle of the frame. Now
      // the camera climbs by itself, settles on the paper sky, and only then
      // does the cardboard cutout rise into the shot from under the bottom
      // edge. The sky is handed to the camera the moment it lands -- it can
      // frame where the subject WILL be, because cameraSkyPose derives from
      // the same avatarSkyPose(0) the rise targets.
      await cameraControllerRef.current?.flyUp();
      cameraControllerRef.current?.beginSkyJourney();
      isInSkyJourney.current = true;
      setInSkyJourneyAtom(true);
      // NO BLOCK YET, and that is deliberate -- see SKY_TEXT_LEAD. The reader
      // gets a page of scroll in the paper sky before it starts talking; the
      // wheel handler puts the first one up when the axis reaches the lead.
      skyCueRef.current = -1;
      setSkyCueIndex(-1);
      await avatarControllerRef.current?.riseIntoSky();
      // After its own rise, not the camera's: until this the entry tween owns
      // the avatar's position and the sky driver would fight it for it.
      avatarControllerRef.current?.beginSkyJourney();
    } finally {
      isSequenceRunning.current = false;
    }
  };


  // The dive lived here: scuba swap, swim to the island edge, dive with the
  // camera, wash, sessionStorage handshake, route to /portfolio. It is gone
  // because /portfolio already has an entrance -- the Models portal's
  // destination is that page. Two doors to one room, and this was the door you
  // had to find a prop on a beach to open. The wash and DIVE_ARRIVAL_KEY went
  // with it; nothing arrives at /portfolio mid-animation any more.

  /** Fly back to the establishing shot from wherever on the island you are --
   *  the same route, sound and portal-close as any other trip, because it is
   *  the same trip. handleJump already returns early when you are stood at the
   *  destination, so pressing home at home does nothing. */
  const travelHome = () => handleJump("home");

  const handleGoHome = async () => {
    if (isSequenceRunning.current) return;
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
    // Two different trips home. Out of the sky journey it is a whole sequence
    // -- the avatar has to come down and change back. On the island it is just
    // a flight, and before this it was nothing at all.
    if (!isInSkyJourney.current) {
      await travelHome();
      return;
    }
    isSequenceRunning.current = true;
    // try/finally for the same reason as handleJump: isSequenceRunning also
    // gates scrollNavActive(), so a throw in the middle of this sequence would
    // leave scroll navigation dead with no way back short of a reload.
    try {
      isInSkyJourney.current = false;
      setInSkyJourneyAtom(false);
      setSkySequenceStarted(false);
      // Before the flight below, so the sky driver stops writing the camera
      // and flyTo owns the descent outright.
      cameraControllerRef.current?.endSkyJourney();
      skyCueRef.current = -1;
      setSkyCueIndex(-1);
      beginHotspotTransition("home");
      // A second way out of a hotspot that doesn't go through flyToHotspot, so
      // it has to close an open portal itself.
      closePortal();
      await Promise.all([
        cameraControllerRef.current?.flyTo(HOME_VIEWPOINT_POSITION, HOME_VIEWPOINT_ROTATION),
        avatarControllerRef.current?.returnHome(),
      ]);
      await avatarControllerRef.current?.spinAndTransform("base");
      resetSkyScroll();
      // Shut the ball. It has no self-closing path: the open clip is parked
      // paused at half its duration, so without this the lid stayed open and
      // `click` stayed true -- and the next click merely toggled the beam off
      // without firing onRelease, which is why it took two clicks to come back
      // up here.
      pokeballRef.current?.close();
      setMotion(false);
      // Put the scroll navigation back at the top with the camera, or the next
      // swipe would be read against a scroll position left over from before the
      // sky journey and jump somewhere unrelated along the path.
      if (isCoarsePointer) {
        suppressScrollUntil.current = performance.now() + 250;
        window.scrollTo(0, 0);
        cameraControllerRef.current?.endJourney();
      }
    } finally {
      isSequenceRunning.current = false;
    }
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
      if (event.key !== "Escape") return;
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
  const lastGoHomeHandled = useRef(0);
  useEffect(() => {
    if (goHomeRequestValue > 0 && goHomeRequestValue !== lastGoHomeHandled.current) {
      lastGoHomeHandled.current = goHomeRequestValue;
      goHomeRef.current();
    }
  }, [goHomeRequestValue]);


  /** The name belongs to Home. Leaving hides it on the click; coming back
   *  shows it on arrival. */
  const nameHidden =
    revealStage < 1 || !!openPortal || skySequenceValue || !cameraHome || hotspotNav.current !== "home";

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
          // Gone from the CLICK, not from the arrival.
          //
          // This was gated on `inSkyJourney`, which only turns true once the
          // camera has finished climbing -- so the stamp sat over the zoom and
          // the whole five-second rise, roughly seven seconds of a sequence it
          // has no business being in. `skySequenceStarted` flips on the Poke
          // Ball click, which is the moment the island stops being the subject.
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
          <div className={isShortViewport ? "flex flex-row items-baseline gap-2" : "relative"}>
            {revealStage >= 1 && <h1 data-cursor={nameHidden ? undefined : "text"} className={`scene-type animate-stamp font-nunito uppercase ${isShortViewport ? "text-2xl" : "text-[clamp(1.5rem,7.2vw,2.25rem)] sm:text-5xl md:text-6xl"} tracking-tight text-[#d25a1a]`}>Erik Edmonds</h1>}
            {/* FLUID BELOW THE FIRST BREAKPOINT, because the name is twelve
                characters and Tailwind's base step is a fixed 36px: at 404px
                "ERIK EDMONDS" measured 400px wide against a 40px left inset
                and lost its last letter off the right edge. Every breakpoint
                here is min-width, so nothing below `sm` was ever adapting.
                Clamped rather than stepped so a 320px phone is covered too,
                and capped at the 2.25rem it used to be so `sm:` and up are
                untouched. */}
            {/* KEPT ON A LANDSCAPE PHONE, BESIDE THE NAME. It used to be
                dropped there -- "at that height every line costs more than it
                gives, and the role is the least load-bearing string on
                screen". The first half of that was right and the second was
                wrong: it is the only place on the island that states the
                profession at all, and dropping it hid that from the device
                most likely to see this site first.

                It costs nothing to keep. The short-viewport container is
                already `flex-row items-baseline`, so at a smaller size the
                role sits on the SAME line as the name and the lockup is no
                taller than it was. A landscape phone has width to spare; it
                was height that was short. */}
            {nameStamped && (
              <p
                data-cursor={nameHidden ? undefined : "text"}
                className={`scene-type font-nunito font-semibold text-[#d25a1a] ${
                  isShortViewport ? "text-sm" : "text-xl sm:text-2xl md:text-3xl"
                }`}
              >
                Data Scientist
              </p>
            )}
          </div>
        </div>
        {/* The sky journey's text, back in the DOM and visible again.
            
            It was moved into the scene as paper cards on strings, because a
            full-width DOM caption was being painted straight across the
            Dragonite. The cards fixed that and brought their own problem: a
            sign hanging in the sky, three or four words wide, which is not
            what the reference does at all. This is the third answer -- real
            type, in the half of the frame the camera has leaned away from, so
            nothing has to be painted over anything. See SkyCaption.
            
            It is its own live region, so the sr-only duplicate that shadowed
            the 3D text is gone with the cards. */}
        {skyCueIndex >= 0 && <SkyCaption index={skyCueIndex} />}
        {/* Mounted for the whole sequence, not gated on the cue: it places and
            reveals itself from the journey's own state each frame, and
            mounting it late would mean its first frame landed before it had
            a box to sit against. See SkyContact. */}
        {skySequenceValue && <SkyContact />}
        <div
          className={`flex flex-row items-center gap-2 absolute z-10 transition-opacity duration-300 ${sceneReady && revealStage < 2 ? "invisible opacity-0" : "visible opacity-100"}`}
          style={{ top: "calc(1.25rem + var(--safe-top))", right: "calc(1.25rem + var(--safe-right))" }}
        >
          {/* THE SOUND TOGGLE NOW LIVES INSIDE THE MENU.

              It owns no audio -- the beds are AmbientBeds, mounted once
              below -- so SiteMenu is free to render it in whichever of its
              two places suits, which is what it does. */}
          {/* The ambient beds, mounted once and never moved. The switch
              above is free to be rendered wherever the menu wants it; this
              is the thing that must not be torn down. */}
          {/* `started` as well as the sound switch: coming back from the scan
              viewer is a client-side navigation, so `sfxEnabled` survives from
              the previous visit while this remounts with the loading screen
              up. See the note on the early return in AmbientBeds. */}
          <AmbientBeds currentPhase={currentPhase} started={started} />
          <SiteMenu
            soundToggle={<SoundToggle currentPhase={currentPhase} bare />}
            onOpenChange={setMenuOpen}
          />
          {/* Wrapped rather than gating the row: this div also holds
              SoundToggle, and hiding the row would take the mute button with
              it. The cube is the time-of-day control -- there is no day cycle
              in the paper sky, so it has nothing to say up there. Leaves on the
              Poke Ball click, with the name stamp. */}
          {/* UNMOUNTED, not faded. Faded out it still occupied its slot in this
              flex row, so the sound toggle stayed put and left a cube-shaped
              hole against the right edge. */}
          {!skySequenceValue && (
            <PhaseCube from={dayFrom} phase={day} transitionSeconds={transitionSeconds} onAdvance={skipAhead} />
          )}
          {/* NO VR BUTTON HERE ANY MORE. The way into VR is the headset
              standing in the Models portal -- a 3D object you walk up to,
              not a control in a corner. Its session logic lives on in
              helpers/useEnterXr.ts. */}
        </div>
        {/* Touch navigates by scrolling through the scene (see the scroll
            state machine above and the spacer at the bottom of this file).
            The rail is the only chrome that navigation gets: it says which of
            the four destinations you are at and lets you jump, and it clears
            itself about a second after you stop scrolling.

            Touch only. Desktop already has four labelled ring markers in the
            world answering the same question, and a rail there would be a
            second answer permanently over the scene.

            Hidden while a portal is open, alongside the name stamp: the rail
            navigates the journey, and inside a portal the journey is not what
            the screen is for. The way out is the home button, which stays. */}
        {isCoarsePointer ? (
          <JourneyRail
            labels={HOTSPOT_LABELS}
            visible={sceneReady && started && !isInSkyJourneyValue && !openPortal}
            horizontal={isShortViewport}
            // Parked at a portal, and not already on the way somewhere else.
            // This now says only where you ARE -- whether a tap travels is
            // canTravel below, which is true nearly everywhere.
            parkedAt={jumping || !PORTAL_STOP_IDS.has(hotspotNav.current) ? null : asJourneyStop(hotspotNav.current)}
            canTravel={!jumping}
            onJump={handleJump}
          />
        ) : (
          /* The same rail, as the keyboard's way into a scene that is otherwise
             pure 3D picking. Hidden until focus enters it (see .keyboard-rail
             in globals.css), so a mouse user still sees only the ring markers
             and the "second answer on screen" objection above still holds.

             `parkedAt` differs from the touch version on purpose. There it
             means "in a portal's hold band", because the rail tracks a
             continuous scroll and jumping only makes sense once you have
             stopped. On desktop the camera is always AT a discrete stop, Home
             included -- so the current stop is simply where you are, and
             gating it on PORTAL_STOP_IDS would leave a keyboard user at Home
             facing four disabled buttons and no way to move. */
          <div className="keyboard-rail">
            <JourneyRail
              labels={HOTSPOT_LABELS}
              visible={sceneReady && started && !isInSkyJourneyValue && !openPortal}
              horizontal={false}
              // NOT gated on `jumping`, unlike the touch rail above.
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
          dpr={[1, dprCeiling]} style={{ width: "100%", height: "100dvh" }}>
          {/* ONE writer for dpr, deliberately.

              This used to be two: PerformanceMonitor walking `dprCeiling` (React
              state, feeding the `dpr` prop above) AND <AdaptiveDpr>, which calls
              setDpr itself off its own reading of the same frame times. Two
              independent controllers reacting to one signal oscillate, and every
              oscillation is not free: a dpr change resizes the composer's
              buffers, N8AO's chain, Bloom's seven mip levels and all of the
              portals' render targets. On a machine already running slowly
              PerformanceMonitor's onDecline fires about every 2.5s, so the
              scene was reallocating most of its GPU memory on a loop -- which
              is its own source of dropped and half-drawn frames.

              PerformanceMonitor is the one kept: it is explicit, bounded to
              [1, 2], and steps rather than scales.

              AND IT ONLY EVER RATCHETS DOWN, in halves, and then stops.
              Measured under a 20x CPU throttle -- which is the only way to
              see this at all, since it cannot happen on a machine that holds
              60fps -- the old form stepped the ratio NINE times in one pass
              through the journey, 1.75 -> 1.5 -> 1.25 -> 1, and every step
              disposed and immediately recreated thirty render targets:
              134 textures -> 104 -> 134, on a frame costing 71 to 177ms
              against a 50ms median.

              That is a loop that feeds itself. Dropped frames make it lower
              the ratio; lowering the ratio reallocates the composer's
              buffers, N8AO's chain, Bloom's mip levels and every portal
              target, which drops more frames; so it lowers it again. The
              thing meant to rescue a slow machine was a steady source of
              180ms stalls on one -- "on the last slide it does some weird
              jittering", which is where the scene is heaviest and so where
              this trips first.

              Three changes, all aimed at paying the cost as few times as
              possible rather than at adapting well:

                onIncline does nothing. Climbing back up costs exactly the
                same reallocation, and on a borderline machine it buys a
                moment of sharpness and then falls straight back down. One
                permanent step of softness beats a stall every few seconds.

                Halves, not quarters: at most two steps from 2 to 1.

                flipflops/onFallback stops the monitor adapting again. It
                pins whatever ceiling has been reached rather than dropping
                to 1: drei counts a flipflop whenever the trend reverses,
                callbacks or not, so a machine that merely hovers near the
                threshold would otherwise be forced to the lowest quality
                for the rest of the session by two wobbles during the load. */}
          {/* UNMOUNTED for a session, and it is the only thing that is.
              A 120Hz headset session ratchets drei's internal `refreshrate`
              up, which flips the DESKTOP decline threshold from 40fps to 60 --
              for the rest of the page's life, because its api object is
              useState and unmounting is the only way to clear it. `idle`
              rather than `!armed`: the frame that ends a session is the most
              expensive one the page ever renders, so XR_SETTLE_MS of
              `settling` keeps that spike out of the monitor's first sample. */}
          {xrPhaseValue === "idle" && <PerformanceMonitor
            flipflops={2}
            onFallback={() => {
              dprPinned.current = true
            }}
            onDecline={() => {
              if (dprPinned.current) return
              setDprCeiling((d) => {
                const next = Math.max(1, +(d - 0.5).toFixed(2))
                if (next <= 1) dprPinned.current = true
                return next
              })
            }}
          />}
          {/* DISABLED, NOT UNMOUNTED, while VR is armed.
              `enabled={false}` makes postprocessing subscribe its frame
              callback at priority 0 instead of 1 (`useFrame(fn, enabled ?
              renderPriority : 0)` in its source) -- which is exactly what is
              needed, because fiber COUNTS prioritised subscribers and will
              not auto-render while any exist. Unmounting would also reach
              zero, but it rebuilds the whole pass chain on the way back, and
              this scene has already been burned once by that -- see the N8AO
              note just below. It also restores gl.toneMapping on unmount,
              which is a grade change in the middle of a transition.

              The composer stays mounted, so its NoToneMapping pin stays in
              force -- XrTransition step 4 is what puts AgX back on the
              renderer for the session. */}
          {/* multisampling IS the scene's antialiasing, and it is stated here
              rather than left to the library default because it spent a long
              time silently being zero.

              @react-three/postprocessing defaults this to 8 and the scene
              never drew with it: helpers/usePortalTargetBudget.ts patches
              setRenderTarget to strip MSAA off drei's portal FBOs, and its
              predicate also matched the composer's own input buffer -- N8AO
              forces a depthTexture onto it, which was the discriminator. So
              the island rendered with no AA of any kind, and the blur that
              was reported as "the scene looks blurry" was partly this and
              partly the dpr ratchet. The predicate is fixed; writing the
              number here means the next person can see what it is without
              knowing any of that. */}
          <EffectComposer enabled={!xrArmedValue} multisampling={8}>
            {/* Turned DOWN in the paper world, not unmounted. Ambient occlusion
                is exactly what a cutout must not have -- it puts contact shading
                into the gaps between flat shapes and turns a sheet of paper back
                into an object -- but mounting and unmounting a child of
                <EffectComposer> rebuilds its whole pass chain mid-session, and
                the frame that came back after it did was the island's sky with
                the entire paper world missing from it, while the scene graph
                said every prop was present and visible. Turning it down costs
                one uniform and leaves the chain alone.

                Down, though -- NOT to zero. See AO_OFF. */}
            <N8AO halfRes aoRadius={1.2} intensity={isInSkyJourneyValue ? AO_OFF : 1.2} distanceFalloff={1} quality={isCoarsePointer ? "performance" : "medium"} />
            {/* Before Bloom, so the flare's hot core blooms like any other
                highlight rather than sitting flat on top of the image. */}
            <SunFlare />
            {/* Held back until Enter is clicked, so the world visibly "lights up"
                as you enter rather than looking fully lit under the loading screen.
                luminanceThreshold was 1 -- "strictly brighter than white" -- so
                with the composer running a HalfFloat buffer essentially nothing
                ever cleared it. 0.9 catches the sun/moon disc, the water's
                specular dapples, the campfire core and the hottest key-facing
                sand, and nothing else. The 0.3 smoothing is a soft knee so
                pixels crossing the threshold as the sun travels its arc fade in
                instead of popping (the default 0.03 is knife-edged).
                mipmapBlur was explicitly false, which forces postprocessing's
                deprecated half-resolution Kawase path -- true is both wider and
                cheaper. */}
            {/* A CALLBACK ref, not an object ref. <Bloom> is a plain function
                component whose wrapper memoises on `JSON.stringify(props)`, and
                in React 19 `ref` arrives as an ordinary prop -- so an object ref
                gets stringified the moment it holds the effect, whose
                parent/children cycle throws and takes the whole canvas down.
                JSON.stringify drops function values, so a callback is safe. */}
            {entering ? <Bloom ref={(effect: unknown) => { bloomRef.current = effect as { intensity: number } | null }} mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.3} intensity={0} radius={0.7} levels={7} /> : <></>}
            {/* Last, and the single biggest change to how this scene reads.
                <EffectComposer> pins renderer.toneMapping to NoToneMapping
                while it's mounted, and nothing was putting a curve back -- so
                every linear value above 1 clipped flat to white (the lake
                glare, day's brightest sand losing all texture). AgX rolls
                highlights off filmically instead. Outside the `started` gate
                so the curve exists on frame one. */}
            {/* The film grain that used to sit here is GONE, not disabled.
                It was an OVERLAY <Noise> pass driven by <SkyGrain> off the
                altitude ramp, added when the sky wanted "an old time grainy
                texture of homemade films", and taken out on the plain note
                that it is not wanted. Removed rather than held at zero: a
                full-screen pass costs its fill every frame whatever its
                opacity, and this scene is already fill-bound. */}
            <ToneMapping mode={ToneMappingMode.AGX} />
          </EffectComposer>
          <color attach="background" args={["#0a0a0a"]} />
          {islandMounted && <Suspense fallback={null}>
            <Environment from={dayFrom} target={day} transitionSeconds={transitionSeconds} />
            <group>
              <Scene pokeballRef={pokeballRef} showSeagulls={currentPhase !== "night"} />
              <AvatarController ref={avatarControllerRef} />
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
              {sceneReady && revealStage >= 3 && !isCoarsePointer && !openPortal && opticsPhaseValue !== "scanning" && <>
                {/* <group visible={!motion}><NavTotems onUp={() => { setMotion(true); handleUpClick(); }} onDown={() => { setMotion(true); handleDownClick(); }} /></group> */}
                <CameraHotspot label={HOTSPOT_LABELS["upper"]} labelsIntro={labelsIntro} position={UPPER_ISLAND_HOTSPOT_POSITION} onClick={handleUpperIslandHotspotClick} hidden={isHotspotHidden("upper")} viewpoint={HOTSPOT_VIEWPOINTS["upper"].position} pendingOffscreen={isHotspotPendingOffscreen("upper")} onOffscreen={() => handleHotspotOffscreen("upper")} />
                <CameraHotspot label={HOTSPOT_LABELS["left-tree"]} labelsIntro={labelsIntro} position={LEFT_TREE_HOTSPOT_POSITION} onClick={handleLeftTreeHotspotClick} hidden={isHotspotHidden("left-tree")} viewpoint={HOTSPOT_VIEWPOINTS["left-tree"].position} pendingOffscreen={isHotspotPendingOffscreen("left-tree")} onOffscreen={() => handleHotspotOffscreen("left-tree")} />
                <CameraHotspot label={HOTSPOT_LABELS["moon-island"]} labelsIntro={labelsIntro} position={MOON_ISLAND_HOTSPOT_POSITION} onClick={handleMoonIslandHotspotClick} hidden={isHotspotHidden("moon-island")} viewpoint={HOTSPOT_VIEWPOINTS["moon-island"].position} pendingOffscreen={isHotspotPendingOffscreen("moon-island")} onOffscreen={() => handleHotspotOffscreen("moon-island")} />
                <CameraHotspot label={HOTSPOT_LABELS["home"]} labelsIntro={labelsIntro} position={HOME_HOTSPOT_POSITION} onClick={handleHomeHotspotClick} hidden={isHotspotHidden("home")} viewpoint={HOTSPOT_VIEWPOINTS["home"].position} pendingOffscreen={isHotspotPendingOffscreen("home")} onOffscreen={() => handleHotspotOffscreen("home")} />
              </>}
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
                  author={portal.credit}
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
              blocked={Boolean(openPortal) || skySequenceValue || xrArmedValue}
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
            {/* The view follows the cursor; the camera never moves. Same
                desktop-only gate as CursorDriver -- it reads the same
                pointerState, which SceneCursor only populates where there is a
                hovering pointer to read. */}
            {/* Not during the sky journey: the cursor parallax swings the view a few
                degrees, and up there the sky driver owns the camera outright. */}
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
            {!isCoarsePointer && !skySequenceValue && <MinimapMarker />}
            <Preload all />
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
        {/* Where you are on the island, and the shape of the route joining the
            four destinations -- neither of which anything on screen said before.
            Desktop only: touch has the rail, and a third answer to "where am I"
            would be one too many.

            Hidden with the rest of the chrome inside a portal, and during the
            sky journey, where the camera is 100 units above the map and the dot
            would sit pinned to an edge claiming a position it does not have. */}
        {/* ONE ELEMENT, NOT TWO. The corner widget and the expanded map are
            the same map, scaled -- so the open really is the small one growing
            rather than a second one appearing where the first had been.

            It also puts the page back to THREE live WebGL contexts. The old
            pair ran a second MinimapFace inside the overlay, and the cost of
            building that fourth context is precisely what made the grow
            invisible: measured at +146ms to first draw, by which time the
            tween was 90% done. See MinimapStage.tsx. */}
        {!isCoarsePointer && (
          <MinimapStage
            open={mapOpen}
            visible={sceneReady && started && !skySequenceValue && !openPortal}
            labels={HOTSPOT_LABELS}
            currentStop={hotspotNav.current}
            onOpen={() => setMapOpen(true)}
            onPick={(id) => {
              setMapOpen(false);
              handleJump(id);
            }}
            onClose={() => setMapOpen(false)}
            phase={day}
          />
        )}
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
        {/* Plain DOM + 2D-canvas overlay, not a second WebGL canvas -- see
            LoadingScreen.tsx for why. Unmounted (not just hidden) once
            `started` flips, so its animation loop actually stops. */}
        {!started && (
          <LoadingScreen ref={loadingScreenRef} progress={progress} isCoarsePointer={isCoarsePointer} onEnter={handleEnter} />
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
      {isCoarsePointer && !isInSkyJourneyValue && (
        <div
          aria-hidden="true"
          className="pointer-events-none w-full"
          style={{ height: `${(JOURNEY_SCROLL_SCREENS + 1) * 100}dvh` }}
        />
      )}

      {/* AND THE SKY JOURNEY'S OWN, on the same principle.

          The stage above is fixed and contributes nothing to flow, so a
          spacer IS the document -- which is what gives the paper world a
          real scrollbar, real keyboard paging, real touch and a mobile
          toolbar that retracts. The journey used to capture the wheel and
          integrate the delta itself, and had none of those.

          Every pointer type, not just coarse: this replaces the capture
          rather than supplementing it, and a desktop reader needs the axis
          as much as a phone does. The two spacers are mutually exclusive --
          the island's navigation is switched off for the duration of the
          journey (scrollNavActive) and this one is not mounted outside it,
          so the document only ever has one axis on it. */}
      {isInSkyJourneyValue && (
        <div
          aria-hidden="true"
          className="pointer-events-none w-full"
          // svh, NOT dvh. `dvh` tracks the DYNAMIC viewport, so when a
          // phone's URL bar retracts the spacer shrinks by about ten per cent
          // while the scroll position holds -- and the journey's offset,
          // which is a fraction of the document, jumps forward by over a
          // thousand units mid-scroll. `svh` is the SMALL viewport height and
          // does not move, so the document stays put and only `limit` shifts
          // by the toolbar's height out of some twenty-one thousand pixels.
          // useSkyLenis re-anchors across whatever is left.
          style={{ height: `${(SKY_SCROLL_SCREENS + 1) * 100}svh` }}
        />
      )}
    </NavigationProvider>
  );
}
