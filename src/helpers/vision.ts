"use client"

import { useSyncExternalStore } from "react"
import type * as THREE from "three"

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

let flooded = false
let allowed = false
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

/** Whether there is a place for it at all just now. Losing that drops the flood
 *  too, so that nothing comes back out of a portal into the dark. */
export function setVisionAllowed(value: boolean) {
  if (value === allowed) return
  allowed = value
  if (!value) flooded = false
  tell()
}

const never = () => false
export const useVisionFlooded = () => useSyncExternalStore(subscribe, visionFlooded, never)
export const useVisionAllowed = () => useSyncExternalStore(subscribe, visionAllowed, never)
