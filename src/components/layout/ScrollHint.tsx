"use client"

import { useEffect, useRef, useState } from "react"

/** Two chevrons pointing up, centred over the name, telling a phone to scroll.
 *
 *  A phone moves through the island by scrolling the page (see the spacer at
 *  the bottom of IslandExperience), and nothing else on the screen says so.
 *
 *  ONCE PER VISIT. It comes up when the island is first ready and stays
 *  until the page scrolls -- however long that takes -- but never for less
 *  than MIN_MS, so a scroll that was already under way as it appeared cannot
 *  blink it away unseen. A beacon tap sends it away at once: the parked beacon
 *  settles on the same spot above the name. It does not come back: by the
 *  second stop they know how the page moves.
 *
 *  Placed by its parent: inside the name's own box above the name where
 *  there is room, or at the foot of the screen on a landscape phone, where
 *  the name moves up beside the home button. */

/** The least time it stays on screen once shown. */
const MIN_MS = 1000

export function ScrollHint({
  ready,
  dismissed,
  place,
}: {
  /** The island is up and nothing is in front of it. */
  ready: boolean
  /** Something has already sent it away for good: the beacon was tapped. */
  dismissed: boolean
  place: "above-name" | "foot"
}) {
  const [done, setDone] = useState(false)
  /** When it first came up, and whether the page has scrolled since. Refs,
   *  because `ready` can drop and return (a trip through the menu) and the
   *  minimum counts from the first showing, not the latest. */
  const shownAt = useRef<number | null>(null)
  const scrolled = useRef(false)

  useEffect(() => {
    if (!ready || done || dismissed) return
    shownAt.current ??= performance.now()
    const since = shownAt.current
    let timer = 0
    const finish = () => setDone(true)
    const finishWhenAllowed = () => {
      const left = MIN_MS - (performance.now() - since)
      if (left <= 0) finish()
      else timer = window.setTimeout(finish, left)
    }
    if (scrolled.current) {
      finishWhenAllowed()
      return () => window.clearTimeout(timer)
    }
    const onScroll = () => {
      scrolled.current = true
      finishWhenAllowed()
    }
    window.addEventListener("scroll", onScroll, { passive: true, once: true })
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("scroll", onScroll)
    }
  }, [ready, done, dismissed])

  return (
    <div className="scroll-hint" data-place={place} data-shown={ready && !done && !dismissed} aria-hidden="true">
      <svg width="22" height="30" viewBox="0 0 22 30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path className="scroll-hint-far" d="M3 11 11 3l8 8" />
        <path className="scroll-hint-near" d="M3 23l8-8 8 8" />
      </svg>
    </div>
  )
}
