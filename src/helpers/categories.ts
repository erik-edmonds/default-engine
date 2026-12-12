"use client"

import { useSyncExternalStore } from "react"

import { PROJECT_CATEGORIES } from "@/config/projects"

/** Which category the Projects portal has turned to.
 *
 *  Kept as a running count of steps and never wrapped, so the turntable can
 *  follow it the short way round: from the last to the first is one more step
 *  on, not two back. The frame callback reads it as a plain value; the band
 *  of controls under the portal reads it through the hook. The same split
 *  helpers/vision.ts makes. */
let turn = 0
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

const count = PROJECT_CATEGORIES.length
const wrap = (n: number) => ((n % count) + count) % count

export const categoryTurn = () => turn
export const categoryIndex = () => wrap(turn)
export const useCategoryIndex = () => useSyncExternalStore(subscribe, categoryIndex, () => 0)

/** One step round, either way. */
export function stepCategory(by: 1 | -1) {
  turn += by
  tell()
}

/** Bring category `index` to the front, the short way. */
export function showCategory(index: number) {
  let by = wrap(index - turn)
  if (by > count / 2) by -= count
  if (by === 0) return
  turn += by
  tell()
}

/** Back to the first, for the next visit. */
export function resetCategories() {
  if (turn === 0) return
  turn = 0
  tell()
}
