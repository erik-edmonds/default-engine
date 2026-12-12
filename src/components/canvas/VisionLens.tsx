"use client"

import { useEffect, useMemo, useState } from "react"
import * as THREE from "three"
import { useFrame, useThree, type RootState } from "@react-three/fiber"

import {
  VISION_DRIFT_SECONDS,
  VISION_FADE_SECONDS,
  VISION_FLOOD_SECONDS,
  VISION_IDLE_SECONDS,
  VISION_SMALLEST_PX,
  visionRadius,
} from "@/config/vision"
import { cursorScreen, isPointerOverChrome, pointerState } from "@/helpers/cursor"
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

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const toward = (from: number, to: number, step: number) =>
  from < to ? Math.min(to, from + step) : Math.max(to, from - step)

const spot = new THREE.Vector3()

/** Where the Lens is and how big, worked out once a frame. */
class Driver {
  private grow = 0
  private flood = 0
  /** Seconds it has been welcome here with nobody doing anything. */
  private idle = 0
  private lastMove = -1
  /** The look around on arrival: not yet, going, or over with. */
  private drift: "waiting" | "going" | "done" = "waiting"
  private drifted = 0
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

    this.look(scene, camera, size, dt, allowed && on, coarse, still)
    const going = this.drift === "going"

    // ---- where
    const held = visionHandle.current
    if (going) {
      const t = ease(Math.min(1, this.drifted / VISION_DRIFT_SECONDS))
      vision.x = this.from.x + (this.to.x - this.from.x) * t
      vision.y = this.from.y + (this.to.y - this.from.y) * t - Math.sin(Math.PI * t) * size.height * 0.1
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
    const here = going || (coarse ? held !== null : cursorScreen.started && pointerState.inWindow && !isPointerOverChrome())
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

  /** Nobody has touched anything, so go and look at Erik. Once. */
  private look(
    scene: THREE.Scene,
    camera: THREE.Camera,
    size: { width: number; height: number },
    dt: number,
    allowed: boolean,
    coarse: boolean,
    still: boolean,
  ) {
    if (this.drift === "done") return
    const moved = coarse ? visionHandle.current !== null : pointerState.movedAt !== this.lastMove
    this.lastMove = pointerState.movedAt
    if (!allowed || moved) {
      this.idle = 0
      // Under way is spent, whatever stopped it.
      if (this.drift === "going") {
        this.drift = "done"
        this.caught = 0
      }
      return
    }
    this.idle += dt

    if (this.drift === "going") {
      this.drifted += dt
      // A finger has nothing to take it back with, so it is left where it got to.
      if (coarse && this.drifted >= VISION_DRIFT_SECONDS) {
        this.drift = "done"
        visionHandle.current = { x: this.to.x, y: this.to.y }
      }
      return
    }
    if (this.idle < (still ? 0.5 : VISION_IDLE_SECONDS)) return

    this.erik ??= scene.getObjectByName("avatar-root") ?? null
    if (!this.erik) return
    this.erik.getWorldPosition(spot)
    spot.y += ERIK_HEIGHT
    spot.project(camera)
    if (spot.z > 1 || Math.abs(spot.x) > 0.85 || Math.abs(spot.y) > 0.85) return
    this.to.x = (spot.x * 0.5 + 0.5) * size.width
    this.to.y = (0.5 - spot.y * 0.5) * size.height
    if (still) {
      this.drift = "done"
      if (coarse) visionHandle.current = { x: this.to.x, y: this.to.y }
      return
    }
    // From wherever it is, or else in from the far side.
    const shown = this.grow > 0.1
    this.from.x = shown ? vision.x : size.width * 0.86
    this.from.y = shown ? vision.y : size.height * 0.3
    this.drift = "going"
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
