"use client"

import { useLayoutEffect } from "react"
import type { Camera, WebGLRenderer } from "three"

/** What the loading screen waits for beyond the model downloads, and what it
 *  has to draw beyond the island. SceneWarmup.tsx reads both. */

let holds = 0

/** Something that belongs to the opening scene is still on its way. */
export const warmupHeld = () => holds > 0

/** Goes in the `fallback` of any Suspense inside the island that is part of
 *  the opening scene.
 *
 *  The loader's own progress counts models and textures. It does not count a
 *  font, and the contact hologram waits on one -- so the warm-up went ahead
 *  without it, and the two lamps it brought then changed the number of lights
 *  in the scene. The number of lights is part of every program, so all of them
 *  were built again. */
export function StillLoading() {
  useLayoutEffect(() => {
    holds++
    return () => {
      holds--
    }
  }, [])
  return null
}

/** A room behind a portal. It is a scene of its own, so nothing that walks the
 *  island ever reaches it. */
export interface WarmRoom {
  /** Start its programs building, and say when they are done. */
  compile: (gl: WebGLRenderer, camera: Camera) => Promise<unknown>
  /** Draw it once, with everything in it on, so its textures are on the card. */
  prime: (gl: WebGLRenderer, camera: Camera) => void
}

export const warmRooms = new Set<WarmRoom>()
