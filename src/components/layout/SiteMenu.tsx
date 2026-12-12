"use client"

import { lazy, Suspense, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useAtomValue } from "jotai"

import { ACHIEVEMENTS } from "@/config/achievements"
import { ABOUT_PARAGRAPHS } from "@/config/portals"
import { QUALITY_CHOICES, QUALITY_LABELS } from "@/config/quality"
import { MenuIcon, type MenuIconId } from "@/components/layout/MenuIcons"
import type { MenuObjectId } from "@/components/layout/MenuObject"
import { achievementProgress, useAchievementCount } from "@/helpers/achievements"
import { setQualityChoice, useQuality } from "@/helpers/quality"
import { useCoarsePointer } from "@/helpers/useCoarsePointer"

// Fetched when the menu first opens, models and all.
const MenuObject = lazy(() => import("@/components/layout/MenuObject"))

/** The tabs, in order, each with what stands beside it.
 *
 *  THE PICTURE IS PART OF THE TAB, not decoration on the panel: "images on
 *  the left side of each tab". Switching tab switches the picture, which is
 *  what the reference does and what makes the modal read as a place rather
 *  than a settings dialog.
 *
 *  A model where there is an object that says what the tab is, and a portrait
 *  where the subject is a person. */
const TABS: { id: TabId; label: string; object?: MenuObjectId; shot?: string }[] = [
  { id: "settings", label: "Settings", object: "gear" },
  { id: "achievements", label: "Achievements", object: "medal" },
  { id: "help", label: "How this works", object: "question" },
  { id: "about", label: "About me", shot: "/images/menu/about.jpg" },
]
type TabId = Extract<MenuIconId, "settings" | "achievements" | "help" | "about">

/** What there is to do here, and how. A phone has no rings, no map and nothing
 *  to look round with, so it is not told about them. */
const GUIDE: { what: string; mouse: string; touch?: string }[] = [
  { what: "Look around", mouse: "Move the mouse" },
  { what: "Travel", mouse: "Click a ring, or a spot on the map", touch: "Swipe up or down" },
  { what: "Step inside", mouse: "Double-click a portal", touch: "Press and hold a portal" },
  { what: "Change the time", mouse: "Click the cube, top right", touch: "Tap the cube, top right" },
  { what: "See what a machine sees", mouse: "Click the empty sky, or press V", touch: "Drag the white ring, or tap it" },
  { what: "Ask a question", mouse: "Click the glowing beacon on the pier", touch: "Tap the glowing beacon on the pier" },
  { what: "Find secrets", mouse: "Click things. Some of them answer.", touch: "Tap things. Some of them answer." },
]

/** The menu button, and the modal behind it.
 *
 *  THE PANEL USED TO BE A DROPDOWN AND IT WAS WRONG TWICE OVER. `.site-menu`
 *  was a flex column holding both the button and the panel, so opening it
 *  grew the column and shoved the day/night cube down the screen -- the
 *  panel was in normal flow in a row that was supposed to be a row of
 *  buttons. And a dropdown is the wrong shape for three tabs of content.
 *
 *  Now the button is a plain 56px circle that matches SoundToggle's
 *  footprint exactly, and everything else is a centred modal built on
 *  MinimapStage's dialog shell -- role=dialog, aria-modal, Escape to
 *  close, focus moved in, body unmounted when shut, which is the only real
 *  dialog pattern in this repo.
 */
export function SiteMenu({
  soundToggle,
  onOpenChange,
}: {
  soundToggle: React.ReactNode
  /** Reported up so the scene can be made inert while this covers it --
   *  see setSceneInputSuppressed, whose one writer is page.tsx. */
  onOpenChange?: (open: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<TabId>("settings")
  const { found, total } = useAchievementCount()

  useEffect(() => {
    onOpenChange?.(open)
  }, [open, onOpenChange])

  return (
    <>
      <button
        type="button"
        className="site-menu-button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Menu"
        onClick={() => setOpen(true)}
      >
        <span className="site-menu-bars" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        {/* The count rides the closed button, so there is a reason to open
            it. Hidden at zero: an empty score on arrival reads as a chore
            list rather than an invitation. */}
        {found > 0 && (
          <span className="site-menu-badge" aria-hidden="true">
            {found}
          </span>
        )}
      </button>

      {/* The parked copy, shown whenever the settings panel is not.

          This used to be load-bearing: the toggle owned three Howl ambient
          beds, so it had to stay mounted or the audio was torn down -- and
          moving it between here and the panel did exactly that, because to
          React a child under a different parent is a remount, not a move.
          Opening the settings tab unloaded all three beds and the sound went
          off on its own. The beds are AmbientBeds now and this is just a
          button, so which of the two places it appears in no longer matters
          to anything. */}
      <div className="site-menu-keep" aria-hidden={!open || tab !== "settings"}>
        {!open || tab !== "settings" ? soundToggle : null}
      </div>

      {open && (
        <MenuModal
          tab={tab}
          onTab={setTab}
          onClose={() => setOpen(false)}
          soundToggle={soundToggle}
          found={found}
          total={total}
        />
      )}
    </>
  )
}

/** Its own component so that closing the menu UNMOUNTS it, which is what
 *  releases the focus and the key handler -- the same trick MinimapStage
 *  uses, and cheaper than effects that reach back to tidy up. */
function MenuModal({
  tab,
  onTab,
  onClose,
  soundToggle,
  found,
  total,
}: {
  tab: TabId
  onTab: (id: TabId) => void
  onClose: () => void
  soundToggle: React.ReactNode
  found: number
  total: number
}) {
  const panel = useRef<HTMLDivElement>(null)
  const { object, shot } = TABS.find((t) => t.id === tab)!
  // What the object was before the About tab hid it, so that it is the same
  // one behind the portrait rather than nothing.
  const [lastObject, setLastObject] = useState<MenuObjectId>(object ?? "gear")
  if (object && object !== lastObject) setLastObject(object)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  useEffect(() => {
    panel.current?.querySelector<HTMLButtonElement>("button.menu-tab")?.focus()
  }, [])

  // PORTALLED TO THE BODY, and this is a bug fix rather than tidiness.
  //
  // SiteMenu is mounted inside the top-right chrome row, which is
  // `position: absolute; z-index: 10` -- and a positioned element with a
  // z-index CREATES A STACKING CONTEXT. Every z-index inside it, including
  // this scrim's, is then resolved against its siblings within that context,
  // not against the page. So a scrim asking for 80 was really sitting at 10,
  // underneath the minimap at 20 and its overlay at 70: measured, the
  // bottom-right corner of the screen hit-tested to the minimap while the
  // modal was open, so the camera could still be flown from behind it.
  //
  // Raising the number would not have helped -- nothing inside a stacking
  // context can climb out of it. Rendering at the body escapes it entirely.
  return createPortal(
    <div className="menu-scrim" role="dialog" aria-modal="true" aria-label="Menu" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      {/* THE TABS SIT ABOVE THE PANEL, not inside it.
          They were a strip along the top edge of the reading column, which
          made them read as a toolbar belonging to the text rather than as
          tabs selecting what the whole panel shows -- and left the picture
          beside them with no tab of its own. Lifted out, spaced apart, they
          are what the reference does: a row of separate square buttons
          standing on top of the rectangle. */}
      <div className="menu-shell" ref={panel}>
        <div className="menu-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-label={t.label}
              className="menu-tab"
              data-on={tab === t.id ? "true" : "false"}
              onClick={() => onTab(t.id)}
            >
              <MenuIcon id={t.id} />
            </button>
          ))}
          <button type="button" className="menu-tab menu-close" aria-label="Close" onClick={onClose}>
            <MenuIcon id="close" />
          </button>
        </div>

        <div className="menu-panel">
          {/* Decorative: the picture says nothing the tab's own label does
              not already say, so a screen reader is better off skipping it. */}
          <figure className="menu-figure">
            <Suspense fallback={null}>
              <MenuObject id={lastObject} hidden={!object} />
            </Suspense>
            {shot && <img src={shot} alt="" aria-hidden="true" />}
          </figure>

          <div className="menu-main">
            {/* data-lenis-prevent: this panel scrolls on its own, and the
                journey's Lenis instance drives the document. Without it a
                wheel over the panel would scroll the sky behind the modal.
                (The old capture handler made this moot by swallowing the
                wheel entirely -- which is also why the panel could not be
                scrolled at all mid-journey.) */}
            <div className="menu-body" data-lenis-prevent>
              {tab === "settings" && <SettingsTab soundToggle={soundToggle} />}
              {tab === "achievements" && <AchievementsTab found={found} total={total} />}
              {tab === "help" && <HelpTab />}
              {tab === "about" && <AboutTab />}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** Audio is the same SoundToggle the corner used to hold, minus its white
 *  disc. Quality takes effect as it is picked: see helpers/quality.ts. */
function SettingsTab({ soundToggle }: { soundToggle: React.ReactNode }) {
  const { choice, auto } = useQuality()

  return (
    <>
      <h2 className="menu-title">Options</h2>
      <dl className="menu-rows">
        <dt>Audio</dt>
        <dd className="menu-audio">{soundToggle}</dd>

        <dt id="menu-quality">Quality</dt>
        <dd className="menu-wide">
          {/* Radio buttons underneath, so the arrow keys work and a screen
              reader says which of how many. */}
          <div className="menu-choices" role="radiogroup" aria-labelledby="menu-quality">
            {QUALITY_CHOICES.map((option) => (
              <label key={option} className="menu-choice">
                <input
                  type="radio"
                  name="quality"
                  value={option}
                  checked={choice === option}
                  onChange={() => setQualityChoice(option)}
                />
                <span>
                  {QUALITY_LABELS[option]}
                  {option === "auto" && ` (${QUALITY_LABELS[auto]})`}
                </span>
              </label>
            ))}
          </div>
        </dd>
      </dl>
    </>
  )
}

function AchievementsTab({ found, total }: { found: number; total: number }) {
  const progress = useAtomValue(achievementProgress)
  return (
    <>
      <h2 className="menu-title">Achievements</h2>
      <p className="menu-count">
        {found} / {total}
      </p>
      <ul className="menu-achievements">
        {ACHIEVEMENTS.map((a) => {
          const at = progress.get(a.id) ?? 0
          const done = at >= a.target
          return (
            <li key={a.id} data-found={done ? "true" : "false"}>
              <div className="menu-achievement-head">
                {/* Locked ones keep their name back -- the nudge is the
                    point, and a list of answers is not a thing to find. */}
                <strong>{done ? a.title : "???"}</strong>
                <span className="menu-achievement-count">
                  {done && <MenuIcon id="check" size={13} />}
                  {at}/{a.target}
                </span>
              </div>
              <p>{done ? a.detail : a.how}</p>
              {/* A bar only where there is something to fill. A 1/1 bar is
                  a tick wearing a progress bar's clothes. */}
              {a.target > 1 && (
                <div className="menu-bar">
                  <div style={{ width: `${Math.round((at / a.target) * 100)}%` }} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

function AboutTab() {
  return (
    <>
      <h2 className="menu-title">About me</h2>
      <div className="menu-about">
        {ABOUT_PARAGRAPHS.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
    </>
  )
}

function HelpTab() {
  const touch = useCoarsePointer()
  return (
    <>
      <h2 className="menu-title">Welcome</h2>
      <p className="menu-tip">This island is my portfolio. Wander as you like.</p>
      <dl className="menu-guide">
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
    </>
  )
}
