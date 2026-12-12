"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame, useThree } from "@react-three/fiber"
import { useAtomValue } from "jotai"

import { Beacon } from "@/components/models/Beacon"
import {
  OPTICS_CAMERA_AT,
  OPTICS_COMPANION_DISTANCE,
  OPTICS_SETTLE_LAMBDA,
  OPTICS_WAKE_PATH,
  OPTICS_WAKE_SECONDS,
  opticsLandingEase,
} from "@/config/optics"
import { opticsPhaseAt, opticsRun } from "@/helpers/optics"
import { frameHalfHeight } from "@/helpers/cameraFrame"
import { companionDrop, companionScale } from "@/helpers/stage"
import { xrArmed, xrPriority } from "@/helpers/xr"

/** Hand the beacon's live world position to whoever needs it -- right now
 *  OpticsPulse, which uses it as the wave's origin.
 *
 *  getWorldPosition rather than reading `position` directly: the group happens
 *  to sit under a single identity parent today, so the two agree, but that is
 *  a fact about Scene.tsx's tree rather than anything this file controls.
 *  It also forces the ancestor matrix update, which r3f otherwise does AFTER
 *  frame callbacks -- so reading matrixWorld without it is a frame stale.
 *  Two ancestors deep, this costs nothing. */
function publish(node: THREE.Group) {
  node.getWorldPosition(opticsRun.beacon)
}

/** The orientation the beacon rests at, which the group below gives it by
 *  carrying no rotation at all. Module scope because the frame loop reads it
 *  and must not allocate; a constant rather than a ref because it is one. */
const REST = new THREE.Quaternion()

/** The point being flown, carried through world -> camera -> world.
 *
 *  MODULE SCOPE, not useMemos, and that is the lint talking as much as the
 *  convention: `react-hooks/immutability` flags a value derived during render
 *  and then mutated in a callback. Shared across mounts safely because nothing
 *  reads any of these between frames. */
const FLOWN = new THREE.Vector3()
/** Where the beacon parks, in the CAMERA'S OWN FRAME, which makes it a constant
 *  for as long as the lens is. */
const ANCHOR = new THREE.Vector3()
const ONE = new THREE.Vector3(1, 1, 1)
const CAMERA = new THREE.Matrix4()
const CAMERA_INV = new THREE.Matrix4()

type BeaconCompanionProps = {
  /** Where the beacon rests, in world space. Computed by Hologram from the
   *  call site's position -- this does not know about the pier. */
  position: [number, number, number]
  scale: number
  route?: string
  onActivate?: () => void
}

/** The beacon, and the flight that takes it off its base and onto the screen.
 *
 *  OWNS THE GROUP IT WRITES, rather than being handed a ref to one. The first
 *  version took the node as a prop so Hologram could keep placing it, which
 *  reads well and is wrong twice over: it mutates a prop every frame, and it
 *  splits one object's transform across two files so that neither can be read
 *  on its own. Here Hologram says where the beacon rests and this owns
 *  everything that happens to it afterwards.
 *
 *  INERT UNTIL A RUN STARTS, which is what lets /Blob render the same hologram
 *  with no optics at all. That page passes no `onActivate`, so the beacon falls
 *  back to its route push, no run is ever started, the phase stays `idle` and
 *  the frame callback returns before it touches anything.
 *
 *  WHY IT IS RECOMPUTED RATHER THAN PARENTED TO THE CAMERA: the two reasons
 *  helpers/screenPlane.ts gives. r3f's camera is shared with every portal
 *  interior, so children hung off it leak across a route change, and a portal's
 *  own pass sees a different camera than the one it is finally drawn with. */
export function BeaconCompanion({ position, scale, route, onActivate }: BeaconCompanionProps) {
  const camera = useThree((s) => s.camera)
  const group = useRef<THREE.Group>(null)

  const armed = useAtomValue(xrArmed)

  /** The camera's inverse at the moment it set off, taken once per run. Null
   *  object state rather than a nullable matrix so the frame loop never
   *  allocates one. */
  const departed = useRef(false)
  const departure = useRef(new THREE.Matrix4())
  /** Where the beacon last was IN THE CAMERA'S FRAME, remembered across frames.
   *
   *  Not recoverable from node.position: that is last frame's world position,
   *  and reading it back through THIS frame's camera adds in however far the
   *  camera moved between the two. Mid-pullback that is half a unit a frame,
   *  always backward, so the damp below spent the flight being dragged three
   *  units off the anchor it was already sitting on. */
  const held = useRef(new THREE.Vector3())
  /** Whether `held` means anything yet. False on the pier, and on the frame a
   *  run enters past the tour. */
  const placed = useRef(false)

  /** The tour is authored in world space around the hologram's current spot,
   *  but it is FLOWN relative to wherever this instance actually rests.
   *
   *  The offset is zero today, because OPTICS_WAKE_POINTS[0] and the position
   *  Hologram derives are the same point. It exists so they cannot silently
   *  disagree: config/positions.ts records at length what this codebase pays
   *  when one place holds two copies of a position and only one of them is
   *  updated. */
  const offset = useMemo(() => {
    const first = OPTICS_WAKE_PATH.points[0]
    return new THREE.Vector3(position[0], position[1], position[2]).sub(first)
  }, [position])

  useFrame((state, delta) => {
    const node = group.current
    if (!node) return

    const t = opticsRun.t
    const phase = opticsPhaseAt(t, opticsRun.airborne)
    opticsRun.front = phase !== "idle" && (phase !== "waking" || t >= OPTICS_CAMERA_AT)
    if (phase === "idle") {
      // A BREATH WHILE IT WAITS. The pier now carries a ring widening under
      // the beacon to say the thing is clickable (BeaconLure), and a
      // dead-still orb sitting in the middle of it reads as a prop that the
      // animation happens to be near rather than as the source of it.
      //
      // This file used to return here without touching the transform at all,
      // on the grounds that the JSX below should be the single statement of
      // where the beacon lives. It still is: the bob is written as an OFFSET
      // from the `position` prop every frame, so there is one source for the
      // resting point and no drift -- which matters more than usual here,
      // because OPTICS_WAKE_PATH.points[0] has to keep agreeing with it or the
      // tour silently translates (see `offset` above).
      //
      // Small on purpose. A quarter of the ring's own period, so the two are
      // obviously the same creature, and shallow enough that nothing measured
      // against the resting point moves meaningfully.
      node.position.set(position[0], position[1] + Math.sin(state.clock.elapsedTime * 0.7) * 0.04, position[2])
      placed.current = false
      publish(node)
      return
    }

    // EVERYTHING BELOW HAPPENS IN THE CAMERA'S FRAME, and that is the whole
    // design. The beacon has to look right to a camera that is flying 40 units
    // and turning 26 degrees underneath it, and three attempts at
    // compensating for that in WORLD space each left a piece out: the
    // translation lagged, the rotation was not modelled at all, and the final
    // damp chased an anchor moving at thirty units a second and so never
    // caught it. On screen that was a zigzag.
    //
    // In the camera's own frame the anchor does not move, so there is nothing
    // to compensate for and nothing to tune.
    //
    // Composed here rather than read off camera.matrixWorld, which r3f only
    // refreshes when it renders and is therefore a frame old at this point --
    // half a unit at the pull-back's peak speed.
    CAMERA.compose(camera.position, camera.quaternion, ONE)
    const drop = frameHalfHeight(OPTICS_COMPANION_DISTANCE) * companionDrop()
    const size = companionScale()
    ANCHOR.set(0, -drop, -OPTICS_COMPANION_DISTANCE)

    if (phase === "waking") {
      opticsRun.airborne = true

      const p = Math.min(1, Math.max(0, t / OPTICS_WAKE_SECONDS))
      // Smoothstep rather than a linear sweep of the curve: the beacon starts
      // from rest on its base and finishes parked, so both ends want zero
      // velocity.
      const eased = p * p * (3 - 2 * p)
      // How far the beacon has stopped being something flying over an island
      // and become something resting on the screen.
      const landing = opticsLandingEase(
        Math.min(1, Math.max(0, (t - OPTICS_CAMERA_AT) / (OPTICS_WAKE_SECONDS - OPTICS_CAMERA_AT))),
      )
      // getPointAt, not getPoint: arc-length parameterised, so the beacon
      // holds a steady speed through the tight corners of the circuit instead
      // of racing the long straights and crawling the bends. three caches the
      // length table after the first call, so this allocates nothing.
      OPTICS_WAKE_PATH.getPointAt(eased, FLOWN)
      FLOWN.add(offset)
      // One bob riding on top of the flight, so it reads as something alive
      // rather than something on rails. Faded by the landing, so it is gone
      // before there is a resting place for it to disturb.
      FLOWN.y += Math.sin(p * Math.PI * 2) * 0.18 * (1 - landing)

      if (t < OPTICS_CAMERA_AT) {
        // Still an object in the world, circling an island that is holding
        // still.
        departed.current = false
      } else {
        // THE CAMERA IS LEAVING, SO THE CIRCUIT GOES WITH IT. Whatever is left
        // of the path is re-expressed as the camera saw it on the frame it set
        // off, then drawn from wherever the camera is now -- a rigid carry,
        // translation and rotation together. The island falls away behind and
        // the beacon holds its place in the picture.
        //
        // The blend on top brings it in to the anchor. Both ends of that blend
        // are fixed relative to the lens, which is what makes it safe: the
        // version that lerped between two points moving in different directions
        // turned around halfway.
        if (!departed.current) {
          departure.current.copy(CAMERA).invert()
          departed.current = true
        }
        FLOWN.applyMatrix4(departure.current).lerp(ANCHOR, landing).applyMatrix4(CAMERA)
      }
      node.position.copy(FLOWN)
      held.current.copy(FLOWN).applyMatrix4(CAMERA_INV.copy(CAMERA).invert())
      placed.current = true
      // Absolute, from the resting orientation -- NOT a per-frame slerp toward
      // the camera, which would compound into something whose value depends on
      // the frame rate. REST is identity because the group below carries
      // position and scale and no rotation.
      node.quaternion.copy(REST).slerp(camera.quaternion, landing)
      // A swell as it comes alive, collapsing onto the companion size on the
      // same curve, so size and place arrive together.
      node.scale.setScalar(
        THREE.MathUtils.lerp(scale * (1 + 0.18 * Math.sin(p * Math.PI)), size, landing),
      )
      publish(node)
      return
    }

    // Settling, scanning, companion: one rule, hold the anchor. The damp runs
    // in the camera's frame too, so its target is stationary and a camera in
    // flight carries the beacon with it instead of dragging it along behind.
    //
    // The tour already ends exactly on the anchor, so normally there is
    // nothing left to close. It earns its place when the lens changes under it
    // (a phone turned on its side moves the anchor), and on the path where
    // `start()` seeds the clock past the tour.
    if (!placed.current) {
      held.current.copy(node.position).applyMatrix4(CAMERA_INV.copy(CAMERA).invert())
      placed.current = true
    }
    held.current.lerp(ANCHOR, 1 - Math.exp(-OPTICS_SETTLE_LAMBDA * delta))
    node.position.copy(held.current).applyMatrix4(CAMERA)

    // Rotation matters on a sphere here, which is not obvious: drei's
    // MeshDistortMaterial samples its noise in OBJECT space, so a beacon
    // holding a fixed world rotation while the camera turns shows one frozen
    // lumpy face. Carrying the camera's rotation keeps the distortion moving
    // against the view the way it does on the pier.
    // slerp mutates in place -- no allocation.
    node.quaternion.slerp(camera.quaternion, 1 - Math.exp(-OPTICS_SETTLE_LAMBDA * delta))

    node.scale.setScalar(
      THREE.MathUtils.damp(node.scale.x, size, OPTICS_SETTLE_LAMBDA, delta),
    )
    publish(node)
  },
  // AFTER CameraLook, WHICH IS AT 0.5. The cursor's parallax lands on the camera
  // there, so a beacon placed at 0 is placed against an orientation that is not
  // the one drawn -- by up to four degrees, and by a DIFFERENT amount once a
  // flight starts overwriting the quaternion, which showed as a twitch on the
  // frame the turn began.
  //
  // Only where there is a run to have. /Blob renders this hologram in a bare
  // Canvas with no composer, and a single positive priority is enough to stop
  // fiber drawing at all; see xrPriority.
  onActivate ? xrPriority(armed, 0.6) : 0)

  return (
    <group ref={group} position={position} scale={scale}>
      {/* A unit sphere at the group's origin. The transform is all up here so
          the frame loop has one node to write. */}
      <Beacon route={route} onActivate={onActivate} />
    </group>
  )
}
