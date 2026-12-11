"use client"

/** The lens panel's state, and the node its in-canvas projector writes to.
 *
 *  AN EXTERNAL STORE RATHER THAN A JOTAI ATOM, which is the odd choice in a
 *  file like this, so: the panel is opened from MODULE SCOPE. Scene.tsx holds
 *  `startOptics` as a module-level constant on purpose -- the beacon
 *  re-registers its magnetic target whenever that identity changes, so an
 *  inline arrow would churn it every render -- and that function is where the
 *  second click lands. A module-level function cannot call a jotai setter
 *  without reaching for the default store and quietly assuming no Provider
 *  will ever wrap the tree.
 *
 *  A listener set plus `useSyncExternalStore` has neither problem, is what
 *  helpers/minimap.ts already does for the same kind of seam, and avoids the
 *  `set-state-in-effect` lint that helpers/usePortraitFrame.ts documents this
 *  project trying to bring down.
 */

import { useSyncExternalStore } from "react"

import type { LensTurn } from "@/lib/lens/ask"

export type LensStatus = "ready" | "thinking" | "offline"

export interface LensState {
  open: boolean
  /** The whole conversation, oldest first. Empty before anything is asked.
   *
   *  `LensTurn` is imported rather than redeclared: the seam in lib/lens/ask.ts
   *  already names the two roles, and a second definition here would be the
   *  one that drifts. */
  turns: LensTurn[]
  status: LensStatus
}

const NO_TURNS: LensTurn[] = []

const EMPTY: LensState = { open: false, turns: NO_TURNS, status: "ready" }

/** The same facts the panel renders, readable from a frame callback.
 *
 *  The hook below is React-rate, and the beacon's colour is frame-rate -- it
 *  is damped per frame inside models/Beacon.tsx, which has no business
 *  subscribing to a store that changes on every streamed chunk. Same split
 *  cameraBase.ts and sunTracker.ts use for the same reason.
 *
 *  Written ONLY from commit(), so there is one source of truth and this is a
 *  mirror of it rather than a second one. */
export const lensLive = { open: false, thinking: false }

/** Replaced wholesale on every change, never mutated.
 *
 *  `useSyncExternalStore` compares snapshots by identity and will loop
 *  forever if `getSnapshot` returns a fresh object each call, so the rule is
 *  the inverse of everywhere else in this codebase: build the new object
 *  once, at the moment something actually changes, and hand out the same
 *  reference until the next one. */
let state: LensState = EMPTY

const listeners = new Set<() => void>()

function commit(next: Partial<LensState>) {
  const merged = { ...state, ...next }
  // Bail on a no-op write. The stream calls `appendLensAnswer` per chunk and
  // the status setters are called from a few places that cannot easily know
  // whether they are changing anything.
  if (
    merged.open === state.open &&
    merged.turns === state.turns &&
    merged.status === state.status
  ) {
    return
  }
  state = merged
  lensLive.open = merged.open
  lensLive.thinking = merged.status === "thinking"
  for (const fn of listeners) fn()
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

function getSnapshot() {
  return state
}

/** The server has no panel. Same shape usePortraitFrame uses for its own
 *  server value, and for the same reason: a closed panel is what the first
 *  client render produces too, so there is no hydration mismatch. */
function getServerSnapshot() {
  return EMPTY
}

export function useLensPanel(): LensState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

/** Opened by the beacon's SECOND click.
 *
 *  `opticsRun.start()` returns false once the island has already been
 *  surveyed, and helpers/optics.ts has said for a while that this is the seam
 *  where the AI takes over from the scan. This is that handover, and it needs
 *  no new click plumbing: the one callback the beacon already has either
 *  fires a run or opens her. */
export function openLensPanel() {
  commit({ open: true })
}

export function closeLensPanel() {
  commit({ open: false })
}

/** The orb's click once the island has been surveyed.
 *
 *  A toggle rather than an open, because the panel already closes on any
 *  press outside the card -- so an orb that only ever opened spent one press
 *  closing and the click that followed it reopening, and read as a control
 *  that did nothing. */
export function toggleLensPanel() {
  commit({ open: !state.open })
}

/** Clears the thread without closing the panel. The `New Chat` header is
 *  what fires it, which is the only thing that label could honestly mean
 *  once a conversation accumulates behind it. */
export function resetLensThread() {
  commit({ turns: NO_TURNS, status: "ready" })
}

/** A question goes in, and an empty answer goes in behind it.
 *
 *  BOTH turns are appended here. The empty assistant turn is what the panel
 *  renders as the typing dots, so "she is composing" is a real position in
 *  the thread rather than a separate piece of state that has to be kept in
 *  step with one. */
export function startLensQuestion(question: string) {
  commit({
    turns: [...state.turns, { role: "visitor", text: question }, { role: "assistant", text: "" }],
    status: "thinking",
  })
}

/** Appends to the open assistant turn.
 *
 *  Rebuilt, never mutated in place, for the identity reason this file's
 *  header sets out: `useSyncExternalStore` compares by reference, and a turn
 *  edited in place would leave the array pointing at the same object and the
 *  panel showing a stale answer. */
export function appendLensAnswer(chunk: string) {
  const last = state.turns[state.turns.length - 1]
  if (!last || last.role !== "assistant") return
  const turns = state.turns.slice(0, -1)
  turns.push({ role: "assistant", text: last.text + chunk })
  commit({ turns })
}

export function finishLensAnswer() {
  commit({ status: "ready" })
}

/** The seam threw. Her line goes into the turn that was waiting for an
 *  answer, so an `Offline` pill never sits over an empty slot. */
export function failLensAnswer(line: string) {
  const last = state.turns[state.turns.length - 1]
  if (!last || last.role !== "assistant") {
    commit({ turns: [...state.turns, { role: "assistant", text: line }], status: "offline" })
    return
  }
  const turns = state.turns.slice(0, -1)
  turns.push({ role: "assistant", text: line })
  commit({ turns, status: "offline" })
}

/** SceneHint's `hintNode` in miniature, and for the reason stated there: the
 *  thing that knows WHERE the panel goes runs inside the canvas and needs the
 *  camera, while the thing being positioned is a DOM node that is a sibling of
 *  the canvas and outside that React tree entirely. */
export const lensNode: { current: HTMLDivElement | null } = { current: null }
