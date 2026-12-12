"use client"

import { useSyncExternalStore } from "react"

import { QUALITY, stepDown, type QualityChoice, type QualityLevel, type QualityPreset } from "@/config/quality"

/** Which quality the scene is running at, and who decided.
 *
 *  A module store rather than an atom for the reason helpers/lensPanel.ts
 *  gives: half of what writes it is not React. The renderer's onCreated, the
 *  timing trial behind the loading screen and the frame watch afterwards all
 *  run outside a component's render.
 *
 *  `auto` is what Auto currently thinks. It is kept apart from `choice` so
 *  that picking High and then going back to Auto returns to the level that was
 *  measured rather than to a fresh guess. */
interface QualityState {
  choice: QualityChoice
  auto: QualityLevel
}

const KEY = "quality"

const INITIAL: QualityState = { choice: "auto", auto: "high" }
let state: QualityState = INITIAL
const listeners = new Set<() => void>()

function commit(next: Partial<QualityState>) {
  const merged = { ...state, ...next }
  if (merged.choice === state.choice && merged.auto === state.auto) return
  state = merged
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const snapshot = () => state
const serverSnapshot = () => INITIAL

const levelOf = (s: QualityState): QualityLevel => (s.choice === "auto" ? s.auto : s.choice)

export function qualityLevel(): QualityLevel {
  return levelOf(state)
}

export function qualityIsAuto() {
  return state.choice === "auto"
}

export function setAutoQuality(auto: QualityLevel) {
  commit({ auto })
}

/** The visitor's own pick. Kept across visits; private browsing and blocked
 *  storage both throw here, and forgetting the pick is the right way to fail. */
export function setQualityChoice(choice: QualityChoice) {
  commit({ choice })
  try {
    localStorage.setItem(KEY, choice)
  } catch {}
}

export function useQuality(): { choice: QualityChoice; auto: QualityLevel; level: QualityLevel; preset: QualityPreset } {
  const s = useSyncExternalStore(subscribe, snapshot, serverSnapshot)
  const level = levelOf(s)
  return { choice: s.choice, auto: s.auto, level, preset: QUALITY[level] }
}

const subscribeToSize = (listener: () => void) => {
  window.addEventListener("resize", listener)
  return () => window.removeEventListener("resize", listener)
}
const windowArea = () => window.innerWidth * window.innerHeight
const noArea = () => 0

/** The most device pixels per CSS pixel this level draws in this window. Never
 *  under one, and in steps, so dragging a window's corner does not reallocate
 *  every buffer on the card for each pixel of the drag. */
export function useMaxDpr({ maxDpr, maxPixels }: QualityPreset) {
  const area = useSyncExternalStore(subscribeToSize, windowArea, noArea)
  if (!area) return maxDpr
  return Math.min(maxDpr, Math.max(1, Math.floor(Math.sqrt(maxPixels / area) * 20) / 20))
}

/** Restore the saved pick and make a first guess, once the renderer exists.
 *
 *  Only a guess: the trial behind the loading screen times real frames and
 *  corrects it. It matters because the trial has to start somewhere, and a
 *  phone should not have to allocate a desktop's buffers to find out. */
export function initQuality(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  // A phone starts on Medium rather than Auto, until its visitor picks
  // something else; a saved Auto counts as a pick.
  let choice: QualityChoice = window.matchMedia("(pointer: coarse)").matches ? "medium" : "auto"
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === "auto" || saved === "high" || saved === "medium" || saved === "low") choice = saved
  } catch {}
  commit({ choice, auto: guess(gl) })
}

function guess(gl: WebGLRenderingContext | WebGL2RenderingContext): QualityLevel {
  const info = gl.getExtension("WEBGL_debug_renderer_info")
  const gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "")

  // No graphics card at all.
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu)) return "low"

  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  const touch = window.matchMedia("(pointer: coarse)").matches
  const memory = nav.deviceMemory ?? 8
  const cores = nav.hardwareConcurrency ?? 8

  let level: QualityLevel
  if (touch) {
    const capable = /apple|adreno \(tm\) [7-9]\d\d|mali-g[67]1[05]|mali-g[67]2\d|immortalis|xclipse/i.test(gpu)
    level = capable ? "medium" : "low"
  } else if (/intel.*(hd|uhd|iris)/i.test(gpu)) {
    level = "medium"
  } else {
    level = "high"
  }

  if (memory <= 4 || cores <= 4) level = stepDown(level)
  if (nav.connection?.saveData) level = stepDown(level)
  return level
}
