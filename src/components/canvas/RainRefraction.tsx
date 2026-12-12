"use client"

import { useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { useAtomValue } from "jotai"

import { openPortalId, raining } from "@/helpers/StateProvider"
import { xrActive, xrArmed, xrPriority } from "@/helpers/xr"

/** How often the droplets' refraction source is refreshed. A few times a
 *  second reads as live for a mostly-static island, and the copy is the one
 *  genuinely expensive thing here. */
const REFRESH_MS = 120

/** Runs after EffectComposer, which r3f drives at priority 1. */
const AFTER_COMPOSER = 2

// Feeds raindrop.js's droplets a current glimpse of the real scene.
//
// This used to live in RainScene.jsx, outside the Canvas, on a setInterval --
// and that is why the main <Canvas> carried `preserveDrawingBuffer: true`. A
// WebGL drawing buffer is only guaranteed readable until the frame is
// composited, so copying it from a timer that fires at some arbitrary later
// moment forced the browser to keep a copy of the whole buffer after every
// single frame, of every session, for an effect that runs during a ~6 second
// rain burst.
//
// Doing the copy from inside the frame loop removes that requirement entirely:
// at priority 2 this runs in the same task as the composer's render at
// priority 1, while the buffer is still valid. Same visual result, and the
// flag is gone.
export function RainRefraction() {
  const isRaining = useAtomValue(raining)
  const armed = useAtomValue(xrArmed)
  // Never feed a portal's room into the droplets: the island's weather stays
  // outside (RainScene.jsx hides the glass in there too).
  const portalOpen = useAtomValue(openPortalId) !== null
  const lastCopy = useRef(0)

  useFrame(({ gl }) => {
    if (!isRaining || portalOpen) return
    // The copy below reads the drawing buffer straight after the composer's
    // render -- and in a session the composer does not run, three renders
    // into the headset's own framebuffer, and the rain overlay is a DOM
    // canvas that is not on screen anyway. The priority also has to come off
    // fiber's count or nothing renders at all; see xrPriority.
    if (xrActive.current) return
    const now = performance.now()
    if (now - lastCopy.current < REFRESH_MS) return

    // Stashed on window by the patched raindrop.js; absent until its bundle
    // has loaded, which is a normal state rather than an error.
    const fgCtx = (window as unknown as { __rainFgCtx?: CanvasRenderingContext2D }).__rainFgCtx
    const renderer = (window as unknown as { __rainRenderer?: { updateTextures: () => void } }).__rainRenderer
    if (!fgCtx || !renderer) return

    lastCopy.current = now
    fgCtx.drawImage(gl.domElement, 0, 0, fgCtx.canvas.width, fgCtx.canvas.height)
    renderer.updateTextures()
  }, xrPriority(armed, AFTER_COMPOSER))

  return null
}
