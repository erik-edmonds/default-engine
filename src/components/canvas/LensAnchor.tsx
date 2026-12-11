"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame, useThree } from "@react-three/fiber"

import { LENS_PANEL_CLEARANCE } from "@/config/lens"
import { OPTICS_COMPANION_SCALE } from "@/config/optics"
import { lensNode, useLensPanel } from "@/helpers/lensPanel"
import { opticsRun } from "@/helpers/optics"
import { skyFrame } from "@/helpers/skyFrame"

/** How close to the edge the orb may sit and still carry the panel.
 *
 *  The same pixel inset HintAnchor uses, and for the reason written out
 *  there: a fraction of NDC reserves ten times as much of a phone as it does
 *  of a desktop, which is backwards. */
const EDGE_INSET_PX = 24

/** Puts the lens panel where the beacon is, and tells it how much room it has.
 *
 *  THE BEACON'S POSITION IS ALREADY PUBLISHED. BeaconCompanion writes it into
 *  `opticsRun.beacon` every frame so OpticsPulse can use it as the sweep's
 *  origin; this costs one project() on top of that and no new plumbing at all.
 *
 *  Same split as HintAnchor and NavigationProjector, for the same two
 *  reasons: the projection needs the camera so it lives inside <Canvas>, and
 *  the thing it positions is a DOM node outside that tree. Writing
 *  `el.style.transform` in a frame callback rather than re-rendering React for
 *  a position change is the technique this project uses everywhere.
 *
 *  IT ALSO MEASURES, which is new and is the point of the rewrite. Three
 *  numbers go out as CSS custom properties, so the panel can be laid out in
 *  plain CSS against facts only the camera knows:
 *
 *    --lens-clear  where the panel's bottom edge goes: the orb's screen
 *                  radius plus a gap, so the card clears the orb instead of
 *                  sitting on it.
 *    --lens-room   how much height there actually is between that edge and
 *                  the top of the VISIBLE viewport.
 *    --lens-orb-r  the orb's screen radius on its own, so the panel's
 *                  outside-press handler can tell a press on the orb from a
 *                  press on the scene. The orb is not a DOM node; this circle
 *                  is the only handle on it the DOM has.
 *
 *  Deliberately not drei's <Html>: unused everywhere else here, and it would
 *  mount a wrapper div and its own per-frame transform to do what one
 *  project() call does.
 */
export function LensAnchor() {
  const { open } = useLensPanel()
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const v = useMemo(() => new THREE.Vector3(), [])
  /** Last visibility written, so a closed panel costs one assignment rather
   *  than a style write every frame. */
  const shown = useRef(false)
  /** Last values written, for the same reason: these land on a node whose
   *  subtree is laid out in CSS, and writing a custom property that has not
   *  changed still dirties style on it. */
  const wrote = useRef({ clear: -1, room: -1, radius: -1 })

  useFrame(() => {
    const el = lensNode.current
    if (!el) return

    if (!open) {
      if (shown.current) {
        shown.current = false
        el.style.visibility = "hidden"
      }
      return
    }

    const point = v.copy(opticsRun.beacon).project(camera)
    // z > 1 is behind the camera, where project() still returns a plausible
    // x/y mirrored through the origin -- which would park the panel on the
    // opposite side of the frame from the orb it belongs to. The same trap
    // HintAnchor documents.
    const marginX = 1 - (2 * EDGE_INSET_PX) / size.width
    const marginY = 1 - (2 * EDGE_INSET_PX) / size.height
    if (point.z > 1 || Math.abs(point.x) > marginX || Math.abs(point.y) > marginY) {
      if (shown.current) {
        shown.current = false
        el.style.visibility = "hidden"
      }
      return
    }

    const x = (point.x * 0.5 + 0.5) * size.width
    const y = (-point.y * 0.5 + 0.5) * size.height
    el.style.transform = `translate3d(${x}px, ${y}px, 0)`

    // THE ORB'S SCREEN RADIUS, from the live camera rather than a constant.
    //
    // The sphere is modelled at radius 1 and BeaconCompanion scales the group
    // that carries it, so OPTICS_COMPANION_SCALE is its world radius wherever
    // the panel can be open. frameHalfHeight(d) is d * tanV, so the radius as
    // a share of the half-frame is scale / (d * tanV), and half the canvas is
    // what that share is of. `skyFrame` is republished every frame by
    // CameraController and carries the PORTRAIT FOV when portrait is in
    // force, which a constant computed from ISLAND_FOV_Y would not.
    const distance = camera.position.distanceTo(opticsRun.beacon)
    const halfHeight = distance * skyFrame.tanV
    const radius = halfHeight > 0 ? (OPTICS_COMPANION_SCALE / halfHeight) * (size.height / 2) : 0
    const clear = radius + LENS_PANEL_CLEARANCE

    // THE VISIBLE BAND, not the layout viewport. With the on-screen keyboard
    // up, visualViewport is the part of the page anybody can actually see;
    // the orb's projected y is in layout pixels and does not move when the
    // keyboard opens, so without this the panel grows behind the keyboard.
    const vv = typeof window === "undefined" ? null : window.visualViewport
    const bandTop = vv ? vv.offsetTop : 0
    const bandBottom = vv ? vv.offsetTop + vv.height : size.height

    // Pushed up if the keyboard would otherwise cover the card's lower edge.
    const bottomY = Math.min(y - clear, bandBottom - EDGE_INSET_PX)
    const room = Math.max(0, bottomY - (bandTop + EDGE_INSET_PX))
    const lift = y - bottomY

    const last = wrote.current
    if (last.clear !== lift) {
      last.clear = lift
      el.style.setProperty("--lens-clear", `${lift}px`)
    }
    if (last.room !== room) {
      last.room = room
      el.style.setProperty("--lens-room", `${room}px`)
    }
    if (last.radius !== radius) {
      last.radius = radius
      el.style.setProperty("--lens-orb-r", `${radius}px`)
    }

    if (!shown.current) {
      shown.current = true
      el.style.visibility = "visible"
    }
  })

  return null
}
