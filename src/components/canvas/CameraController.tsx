"use client"

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame, useThree } from "@react-three/fiber"
import { useSetAtom } from "jotai"
import gsap from "gsap"
import { ISLAND_FOV_Y, ISLAND_FOV_Y_PORTRAIT } from "@/config/camera"
import { cameraFrame, publishCameraFrame } from "@/helpers/cameraFrame"

import { prefersReducedMotion, tweenDuration } from "@/helpers/motion"
import { cameraFlying } from "@/helpers/StateProvider"
import { cameraBase, initCameraBase, setCameraBase, setCameraBaseFromEuler } from "@/helpers/cameraBase"
import { xrActive } from "@/helpers/xr"
import { ISLAND_CAMERA_POSITION, ISLAND_CAMERA_ROTATION } from "@/config/positions"
import { journeyPose, trapezoid, type Route } from "@/config/journey"
gsap.ticker.lagSmoothing(0)
// The arrival dolly: how far back along its own view axis the camera starts,
// and how much higher, before settling onto the island framing.
const INTRO_PULLBACK = 7
const INTRO_LIFT = 1

// --- route flights ---------------------------------------------------------
//
// A jump's duration is its length at a fixed cruising speed, clamped at both
// ends. 15 units a second is roughly the pace of scrolling the same ground on
// the itinerary, which is the standard a jump should be held to: a jump is
// meant to be the trip you would have scrolled, taken for you.
//
// The previous sqrt scaling at 1.6-3.6s ran the longest route at 26 units a
// second -- and with an accelerating ease, peaking near 52 -- which through a
// 25-degree corner slews the view at about 125 degrees a second. That is what
// made a jump read as being flung rather than travelling.
const ROUTE_UNITS_PER_SECOND = 15
const ROUTE_MIN_SECONDS = 3
const ROUTE_MAX_SECONDS = 6

// --- the journey spring ---------------------------------------------------
//
// The scroll sets a target distance along the path; this is what actually
// moves the camera there, so the view carries weight instead of being welded
// to the finger. Slightly under-damped (below the critical 2*sqrt(STIFFNESS)),
// which leaves a small settle at the end of a flick rather than an abrupt
// stop.
//
// Softer than the first version, because the path is now four times longer:
// the same constants over twelve screens of scrolling read as sluggish rather
// than weighty.
const JOURNEY_STIFFNESS = 55
const JOURNEY_DAMPING = 13
// How far past either end of the journey the spring may carry the camera
// before being pulled back. Past the ends the pose is extrapolated along the
// path's tangent, so this stays small enough to keep that extrapolation
// somewhere sensible.
const JOURNEY_RUBBER_BAND = 0.01
// One stalled frame must not integrate a huge step. This matters more here
// than anywhere else in the app: gsap.ticker.lagSmoothing(0) above means a
// long frame really does arrive as a long delta, and an unclamped spring
// integrator does not merely stutter -- it diverges and throws the camera.
const MAX_DELTA = 1 / 30
// Below this the spring is considered arrived, so it stops writing and lets
// the camera sit exactly on the target rather than jittering around it.
const JOURNEY_REST_EPSILON = 0.00002

export interface CameraControllerHandle {
  /** `ease` is gsap's, applied to BOTH the position tween and the quaternion
   *  slerp, and defaults to the symmetric "power2.inOut" every call site used
   *  before it existed. A function is allowed -- gsap core accepts one, no
   *  plugin -- which is how the optics pull-back places its peak velocity at a
   *  named moment rather than in the middle.
   *
   *  NOTHING THAT OVERSHOOTS. `rotateProgress.t` is fed straight into
   *  slerpQuaternions, so a curve leaving [0, 1] extrapolates past the
   *  destination orientation and whips the camera. Rules out back.* and
   *  elastic.*. */
  flyTo: (
    position: THREE.Vector3,
    rotation: THREE.Euler,
    duration?: number,
    ease?: string | ((progress: number) => number),
  ) => Promise<void>
  intro: (duration?: number) => Promise<void>
  /** Drive the camera along the scroll journey. `u` is the target distance
   *  along the path, 0 at Home and 1 at Contact; the spring is what actually
   *  moves. Safe to call on every scroll event -- it only sets a target.
   *  `enterAt` seeds the spring when the journey is first taken up, for a
   *  caller that knows the camera is already somewhere along it. */
  setJourney: (u: number, enterAt?: number) => void
  /** Fly an authored route between two destinations -- the rail's jumps and
   *  the desktop ring clicks. Unlike flyTo, which is a straight line and a
   *  slerp, this follows a curve that is known to clear the islands. */
  flyRoute: (route: Route) => Promise<void>
  /** Hand the camera back to the tweens, so the spring stops writing and
   *  cannot fight a flight. */
  endJourney: () => void
}

/** Live camera flights, as gsap handles.
 *
 *  Module-level and not a ref, for the same reason cameraBase is: the caller
 *  is XrTransition, which is not this component and holds no handle to it.
 *  There is exactly one CameraController in the app -- it is mounted once by
 *  IslandExperience -- so a module-level set has exactly one owner. */
const flights = new Set<gsap.core.Tween | gsap.core.Timeline>()

const track = <T extends gsap.core.Tween | gsap.core.Timeline>(tween: T): T => {
  flights.add(tween)
  tween.eventCallback("onComplete", ((previous) => () => {
    flights.delete(tween)
    previous?.()
  })(tween.eventCallback("onComplete")))
  tween.eventCallback("onInterrupt", ((previous) => () => {
    flights.delete(tween)
    previous?.()
  })(tween.eventCallback("onInterrupt")))
  // Returns the tween so a caller that needs the handle -- intro keeps one so
  // beginFlight can supersede it -- can keep registering in one expression.
  return tween
}

/** Cancel every flight in progress, synchronously.
 *
 *  Each kill fires that flight's onInterrupt, which calls endFlight() and
 *  resolves its promise -- so `cameraFlying` comes back to false and no
 *  awaiter is left hanging. That is why flyTo's missing onInterrupt had to
 *  be fixed in the same change as this; see the note on it. */
export function abortFlights() {
  for (const tween of [...flights]) tween.kill()
  flights.clear()
}

export const CameraController = forwardRef<CameraControllerHandle>((_props, ref) => {
  const { camera, controls } = useThree()
  const setCameraFlying = useSetAtom(cameraFlying)
  // Counted, not a bare boolean: flights can overlap (a click landing while an
  // earlier one is still running), and the first to finish must not report
  // "done" on behalf of the one still going.
  const activeFlights = useRef(0)
  // Held so a real flight can supersede it. Both tween camera.position, and
  // gsap's default overwrite:false would let them fight -- the hotspot rings
  // become clickable slightly before the arrival dolly has finished.
  const introTween = useRef<gsap.core.Tween | null>(null)
  const beginFlight = () => {
    introTween.current?.kill()
    introTween.current = null
    // Hand the camera to the tweens. The journey spring writes position and
    // orientation every frame, so left running it would simply overwrite the
    // flight and the camera would never leave the path. Here rather than in
    // flyTo so every flight is covered by the same guarantee.
    journey.current.active = false
    journey.current.v = 0
    activeFlights.current += 1
    setCameraFlying(true)
  }
  const endFlight = () => {
    activeFlights.current = Math.max(0, activeFlights.current - 1)
    if (activeFlights.current === 0) setCameraFlying(false)
  }

  /** Register a flight so entering VR can cancel it.
   *
   *  A flight is a gsap tween writing camera.position over one to five
   *  seconds. Handing the camera to a headset while one is mid-flight means
   *  gsap and three's XR pose both writing it every frame -- and gsap would
   *  win on its own schedule, which on a head-tracked display is the worst
   *  possible outcome. So they are killed, not waited for.
   *
   *  Kept as a Set of live tweens rather than one `current` slot because
   *  flights OVERLAP by design -- that is why activeFlights is a counter and
   *  not a boolean. Entries remove themselves: gsap guarantees exactly one
   *  of onComplete/onInterrupt per tween, and both routes through
   *  endFlight() already exist. */
  useEffect(() => {
    flights.clear()
    return () => flights.clear()
  }, [])

  // Seed the aim before anything can layer a look-offset on top of it.
  // CameraLook mounts later (it waits for `started`) and would otherwise find
  // an identity quaternion and swing the camera to face world -Z.
  useEffect(() => {
    initCameraBase(camera.quaternion)
  }, [camera])

  const syncOrbitTarget = (rotation: THREE.Euler, distance = 10) => {
    const target = (controls as { target?: THREE.Vector3 } | null)?.target
    if (!target) return
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(rotation)
    target.copy(camera.position).addScaledVector(forward, distance)
  }

  // The journey's state. All refs: this runs in the frame loop and in scroll
  // handlers, neither of which wants a re-render.
  const journey = useRef({
    active: false,
    /** Where the scroll says we should be, 0..1 along the whole path. */
    target: 0,
    /** Where the spring actually is -- may sit just outside 0..1 mid-settle. */
    u: 0,
    /** ...and its velocity, in units of u per second. */
    v: 0,
  })
  const journeyScratch = useMemo(() => ({ position: new THREE.Vector3(), look: new THREE.Vector3() }), [])

  useFrame((_state, delta) => {
    // NOTHING HERE RUNS IN A SESSION, AND ONE RETURN COVERS ALL OF IT.
    //
    // Everything below writes the camera: the lens, and the island journey's
    // spring. In a session three
    // writes camera.position and camera.quaternion from the headset pose
    // every frame and then builds both eye matrices from them -- so each of
    // these would be a fight that three wins, except for the lens, which it
    // does not: fov is copied into the eye cameras from the XR projection,
    // and writing it here only poisons `cameraFrame` with the headset's number
    // for whatever reads it next.
    //
    // This single line is also what stands the island spring down, which
    // matters more than it looks: the spring's target is a scroll offset,
    // and a person who turns their head has not scrolled.
    //
    // Deliberately NOT a priority change. This callback is already at
    // priority 0, so it is not part of fiber's render gate and has nothing
    // to give up there -- see xrPriority for the three that are.
    if (xrActive.current) return

    // THE LENS, every frame: wider on a narrow frame so the beach props stay
    // in shot (see ISLAND_FOV_Y_PORTRAIT), and the frame it adds up to
    // published for everything that places something against the picture.
    // The publish is unguarded on purpose: it must be true on every frame,
    // including ones where the window changed and the fov did not.
    if (camera instanceof THREE.PerspectiveCamera) {
      const fov = cameraFrame.portrait ? ISLAND_FOV_Y_PORTRAIT : ISLAND_FOV_Y
      if (Math.abs(camera.fov - fov) > 0.001) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
      publishCameraFrame(camera.fov, camera.aspect)
    }

    // --- the island journey ------------------------------------------------
    const j = journey.current
    if (!j.active) return

    if (prefersReducedMotion()) {
      // Overshoot is exactly what this setting exists to remove, so the spring
      // is not softened here -- it is skipped.
      j.u = j.target
      j.v = 0
    } else {
      const dt = Math.min(delta, MAX_DELTA)
      // Semi-implicit (symplectic) Euler: velocity first, then integrate the
      // NEW velocity into position. Explicit Euler with the same constants
      // gains energy every step and walks the camera away.
      j.v += (JOURNEY_STIFFNESS * (j.target - j.u) - JOURNEY_DAMPING * j.v) * dt
      j.u += j.v * dt

      // The rubber band. Clamping u alone would let the spring keep pushing
      // against the wall and then snap; zeroing the outward velocity at the
      // limit is what makes it turn around.
      const low = -JOURNEY_RUBBER_BAND
      const high = 1 + JOURNEY_RUBBER_BAND
      if (j.u < low) { j.u = low; if (j.v < 0) j.v = 0 }
      else if (j.u > high) { j.u = high; if (j.v > 0) j.v = 0 }

      if (Math.abs(j.target - j.u) < JOURNEY_REST_EPSILON && Math.abs(j.v) < JOURNEY_REST_EPSILON) {
        j.u = j.target
        j.v = 0
      }
    }

    journeyPose(j.u, journeyScratch.position, journeyScratch.look)
    camera.position.copy(journeyScratch.position)
    // lookAt rather than a slerp between the two nearest viewpoints: the path
    // curves, so an orientation interpolated only between destinations would
    // have the camera facing off into open water for most of a leg. Aiming at
    // the look curve keeps the cluster framed the whole way, and at each
    // destination the look point sits on that viewpoint's own view axis, so
    // the arrival framing is identical to a hotspot flight's.
    camera.lookAt(journeyScratch.look)
    // Publish the aim, like every other rotation writer -- CameraLook composes
    // its cursor offset on this, and a writer that skips it desyncs the two.
    setCameraBase(camera.quaternion)
    syncOrbitTarget(camera.rotation)
  })

  useImperativeHandle(ref, () => ({
    setJourney: (u, enterAt) => {
      const j = journey.current
      if (!j.active) {
        // Where the spring starts when the journey is taken up, which is not
        // always where the scroll says -- a caller returning from a flight
        // knows the camera is already at a particular point on the path and
        // passes it, so the camera glides from there rather than snapping.
        j.active = true
        j.u = enterAt ?? u
        j.v = 0
        // The arrival dolly tweens camera.position too, and gsap's default
        // overwrite:false would let the two fight. Same reason beginFlight
        // kills it.
        introTween.current?.kill()
        introTween.current = null
      }
      j.target = u
    },
    endJourney: () => {
      journey.current.active = false
      journey.current.v = 0
    },
    // The arrival move, fired at the same moment as the loading screen's
    // burst() rather than after it -- the snap to the wide start below happens
    // while the plate is still opaque, so what you see as it dissolves is a
    // camera already settling instead of a static frame.
    //
    // Position only. A rotation tween here would have to be unwound by
    // flyTo's quaternion slerp the moment you click a hotspot, for no visual
    // gain at this distance.
    //
    // Deliberately does NOT call beginFlight(): cameraFlying gates hint
    // sequencing and Thunder, and an arrival is not a journey.
    intro: (duration = 2.8) =>
      new Promise<void>((resolve) => {
        const forward = new THREE.Vector3(0, 0, -1).applyEuler(ISLAND_CAMERA_ROTATION)
        camera.position
          .copy(ISLAND_CAMERA_POSITION)
          .addScaledVector(forward, -INTRO_PULLBACK)
          .setY(ISLAND_CAMERA_POSITION.y + INTRO_LIFT)
        camera.rotation.copy(ISLAND_CAMERA_ROTATION)
        setCameraBaseFromEuler(ISLAND_CAMERA_ROTATION)
        syncOrbitTarget(camera.rotation)

        introTween.current = track(gsap.to(camera.position, {
          x: ISLAND_CAMERA_POSITION.x,
          y: ISLAND_CAMERA_POSITION.y,
          z: ISLAND_CAMERA_POSITION.z,
          duration: tweenDuration(duration),
          // Decelerating rather than symmetric: this should read as arriving
          // somewhere, not as a camera being moved.
          ease: "power2.out",
          onUpdate: () => syncOrbitTarget(camera.rotation),
          // Resolved on interrupt as well as completion, so an early hotspot
          // click can never leave handleEnter awaiting a promise that will
          // now never settle.
          onInterrupt: () => resolve(),
          onComplete: () => {
            introTween.current = null
            resolve()
          },
        }))
      }),
    flyRoute: (route) =>
      new Promise<void>((resolve) => {
        beginFlight()
        const seconds = THREE.MathUtils.clamp(
          route.length / ROUTE_UNITS_PER_SECOND,
          ROUTE_MIN_SECONDS,
          ROUTE_MAX_SECONDS,
        )
        const progress = { t: 0 }
        // Seeded from the route's own start so the first frame writes the
        // departure pose rather than leaving the camera wherever it was for a
        // tick -- gsap does not call onUpdate until the ticker comes round.
        route.poseAt(0, journeyScratch.position, journeyScratch.look)
        track(gsap.to(progress, {
          t: 1,
          duration: tweenDuration(seconds),
          // LINEAR, with the shaping done by the journey's own trapezoid below.
          // Not a stylistic preference: gsap's power eases are continuous, so
          // their speed peaks at roughly twice the mean in the middle of the
          // flight -- which on these routes is exactly where the corners are.
          // trapezoid ramps up, holds a CONSTANT cruise for about two thirds of
          // the way, then ramps down, so the fastest moment is only ~1.2x the
          // mean. It is the same profile the scroll uses, imported rather than
          // reimplemented so the two can never drift apart.
          ease: "none",
          onUpdate: () => {
            route.poseAt(trapezoid(progress.t), journeyScratch.position, journeyScratch.look)
            camera.position.copy(journeyScratch.position)
            camera.lookAt(journeyScratch.look)
            // Published like every other rotation writer, or CameraLook
            // composes its cursor offset onto a stale aim.
            setCameraBase(camera.quaternion)
            syncOrbitTarget(camera.rotation)
          },
          onComplete: () => {
            endFlight()
            resolve()
          },
          onInterrupt: () => {
            endFlight()
            resolve()
          },
        }))
      }),
    flyTo: (position, rotation, duration = 2.5, ease = "power2.inOut") =>
      new Promise<void>((resolve) => {
        beginFlight()
        const total = tweenDuration(duration)
        // The aim, not camera.quaternion: starting the slerp from the offset
        // orientation would carry the cursor's tilt all the way to the
        // destination, and the arrival rotation would be off by it. Visually
        // continuous either way, because CameraLook keeps adding the same
        // offset on top of whatever the slerp publishes.
        const startQuaternion = cameraBase.clone()
        const endQuaternion = new THREE.Quaternion().setFromEuler(rotation)
        const rotateProgress = { t: 0 }
        const turnFraction = 0.75
        const turnStart = total * (1 - turnFraction)
        const turnDuration = total * turnFraction

        const timeline = gsap.timeline({
          onComplete: () => {
            endFlight()
            resolve()
          },
          // THE ONLY ONE OF THE FLIGHTS THAT LACKED THIS. flyRoute and
          // intro both had it; this did not, and it never showed
          // because nothing in the app killed a flight. abortFlights() now
          // does. Without this line, killing a flyTo would strand its
          // awaiter forever AND leave activeFlights above zero for the rest
          // of the session -- and `activeFlights.current === 0` is the guard
          // on the journey spring, so the scroll journey would be
          // permanently dead with nothing on screen to say why.
          onInterrupt: () => {
            endFlight()
            resolve()
          },
        })
        track(timeline)
        timeline.to(
          camera.position,
          {
            x: position.x,
            y: position.y,
            z: position.z,
            duration: total,
            ease,
            onUpdate: () => syncOrbitTarget(camera.rotation),
          },
          0,
        )
        timeline.to(
          rotateProgress,
          {
            t: 1,
            duration: turnDuration,
            ease,
            onUpdate: () => {
              camera.quaternion.slerpQuaternions(startQuaternion, endQuaternion, rotateProgress.t)
              setCameraBase(camera.quaternion)
              syncOrbitTarget(camera.rotation)
            },
          },
          turnStart,
        )
      }),
  }))

  return null
})

CameraController.displayName = "CameraController"
