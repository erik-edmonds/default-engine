"use client"

import { useEffect, useRef } from "react"

import {
  setVisionFlooded,
  toggleVision,
  useVisionAllowed,
  useVisionFlooded,
  visionFlooded,
  visionHandle,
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
