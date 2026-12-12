"use client"

import { useSyncExternalStore } from "react"

import { PROJECT_CATEGORIES } from "@/config/projects"

/** Which category the Projects portal has turned to, and whether its sheet of
 *  projects is up.
 *
 *  Kept as a running count of steps and never wrapped, so the direction of
 *  each step survives: from the last to the first is one more step on, not
 *  two back, and the switch turns and floods the way it was asked. The frame callback reads it as a plain value; the band
 *  of controls under the portal reads it through the hook. The same split
 *  helpers/vision.ts makes. */
let turn = 0
/** The category whose sheet is up, by id, or null. */
let sheet: string | null = null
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

export const openSheetId = () => sheet
export const useOpenSheet = () => useSyncExternalStore(subscribe, openSheetId, () => null)

/** One step round, either way. Not while the sheet is up: it covers the
 *  models, and changing what is under it would change nothing you can see. */
export function stepCategory(by: 1 | -1) {
  if (sheet) return
  turn += by
  tell()
}

export function openSheet(id: string) {
  if (sheet === id) return
  sheet = id
  tell()
}

export function closeSheet() {
  if (sheet === null) return
  sheet = null
  tell()
}

/** What the model in front does when chosen, by click or by Enter: its sheet
 *  if it has projects, otherwise its own page. */
export function chooseCategory(go: (href: string) => void) {
  const category = PROJECT_CATEGORIES[categoryIndex()]
  if (category.projects?.length) openSheet(category.id)
  else if (category.href) go(category.href)
}
