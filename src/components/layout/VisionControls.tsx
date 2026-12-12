"use client"

import { useEffect, useRef } from "react"

import {
  loadVisionPrefs,
  pinchVision,
  setVisionFlooded,
  settleVision,
  stepVision,
  toggleVision,
  useVisionAllowed,
  useVisionFlooded,
  visionAllowed,
  visionFlooded,
  visionHandle,
  touchVisionHandle,
  visionHandleNode,
} from "@/helpers/vision"

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

/** The button that gives the machine view the whole screen, and its keys: V
 *  there and back, Escape back. */
export function VisionButton() {
  const allowed = useVisionAllowed()
  const flooded = useVisionFlooded()

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === "Escape") {
        if (!visionFlooded()) return
        event.preventDefault()
        setVisionFlooded(false)
      } else if (event.key.toLowerCase() === "v" && !event.repeat && !isTyping(event.target)) {
        toggleVision()
      } else if ((event.key === "[" || event.key === "]") && visionAllowed() && !isTyping(event.target)) {
        // Smaller and bigger, the way a brush is sized.
        event.preventDefault()
        stepVision(event.key === "[" ? -1 : 1)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  if (!allowed) return null
  return (
    <button
      type="button"
      className="vision-button"
      aria-pressed={flooded}
      aria-keyshortcuts="V"
      title="Machine view (V)"
      onClick={toggleVision}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
        <path d="M18.944 12.33a1 1 0 0 0 0-.66 7.5 7.5 0 0 0-13.888 0 1 1 0 0 0 0 .66 7.5 7.5 0 0 0 13.888 0" />
        <circle cx="12" cy="12" r="1" />
      </svg>
      <span>Machine view</span>
    </button>
  )
}

/** A trackpad's pinch in Chrome, Edge and Firefox is a wheel with ctrl held,
 *  in steps of a few pixels; a mouse wheel with ctrl held is the same event in
 *  steps of a hundred, so each one is capped. */
const PINCH_PER_PIXEL = 0.01
const PINCH_MOST_PIXELS = 25
/** A wheel has no end, so a pinch made of them is over after this long. */
const PINCH_SETTLE_MS = 180

/** Safari's gesture events, which TypeScript's DOM types leave out. */
type GestureEvent = Event & { scale: number; clientX: number; clientY: number }

/** Two fingers, or two on a trackpad, size the circle. Listening only while the
 *  Lens has a place: everywhere else a pinch is the browser's own zoom, which
 *  is not this page's to take. */
export function VisionPinch() {
  const allowed = useVisionAllowed()

  useEffect(() => loadVisionPrefs(), [])

  useEffect(() => {
    if (!allowed) return
    let settle = 0
    const later = () => {
      window.clearTimeout(settle)
      settle = window.setTimeout(settleVision, PINCH_SETTLE_MS)
    }

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return
      event.preventDefault()
      const pixels = Math.max(-PINCH_MOST_PIXELS, Math.min(PINCH_MOST_PIXELS, event.deltaY))
      pinchVision(Math.exp(-pixels * PINCH_PER_PIXEL))
      later()
    }

    let gesture = 1
    const onGestureStart = (event: Event) => {
      event.preventDefault()
      gesture = 1
    }
    const onGestureChange = (event: Event) => {
      event.preventDefault()
      const { scale } = event as GestureEvent
      if (!(scale > 0)) return
      pinchVision(scale / gesture)
      gesture = scale
    }
    const onGestureEnd = (event: Event) => {
      event.preventDefault()
      settleVision()
    }

    let apart = 0
    const spread = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return
      apart = spread(event.touches)
      // Two fingers before the handle has been anywhere: the circle starts
      // between them.
      visionHandle.current ??= {
        x: (event.touches[0].clientX + event.touches[1].clientX) / 2,
        y: (event.touches[0].clientY + event.touches[1].clientY) / 2,
      }
    }
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || apart <= 0) return
      event.preventDefault()
      const now = spread(event.touches)
      if (now > 0) pinchVision(now / apart)
      apart = now
    }
    const onTouchEnd = (event: TouchEvent) => {
      if (apart > 0 && event.touches.length < 2) {
        apart = 0
        settleVision()
      }
    }

    const active = { passive: false } as const
    window.addEventListener("wheel", onWheel, active)
    window.addEventListener("gesturestart", onGestureStart, active)
    window.addEventListener("gesturechange", onGestureChange, active)
    window.addEventListener("gestureend", onGestureEnd, active)
    window.addEventListener("touchstart", onTouchStart, { passive: true })
    window.addEventListener("touchmove", onTouchMove, active)
    window.addEventListener("touchend", onTouchEnd, { passive: true })
    window.addEventListener("touchcancel", onTouchEnd, { passive: true })
    return () => {
      window.clearTimeout(settle)
      window.removeEventListener("wheel", onWheel)
      window.removeEventListener("gesturestart", onGestureStart)
      window.removeEventListener("gesturechange", onGestureChange)
      window.removeEventListener("gestureend", onGestureEnd)
      window.removeEventListener("touchstart", onTouchStart)
      window.removeEventListener("touchmove", onTouchMove)
      window.removeEventListener("touchend", onTouchEnd)
      window.removeEventListener("touchcancel", onTouchEnd)
    }
  }, [allowed])

  return null
}

/** Further than this and it was a drag. */
const TAP_SLOP_PX = 8

const holdHandle = (node: HTMLElement | null) => {
  visionHandleNode.current = node
}

/** The Lens for fingers: hold it and move it, or tap it. A handle rather than
 *  the whole circle, so that a swipe anywhere else still goes somewhere. */
export function VisionHandle() {
  const allowed = useVisionAllowed()
  const flooded = useVisionFlooded()
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  if (!allowed) return null
  return (
    <button
      type="button"
      ref={holdHandle}
      className="vision-handle"
      aria-label="Machine view"
      aria-pressed={flooded}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        press.current = { x: event.clientX, y: event.clientY, moved: false }
        // Taken hold of: a look round under way stops here.
        touchVisionHandle()
      }}
      onPointerMove={(event) => {
        const start = press.current
        if (!start) return
        if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < TAP_SLOP_PX) return
        start.moved = true
        visionHandle.current = { x: event.clientX, y: event.clientY }
      }}
      onPointerCancel={() => {
        press.current = null
      }}
      onClick={() => {
        // A drag ends in one of these too.
        const dragged = press.current?.moved
        press.current = null
        if (!dragged) toggleVision()
      }}
    />
  )
}
