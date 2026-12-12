"use client"

import { useSyncExternalStore } from "react"
import type * as THREE from "three"

import { VISION_SIZE } from "@/config/vision"

/** The Lens, live.
 *
 *  Where it is changes every frame and is read by frame callbacks, so it is a
 *  module value; whether it has the whole screen changes on a click and is read
 *  by buttons, so that half is a store. The same split lensPanel.ts makes. */
export const vision = {
  /** Centre, in client pixels. */
  x: 0,
  y: 0,
  /** Radius in CSS pixels. Zero is off, and off costs nothing. */
  r: 0,
  /** 0..1 over the whole picture whatever the circle is doing: the flood for
   *  reduced motion, which fades and does not grow. */
  all: 0,
}

/** Is there any of it on screen? */
export const visionShows = () => vision.r > 0.5 || vision.all > 0.001

/** Drawn into the machine view and nowhere else. */
export const visionOnly = new Set<THREE.Object3D>()
/** Drawn into it as well as in the world: the way out has to stay findable. */
export const visionAlso = new Set<THREE.Object3D>()

/** The two names stacked bottom-left, which the circle cuts between. */
export const visionNameNode: { current: HTMLElement | null } = { current: null }
/** What a finger drags. */
export const visionHandleNode: { current: HTMLElement | null } = { current: null }
/** Where the finger has put it, or null before it has put it anywhere. */
export const visionHandle: { current: { x: number; y: number } | null } = { current: null }
/** When a finger last took hold of the handle, or the circle was last pinched
 *  or stepped. The wander gives way to any of them. */
export const visionTouch = { at: -1 }
export function touchVisionHandle() {
  visionTouch.at = performance.now()
}

/** Things in the world the circle goes behind: a flat face `width` by
 *  `height` round the object's origin, in its own x and y.
 *
 *  The portals. Nothing through one is the island, so the machine view has
 *  nothing to show there, and a circle drawn over one hid the one thing in the
 *  picture that is not part of the scene. */
export interface VisionCover {
  object: THREE.Object3D
  width: number
  height: number
}
export const visionCovers = new Set<VisionCover>()
export function coverVision(cover: VisionCover) {
  visionCovers.add(cover)
  return () => void visionCovers.delete(cover)
}

/** How big the circle is, as a share of its largest. `want` is where pinching
 *  has put it and `now` is where the frame driver has got to on the way. */
export const visionSize = { want: 1, now: 1 }

let flooded = false
let allowed = false
/** Whether the circle follows the cursor at all. Off leaves the machine view
 *  and V working: those are asked for, the circle is not.
 *
 *  Off until someone turns it on in the menu. */
let on = false
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const visionFlooded = () => flooded
export const visionAllowed = () => allowed

export function setVisionFlooded(value: boolean) {
  const next = value && allowed
  if (next === flooded) return
  flooded = next
  tell()
}
export const toggleVision = () => setVisionFlooded(!flooded)

/** When a flood was asked for from somewhere vision is not allowed -- the
 *  menu, which turns it off while it is open -- so that it can happen as soon
 *  as it is. Only for a moment: a request that finds no place soon after is
 *  dropped rather than springing on someone later. */
let floodWanted = 0
const FLOOD_WAIT_MS = 1500
export function requestVisionFlood() {
  if (allowed) {
    setVisionFlooded(true)
    return
  }
  floodWanted = performance.now()
}

/** Whether there is a place for it at all just now. Losing that drops the flood
 *  too, so that nothing comes back out of a portal into the dark. */
export function setVisionAllowed(value: boolean) {
  if (value === allowed) return
  allowed = value
  if (!value) flooded = false
  else if (floodWanted && performance.now() - floodWanted < FLOOD_WAIT_MS) flooded = true
  if (value) floodWanted = 0
  tell()
}

const never = () => false
export const useVisionFlooded = () => useSyncExternalStore(subscribe, visionFlooded, never)
export const useVisionAllowed = () => useSyncExternalStore(subscribe, visionAllowed, never)

// ---- size, and off

export const visionOn = () => on
export const useVisionOn = () => useSyncExternalStore(subscribe, visionOn, never)

const SIZE_KEY = "vision-size"
/** A new key, not "vision-on": that one was written as "1" every time the size
 *  was saved, so nearly every returning visitor has it, and reading it would
 *  turn the circle back on for people who never asked for it. Written only by
 *  the switch. */
const ON_KEY = "lens-on"

function save() {
  try {
    localStorage.setItem(SIZE_KEY, visionSize.want.toFixed(3))
  } catch {
    // Private windows and full disks: it just will not be remembered.
  }
}

function saveOn() {
  try {
    localStorage.setItem(ON_KEY, on ? "1" : "0")
  } catch {
    // As above.
  }
}

/** What the last visit left it at. Called once, on the client. */
export function loadVisionPrefs() {
  try {
    const size = Number(localStorage.getItem(SIZE_KEY))
    if (size >= VISION_SIZE.min && size <= 1) visionSize.want = visionSize.now = size
    if (localStorage.getItem(ON_KEY) === "1") {
      on = true
      tell()
    }
  } catch {
    // As above.
  }
}

/** How far a pinch has opened since the circle went away. */
let opened = 1

export function setVisionOn(value: boolean) {
  if (value === on) return
  on = value
  // Back at the smallest, so it returns the way it went.
  if (on && visionSize.want < VISION_SIZE.min) visionSize.want = VISION_SIZE.min
  opened = 1
  save()
  saveOn()
  tell()
}

/** A pinch, as the factor it changed by since the last one. */
export function pinchVision(factor: number) {
  touchVisionHandle()
  if (!on) {
    opened *= factor
    if (opened >= VISION_SIZE.back) {
      visionSize.want = visionSize.now = VISION_SIZE.min
      setVisionOn(true)
    }
    return
  }
  visionSize.want = Math.min(1, visionSize.want * factor)
  if (visionSize.want < VISION_SIZE.offBelow) {
    visionSize.want = VISION_SIZE.min
    setVisionOn(false)
    return
  }
  // Under the smallest it is on its way out, and shown going; it settles back
  // at the smallest if the pinch stops short.
  save()
}

/** The circle has been let go of, so whatever a pinch left under the smallest
 *  goes back up to it. */
export function settleVision() {
  if (visionSize.want < VISION_SIZE.min) {
    visionSize.want = VISION_SIZE.min
    save()
  }
}

/** One press of [ or ]. */
export function stepVision(direction: -1 | 1) {
  touchVisionHandle()
  if (!on) {
    if (direction > 0) setVisionOn(true)
    return
  }
  const next = Math.round((visionSize.want + direction * VISION_SIZE.step) * 100) / 100
  if (next < VISION_SIZE.min - 0.001) {
    setVisionOn(false)
    return
  }
  visionSize.want = Math.min(1, next)
  save()
}
