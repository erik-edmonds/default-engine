"use client"

import Link from "next/link"
import { useAtomValue } from "jotai"
import { useRouter } from "next/navigation"
import { useEffect } from "react"

import { MenuIcon } from "@/components/layout/MenuIcons"
import type { PortalDefinition } from "@/config/portals"
import { PLACES } from "@/config/places"
import { PROJECT_CATEGORIES } from "@/config/projects"
import { chooseCategory, closeSheet, openSheetId, stepCategory, useCategoryIndex } from "@/helpers/categories"
import { hoveredPlace } from "@/helpers/globeMarker"

/** Where a portal goes, once you are inside it: one word at the foot of the
 *  screen.
 *
 *  DOM rather than in-scene text: these are links, and a link should be
 *  focusable, right-clickable, readable by a screen reader, and openable in a
 *  new tab. Stepping out again is the home logo, or Escape. */
export function PortalDestination({ portal }: { portal: PortalDefinition }) {
  const d = portal.destination
  if (d.kind === "none") return null

  return (
    <div className="portal-word-band">
      {d.kind === "places" ? (
        <HoveredPlace />
      ) : d.kind === "categories" ? (
        <Categories />
      ) : (
        <Link href={d.href} className="portal-word">
          {d.label}
        </Link>
      )}
    </div>
  )
}

/** The globe's: the pin you are pointing at, which is a link if it has one. */
function HoveredPlace() {
  const country = useAtomValue(hoveredPlace)
  if (!country) return null
  const link = PLACES[country]?.link
  if (!link) return <span className="portal-word">{country}</span>
  return (
    <a href={link} target="_blank" rel="noopener noreferrer" className="portal-word">
      {country}
    </a>
  )
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

/** The Projects portal's: the kind of work on show, by name; arrows at either
 *  edge of the screen, and the arrow keys, change it.
 *
 *  THE NAME IS A LABEL, NOT A LINK. The model is the way on -- a click on it
 *  opens its sheet of projects, or the game -- and Enter does the same for
 *  anyone without a mouse. */
function Categories() {
  const index = useCategoryIndex()
  const category = PROJECT_CATEGORIES[index]
  const router = useRouter()

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return
      // The sheet has the keyboard while it is up.
      if (openSheetId()) return
      if (event.key === "ArrowLeft") stepCategory(-1)
      else if (event.key === "ArrowRight") stepCategory(1)
      // Enter on a focused button or link is that control's own.
      else if (event.key === "Enter" && !(event.target instanceof Element && event.target.closest("button, a"))) {
        chooseCategory((href) => router.push(href))
      } else return
      event.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
      // The sheet goes down; the model stays. Going back to the first here
      // snapped the room's colour and model in front of you on the way out,
      // which is still in view while the camera backs through the window --
      // and the window then shows the one you were last looking at anyway.
      closeSheet()
    }
  }, [router])

  return (
    <>
      {/* Either side of the model, not either side of its name: they move the
          thing on screen, so they stand beside it. */}
      <button
        type="button"
        className="portal-category-step"
        data-side="previous"
        aria-label="Previous"
        onClick={() => stepCategory(-1)}
      >
        <MenuIcon id="previous" size={32} />
      </button>
      {/* Keyed, so the name comes in fresh with each turn rather than being
          rewritten in place. aria-live tells a screen reader what turned up. */}
      <span key={category.id} className="portal-word portal-category-name" aria-live="polite">
        {category.label}
      </span>
      <button
        type="button"
        className="portal-category-step"
        data-side="next"
        aria-label="Next"
        onClick={() => stepCategory(1)}
      >
        <MenuIcon id="next" size={32} />
      </button>
    </>
  )
}
