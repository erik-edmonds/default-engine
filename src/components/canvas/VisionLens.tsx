"use client"

import { useEffect, useMemo, useState } from "react"
import * as THREE from "three"
import { useFrame, useThree, type RootState } from "@react-three/fiber"

import {
  VISION_FADE_SECONDS,
  VISION_FLOOD_SECONDS,
  VISION_IDLE_SECONDS,
  VISION_SMALLEST_PX,
  VISION_START,
  VISION_START_TOUCH,
  VISION_WANDER,
  VISION_WANDER_AREA,
  visionRadius,
} from "@/config/vision"
import { cursorScreen, isPointerOverChrome, pointerState, recheckPointerOverChrome } from "@/helpers/cursor"
import { prefersReducedMotion } from "@/helpers/motion"
import {
  vision,
  visionAllowed,
  visionFlooded,
  visionHandle,
  visionHandleNode,
  visionNameNode,
  visionOn,
  visionSize,
  visionTouch,
} from "@/helpers/vision"
import { VisionPass } from "@/lib/vision/pass"

/** The Lens's place in the composer. `few` is for a machine or a screen that
 *  wants fewer points. */
export function VisionLens({ few }: { few: boolean }) {
  const camera = useThree((s) => s.camera)
  const pass = useMemo(() => new VisionPass(camera as THREE.PerspectiveCamera), [camera])

  useEffect(() => () => pass.dispose(), [pass])
  useFrame(({ size }) => pass.aim(size, few))

  return <primitive object={pass} dispose={null} />
}

/** How fast the circle opens and shuts, and catches the cursor back up. */
const GROW_LAMBDA = 9
/** How closely the circle follows a pinch: quick, but smoothing over the
 *  steps a trackpad reports it in. */
const SIZE_LAMBDA = 16
const CATCH_UP_SECONDS = 0.5
/** From his feet to about his chest. */
const ERIK_HEIGHT = 1
const NAME_REFRESH_SECONDS = 0.5
/** The corner the buttons are in, top right, which a hop keeps out of. */
const BUTTONS = { width: 170, height: 110 }

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const toward = (from: number, to: number, step: number) =>
  from < to ? Math.min(to, from + step) : Math.max(to, from - step)
const between = ([low, high]: readonly [number, number]) => low + Math.random() * (high - low)

const spot = new THREE.Vector3()

/** Where the Lens is and how big, worked out once a frame. */
class Driver {
  private grow = 0
  private flood = 0
  /** Seconds it has been welcome here with nobody doing anything. */
  private idle = 0
  private lastX = -1
  private lastY = -1
  private lastTouch = -1
  private wasAllowed = false
  /** Put somewhere to start, for want of a pointer to be at. */
  private placed = false
  /** Looking round by itself, and where it has got to on the current hop. */
  private wandering = false
  private hops = 0
  private hopped = 0
  private hopLength = 0
  private pause = 0
  private from = { x: 0, y: 0 }
  private to = { x: 0, y: 0 }
  /** 1 when the circle is wherever the cursor is. */
  private caught = 1
  private erik: THREE.Object3D | null = null
  private rect: DOMRect | null = null
  private rectAge = Infinity
  private nameStyle = ""

  step({ scene, camera, size }: RootState, delta: number, coarse: boolean) {
    const dt = Math.min(delta, 0.05)
    const allowed = visionAllowed()
    const on = visionOn()
    const flooded = visionFlooded()
    const still = prefersReducedMotion()

    if (allowed && !this.wasAllowed) this.arrive(scene, camera, size, coarse)
    this.wasAllowed = allowed
    this.wander(scene, camera, size, dt, allowed && on, coarse, still)

    // ---- where
    const held = visionHandle.current
    if (this.wandering) {
      // Placed by the wander.
    } else if (coarse) {
      if (held) {
        vision.x = held.x
        vision.y = held.y
      }
    } else if (cursorScreen.started) {
      this.caught = Math.min(1, this.caught + dt / CATCH_UP_SECONDS)
      vision.x += (cursorScreen.x - vision.x) * this.caught
      vision.y += (cursorScreen.y - vision.y) * this.caught
    }

    // ---- how big
    const pointer = cursorScreen.started ? pointerState.inWindow && !isPointerOverChrome() : this.placed
    const here = this.wandering || (coarse ? held !== null : pointer)
    this.grow = THREE.MathUtils.damp(this.grow, allowed && on && here ? 1 : 0, GROW_LAMBDA, dt)
    if (this.grow < 0.004) this.grow = 0
    visionSize.now = THREE.MathUtils.damp(visionSize.now, visionSize.want, SIZE_LAMBDA, dt)
    const small = Math.max(VISION_SMALLEST_PX, visionRadius(size.width, size.height) * visionSize.now) * this.grow

    if (still) {
      vision.all = toward(vision.all, flooded ? 1 : 0, dt / VISION_FADE_SECONDS)
      vision.r = small
    } else {
      this.flood = toward(this.flood, flooded ? 1 : 0, dt / VISION_FLOOD_SECONDS)
      vision.all = 0
      const far = Math.hypot(Math.max(vision.x, size.width - vision.x), Math.max(vision.y, size.height - vision.y)) + 40
      vision.r = small + (far - small) * ease(this.flood)
    }

    this.dress(dt, coarse)
  }

  /** It has just become welcome: show it straight away, not on the next move
   *  of the mouse. */
  private arrive(scene: THREE.Scene, camera: THREE.Camera, size: { width: number; height: number }, coarse: boolean) {
    // The Enter button went away under a still pointer, and nothing has said so.
    if (!coarse && pointerState.seen) recheckPointerOverChrome(pointerState.x, pointerState.y)
    if (coarse ? visionHandle.current !== null : cursorScreen.started) return
    // No pointer to be at. A finger's circle starts upper left; a mouse's
    // starts on Erik, or failing him a little right of middle.
    if (coarse) {
      this.to.x = size.width * VISION_START_TOUCH.x
      this.to.y = size.height * VISION_START_TOUCH.y
    } else if (!this.findErik(scene, camera, size, this.to)) {
      this.to.x = size.width * VISION_START.x
      this.to.y = size.height * VISION_START.y
    }
    vision.x = this.to.x
    vision.y = this.to.y
    if (coarse) visionHandle.current = { x: vision.x, y: vision.y }
    else this.placed = true
  }

  /** Erik's chest on the screen, if he is well inside it. */
  private findErik(scene: THREE.Scene, camera: THREE.Camera, size: { width: number; height: number }, out: { x: number; y: number }) {
    this.erik ??= scene.getObjectByName("avatar-root") ?? null
    if (!this.erik) return false
    this.erik.getWorldPosition(spot)
    spot.y += ERIK_HEIGHT
    spot.project(camera)
    if (spot.z > 1 || Math.abs(spot.x) > 0.8 || Math.abs(spot.y) > 0.8) return false
    out.x = (spot.x * 0.5 + 0.5) * size.width
    out.y = (0.5 - spot.y * 0.5) * size.height
    return true
  }

  /** Nobody has touched anything for a while, so go and look round: Erik
   *  first if he is in sight, then anywhere, a stop at a time, until somebody
   *  moves. */
  private wander(
    scene: THREE.Scene,
    camera: THREE.Camera,
    size: { width: number; height: number },
    dt: number,
    allowed: boolean,
    coarse: boolean,
    still: boolean,
  ) {
    // A pinch or a key counts as somebody being there, whatever the pointer.
    // Where the pointer IS, not when it last reported: Chrome sends moves of
    // its own when the page changes under a still mouse, and the arrival
    // changes it for seconds on end.
    const moved =
      visionTouch.at !== this.lastTouch || (!coarse && (pointerState.x !== this.lastX || pointerState.y !== this.lastY))
    this.lastX = pointerState.x
    this.lastY = pointerState.y
    this.lastTouch = visionTouch.at
    if (!allowed || moved || still) {
      this.idle = 0
      if (this.wandering) this.stopWandering(coarse)
      return
    }
    this.idle += dt
    if (!this.wandering) {
      if (this.idle < VISION_IDLE_SECONDS) return
      this.wandering = true
      this.hops = 0
      this.nextHop(scene, camera, size)
    }

    if (this.pause > 0) {
      this.pause -= dt
      if (this.pause <= 0) this.nextHop(scene, camera, size)
      return
    }
    this.hopped += dt
    const t = ease(Math.min(1, this.hopped / this.hopLength))
    vision.x = this.from.x + (this.to.x - this.from.x) * t
    vision.y = this.from.y + (this.to.y - this.from.y) * t - Math.sin(Math.PI * t) * size.height * VISION_WANDER.arc
    // A finger's handle goes with it, so it is there to be picked up.
    if (coarse && visionHandle.current) {
      visionHandle.current.x = vision.x
      visionHandle.current.y = vision.y
    }
    if (this.hopped >= this.hopLength) this.pause = between(VISION_WANDER.pause)
  }

  private nextHop(scene: THREE.Scene, camera: THREE.Camera, size: { width: number; height: number }) {
    this.from.x = vision.x
    this.from.y = vision.y
    if (this.hops > 0 || !this.findErik(scene, camera, size, this.to)) this.pickSpot(size)
    this.hops += 1
    this.hopped = 0
    this.pause = 0
    const across = Math.hypot(this.to.x - this.from.x, this.to.y - this.from.y) / Math.max(size.width, size.height)
    const [shortest, longest] = VISION_WANDER.hop
    this.hopLength = shortest + (longest - shortest) * Math.min(1, across / 0.6)
  }

  /** Somewhere it is not already, clear of the name and of the buttons. */
  private pickSpot(size: { width: number; height: number }) {
    const { left, right, top, bottom } = VISION_WANDER_AREA
    const name = this.rect
    const apart = Math.min(size.width, size.height) * 0.25
    for (let tries = 0; tries < 8; tries++) {
      this.to.x = size.width * (left + Math.random() * (right - left))
      this.to.y = size.height * (top + Math.random() * (bottom - top))
      const pad = vision.r * 0.5
      const onName =
        name !== null &&
        this.to.x > name.left - pad && this.to.x < name.right + pad && this.to.y > name.top - pad && this.to.y < name.bottom + pad
      const onButtons = this.to.x > size.width - BUTTONS.width && this.to.y < BUTTONS.height
      const tooNear = Math.hypot(this.to.x - vision.x, this.to.y - vision.y) < apart
      if (!onName && !onButtons && !tooNear) return
    }
  }

  private stopWandering(coarse: boolean) {
    this.wandering = false
    this.pause = 0
    // The mouse takes it back from wherever it got to; a finger finds it there.
    if (coarse) visionHandle.current = { x: vision.x, y: vision.y }
    else this.caught = 0
  }

  /** The two things on the page that go by it. */
  private dress(dt: number, coarse: boolean) {
    const handle = visionHandleNode.current
    if (handle && coarse) {
      handle.style.transform = `translate3d(${vision.x}px, ${vision.y}px, 0) translate(-50%, -50%)`
      handle.style.visibility = this.grow > 0.1 ? "visible" : "hidden"
    }

    const name = visionNameNode.current
    if (!name) return
    this.rectAge += dt
    if (!this.rect || this.rectAge > NAME_REFRESH_SECONDS) {
      this.rect = name.getBoundingClientRect()
      this.rectAge = 0
    }
    const { left, top, right, bottom } = this.rect
    const nearX = Math.max(left, Math.min(vision.x, right))
    const nearY = Math.max(top, Math.min(vision.y, bottom))
    const touches = Math.hypot(nearX - vision.x, nearY - vision.y) < vision.r
    const r = vision.all > 0.5 ? 9999 : touches ? vision.r : 0
    const style = r === 0 ? "0" : `${r.toFixed(1)} ${(vision.x - left).toFixed(1)} ${(vision.y - top).toFixed(1)}`
    if (style === this.nameStyle) return
    this.nameStyle = style
    name.style.setProperty("--lens-r", `${r.toFixed(1)}px`)
    name.style.setProperty("--lens-x", `${(vision.x - left).toFixed(1)}px`)
    name.style.setProperty("--lens-y", `${(vision.y - top).toFixed(1)}px`)
  }

  stop() {
    vision.r = 0
    vision.all = 0
  }
}

export function VisionDriver({ coarse }: { coarse: boolean }) {
  const [driver] = useState(() => new Driver())
  useFrame((state, delta) => driver.step(state, delta, coarse))
  useEffect(() => () => driver.stop(), [driver])
  return null
}
