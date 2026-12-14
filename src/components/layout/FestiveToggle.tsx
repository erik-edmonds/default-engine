"use client"

import { useAtom } from "jotai"
import { festiveOn } from "@/helpers/StateProvider"

/** Where each bulb hangs on the garland, and its colour. Four warm colours,
 *  the site's own orange among them, cycling round the tree. */
const BULBS: { x: number; y: number; color: string }[] = [
  { x: 12.2, y: 12.1, color: "#e0443a" },
  { x: 19.6, y: 11.2, color: "#f2c14e" },
  { x: 10.6, y: 17.7, color: "#7fb6ff" },
  { x: 16.4, y: 18.5, color: "#d25a1a" },
  { x: 21.8, y: 16.5, color: "#e0443a" },
  { x: 9.2, y: 23.2, color: "#f2c14e" },
  { x: 17.6, y: 23.7, color: "#7fb6ff" },
  { x: 23.4, y: 22.0, color: "#d25a1a" },
]

/** The switch for Christmas mode: a small tree whose lights are on when the
 *  mode is. No box behind it; the tree stands as tall as the controls
 *  beside it. */
export function FestiveToggle() {
  const [on, setOn] = useAtom(festiveOn)
  return (
    <button
      type="button"
      className="festive-toggle"
      data-on={on}
      aria-pressed={on}
      aria-label="Christmas decorations"
      onClick={() => setOn(!on)}
    >
      <svg viewBox="4 0.6 24 28" width="48" height="56" aria-hidden="true">
        <rect className="festive-trunk" x="14.5" y="24" width="3" height="4" rx="0.6" />
        <polygon className="festive-tier festive-tier-3" points="16,13.5 5.5,24.5 26.5,24.5" />
        <polygon className="festive-tier festive-tier-2" points="16,8.5 7.5,18.6 24.5,18.6" />
        <polygon className="festive-tier festive-tier-1" points="16,3.6 9.6,12.8 22.4,12.8" />
        <path
          className="festive-garland"
          d="M10.6 11.9 Q16 13.6 21.4 10.6 M8.6 17.4 Q16 19.6 23.2 15.8 M6.8 23.0 Q16 25.0 25.2 21.2"
        />
        {BULBS.map((b, i) => (
          <circle
            key={i}
            className="festive-bulb"
            cx={b.x}
            cy={b.y}
            r="1.25"
            style={{ "--bulb": b.color, "--delay": `${(i * 0.37) % 2.2}s` } as React.CSSProperties}
          />
        ))}
        <polygon
          className="festive-star"
          points="16,1.2 16.8,3 18.7,3.1 17.2,4.3 17.7,6.1 16,5.1 14.3,6.1 14.8,4.3 13.3,3.1 15.2,3"
        />
      </svg>
    </button>
  )
}
