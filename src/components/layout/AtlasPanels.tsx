"use client"

import { useAtomValue } from "jotai"

import { ACHIEVEMENTS } from "@/config/achievements"
import { ABOUT_PARAGRAPHS } from "@/config/portals"
import { QUALITY_CHOICES, QUALITY_LABELS } from "@/config/quality"
import { MenuIcon } from "@/components/layout/MenuIcons"
import { achievementProgress } from "@/helpers/achievements"
import { setQualityChoice, useQuality } from "@/helpers/quality"
import { useCoarsePointer } from "@/helpers/useCoarsePointer"
import { setVisionOn, useVisionOn } from "@/helpers/vision"

/** The Atlas's furniture: the row of switches along its foot, and the three
 *  things that can take over its side column. Everything the old tabbed menu
 *  held, without the tabs. See MinimapStage for the Atlas itself. */

export type AtlasPanel = "about" | "guide" | "found"

/** What there is to do here, and how. A phone has no rings and nothing to look
 *  round with, so it is not told about them. */
const GUIDE: { what: string; mouse: string; touch?: string }[] = [
  { what: "Look around", mouse: "Move the mouse" },
  { what: "Travel", mouse: "Click a ring, or a place on this map", touch: "Swipe up or down, or tap a place on this map" },
  { what: "Step inside", mouse: "Double-click a portal", touch: "Press and hold a portal" },
  { what: "Change the time", mouse: "Click the cube, top right", touch: "Tap the cube, top right" },
  { what: "See what a machine sees", mouse: "Click the empty sky, or press V", touch: "Drag the white ring, or tap it" },
  { what: "Size the lens", mouse: "Pinch on the trackpad, or press [ and ]", touch: "Pinch with two fingers" },
  { what: "Ask a question", mouse: "Click the glowing beacon on the pier", touch: "Tap the glowing beacon on the pier" },
  { what: "Find secrets", mouse: "Click things. Some of them answer.", touch: "Tap things. Some of them answer." },
]

export const PANEL_TITLES: Record<AtlasPanel, string> = {
  about: "About me",
  guide: "How to",
  found: "Found",
}

export function AboutPanel() {
  return (
    <div className="atlas-prose">
      {ABOUT_PARAGRAPHS.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
    </div>
  )
}

export function GuidePanel() {
  const touch = useCoarsePointer()
  return (
    <dl className="atlas-guide">
      {GUIDE.map(({ what, mouse, touch: tap }) => {
        const how = touch ? tap : mouse
        if (!how) return null
        return (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{how}</dd>
          </div>
        )
      })}
    </dl>
  )
}

export function FoundPanel() {
  const progress = useAtomValue(achievementProgress)
  return (
    <ul className="atlas-found">
      {ACHIEVEMENTS.map((a) => {
        const at = progress.get(a.id) ?? 0
        const done = at >= a.target
        return (
          <li key={a.id} data-found={done ? "true" : "false"}>
            <div className="atlas-found-head">
              {/* Locked ones keep their name back: the nudge is the point, and
                  a list of answers is not a thing to find. */}
              <strong>{done ? a.title : "???"}</strong>
              <span className="atlas-found-count">
                {done && <MenuIcon id="check" size={13} />}
                {at}/{a.target}
              </span>
            </div>
            <p>{done ? a.detail : a.how}</p>
            {a.target > 1 && (
              <div className="atlas-found-bar">
                <div style={{ width: `${Math.round((at / a.target) * 100)}%` }} />
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** The picture's quality, as a row of radio buttons underneath, so the arrow
 *  keys work and a screen reader says which of how many. Takes effect as it is
 *  picked: see helpers/quality.ts. */
export function QualitySwitch() {
  const { choice, auto } = useQuality()
  return (
    <div className="atlas-setting">
      <span className="atlas-setting-name" id="atlas-quality">Quality</span>
      <div className="atlas-choices" role="radiogroup" aria-labelledby="atlas-quality">
        {QUALITY_CHOICES.map((option) => (
          <label key={option} className="atlas-choice">
            <input
              type="radio"
              name="atlas-quality"
              value={option}
              checked={choice === option}
              onChange={() => setQualityChoice(option)}
            />
            <span>
              {QUALITY_LABELS[option]}
              {option === "auto" && choice === "auto" && ` · ${QUALITY_LABELS[auto]}`}
            </span>
          </label>
        ))}
      </div>
    </div>
  )
}

/** The circle that follows the cursor, on or off. Pinching it away does the
 *  same thing; this is where it can be found again. */
export function LensSwitch() {
  const on = useVisionOn()
  return (
    <div className="atlas-setting">
      <span className="atlas-setting-name" id="atlas-lens">Lens</span>
      <button
        type="button"
        className="atlas-toggle"
        role="switch"
        aria-checked={on}
        aria-labelledby="atlas-lens"
        onClick={() => setVisionOn(!on)}
      >
        {on ? "On" : "Off"}
      </button>
    </div>
  )
}
