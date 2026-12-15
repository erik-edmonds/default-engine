'use client';

import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { AppState } from '@/helpers/Interfaces';
import { timeOfDay } from '@/helpers/timeOfDay';
import { atom } from 'jotai'
import { atomWithStorage } from 'jotai/utils'

const AppStateContext = createContext<AppState | undefined>(undefined);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  // Fixed initial value so SSR and the client's first render always agree --
  // computing time() directly in useState() runs it once on the server and
  // again at hydration, and if the real clock crosses an hour boundary (4,
  // 6, 14, 17, 18) in between, server and client land in different theme
  // buckets, causing a hydration mismatch on anything themed (e.g.
  // Favicon's fill colors). Deferring the real read to a post-mount effect
  // keeps the first paint deterministic; it then corrects to the real
  // time-of-day immediately after.
  const [theme, setTheme] = useState<string>("day");
  const syncTheme = useCallback(() => setTheme(timeOfDay()), []);
  useEffect(() => { syncTheme(); }, [syncTheme]);

  return (
    <AppStateContext.Provider value={{ theme, setTheme }}>
      {children}
    </AppStateContext.Provider>
  );
}

// Custom hook to consume the state in other components
export function useAppState() {
  const context = useContext(AppStateContext);
  if (!context) throw new Error('useAppState must be used within AppStateProvider');
  return context;
}


// Atoms
export const pointer = atom(false)
export const hovered = atom(false)
export const raining = atom(false)
export const goHomeRequest = atom(0) // incrementing counter -- bumped to request a return-home
export const thunder = atom(0) // incrementing counter -- bumped on cloud click to trigger a thunder burst

// Incrementing counter -- bumped on cloud click to request rain.
//
// Deliberately a counter and not a boolean, and deliberately separate from
// `raining` above. `raining` is the *output* (RainScene.jsx's DOM overlay
// reads it); this is the *input*. Clicking a cloud while it's already raining
// has to restart the hold timer, and a boolean can't express that -- setting
// an already-true boolean is a no-op React bails out of, so the effect that
// owns the timer never re-runs and the rain gets stranded on. See
// RainController.tsx, which is the single owner of the whole rain lifecycle.
export const rainRequest = atom(0)

// A request that any open hotspot portal be closed. Exists because closing one
// means writing a wouter route, and wouter reads `location` at render: calling
// it from page.tsx's top level breaks the static prerender of "/" with
// "ReferenceError: location is not defined". PortalRouteSync lives inside
// <Canvas> (whose children never render on the server) and owns every wouter
// call; this atom is how the page asks it to act.
//
// `seq` is the incrementing counter that makes each request distinct. `flyBack`
// is the caller's INTENT, and the two callers want opposite things:
//
//   - A jump or a ring click is already flying somewhere else. It closes the
//     portal on its way past and must NOT also fly back out to the portal's
//     own viewpoint, or two flights fight over the camera. flyBack: false.
//   - The home button pressed while inside a portal is not going anywhere else
//     yet -- stepping back out to just outside the portal IS the whole action.
//     flyBack: true.
//
// It was a bare counter, which meant only the first behaviour existed and the
// home button had no way to ask for the second.
export interface PortalExitRequest {
  seq: number
  flyBack: boolean
}
export const portalExitRequest = atom<PortalExitRequest>({ seq: 0, flyBack: false })

// The mirror of the above: a request to OPEN a portal, by its /item/:id id.
//
// Exists for the keyboard. Entering is otherwise a double-click or a
// press-and-hold on the portal mesh, and a keyboard can produce neither -- so
// the rail needs a way to say "open this one" without being able to call wouter
// itself (same constraint as the exit request: wouter reads `location` at
// render and "/" is statically prerendered).
export interface PortalEnterRequest {
  seq: number
  id: string | null
}
export const portalEnterRequest = atom<PortalEnterRequest>({ seq: 0, id: null })

// The id of the portal currently open ("/item/:id"), or null. The route itself
// is the source of truth and stays that way -- this is a read-only mirror of
// it, published by PortalRouteSync for the benefit of code that can't call
// wouter. Same reason as titleScreenActive above: wouter reads `location` at
// render, so every wouter call is confined to inside <Canvas>, and anything
// outside it that needs to know whether a portal is open has to be told.
// Currently that's the hint director, which shows "double-click to enter"
// only until the first portal is opened and "click home to exit" only while
// one is.
export const openPortalId = atom<string | null>(null)

// The portal you were inside when you last left the island by a link, or null.
//
// A link inside a portal (a project card, say) navigates off the island with
// the portal still open, and the scene unmounts there and then. This store
// outlives it -- it is mounted in the root layout -- so when the home button
// on that page brings you back, the island can arrive in front of the portal
// you left rather than at the establishing shot: the same place the home
// button takes you from inside a portal.
//
// Written by PortalRouteSync when a portal opens (the id) and when it closes
// inside the scene (null). An unmount writes nothing, which is exactly what
// leaves it set in the one case that matters. IslandExperience consumes it.
export const portalLeftFrom = atom<string | null>(null)

// True while CameraController is animating the camera (a hotspot flight, the
// avatar zoom-in). Anything else that writes camera.rotation has to stand down
// while this is set, or it fights the flight and wins.
//
// Specifically: drei's CameraShake captures camera.rotation once on mount and
// then WRITES it every frame as baseline + offset. Mounted mid-flight -- which
// is what happens when a click lands on both a hotspot ring and a cloud behind
// it, firing thunder -- it overwrites flyTo's rotation slerp, and on unmount
// leaves the camera holding a rotation captured partway through the flight.
// The camera reaches the destination position looking the wrong way.
export const cameraFlying = atom(false)

// True while the LiDAR-scan title screen is up (page.tsx: sceneReady &&
// !started). Favicon.tsx reads this to hide the home button during load --
// it's rendered from layout.tsx, outside page.tsx's own component tree, so
// local state there can't reach it directly.
// Defaults to TRUE -- hidden -- because the failure is asymmetric. page.tsx
// corrects this in an effect, but an effect cannot run before the first paint,
// so a `false` default meant the home button was painted over the loading
// screen for the whole window between first render and hydration. That window
// is invisible on a warm dev server and seconds long on a real cold load.
// Starting hidden makes the worst case "appears a frame late" instead of
// "sits on top of the loading screen". Icon.tsx scopes this to the island
// route so the other pages still get their way home.
export const titleScreenActive = atom(true)

// Master sound switch (SoundToggle.tsx) -- gates every sound in the app,
// music included. Off during the loading screen; page.tsx's handleEnter
// flips this true as part of the Enter click itself, a real user gesture,
// so every gated Howl can start playing immediately with no autoplay
// restriction to work around.
export const sfxEnabled = atom(false)

// The browser is refusing to play, despite the switch above being on.
//
// Written by AmbientBeds, which owns the Howls and so is the only thing that
// hears a `playerror`; read by SoundToggle, which draws the only indication
// the listener has that sound is on. The two used to be one component and
// this was local state -- see the note at the top of AmbientBeds for why
// they had to come apart.
export const sfxBlocked = atom(false)

// Guitar prop's own toggle -- expresses intent only ("I want music
// playing"), independent of whether the master switch above currently
// allows anything to be heard. Guitar.tsx gates actual playback on
// `musicEnabled && sfxEnabled` together, so this is a child control: you
// can "turn music on" while muted and it starts the moment you unmute,
// the same way an app's own volume survives your system output being
// muted and unmuted.
export const musicEnabled = atom(false)

// Incrementing counter -- bumped when something whose whole effect is audible
// (the guitar) is activated while the master switch above is off. SoundToggle
// reads it and pops a short callout on itself, because it is the control that
// fixes the problem. A counter, not a boolean, for the same reason as
// rainRequest: clicking again while the callout is already up has to restart
// its timer, and re-setting a true boolean is a no-op React bails out of.
export const soundOffNudge = atom(0)
// CHRISTMAS MODE, switched by the tree beside the time-of-day cube. Off until
// this visitor turns it on, and remembered on their device either way. The key
// is new with the off default: browsers that had stored the old "festive"
// value start off like everyone else.
// The scene never reads this directly to draw: it eases festiveRun.amount
// (helpers/festive.ts) toward it, so the snow, the hat and the tree all fade
// together rather than popping.
export const festiveOn = atomWithStorage("christmas", false)
