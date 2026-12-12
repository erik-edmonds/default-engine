"use client"

import { useEffect, useState } from "react"

/** Two chevrons pointing up, centred over the name, telling a phone to scroll.
 *
 *  A phone moves through the island by scrolling the page (see the spacer at
 *  the bottom of IslandExperience), and nothing else on the screen says so.
 *
 *  ONCE PER VISIT. It comes up when the island is first ready, stays for
 *  HOLD_MS, and goes -- sooner if the page scrolls or the beacon is tapped,
 *  either of which means the reader has found something to do. It does not
 *  come back: by the second stop they know how the page moves.
 *
 *  Placed by its parent: inside the name's own box above the name where
 *  there is room, or at the foot of the screen on a landscape phone, where
 *  the name moves up beside the home button. */

/** How long it stays when nothing else sends it away. */
const HOLD_MS = 3000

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

  useEffect(() => {
    if (!ready || done || dismissed) return
    const finish = () => setDone(true)
    const timer = window.setTimeout(finish, HOLD_MS)
    window.addEventListener("scroll", finish, { passive: true, once: true })
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("scroll", finish)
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
