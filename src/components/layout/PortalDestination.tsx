"use client"

import Link from "next/link"
import { useAtomValue } from "jotai"
import { useEffect } from "react"

import { MenuIcon } from "@/components/layout/MenuIcons"
import type { PortalDefinition } from "@/config/portals"
import { PLACES } from "@/config/places"
import { PROJECT_CATEGORIES } from "@/config/projects"
import { resetCategories, stepCategory, useCategoryIndex } from "@/helpers/categories"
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

/** The Projects portal's: the kind of work in front, with a way round either
 *  side. The name is the link; the arrows and the arrow keys turn the
 *  turntable inside. */
function Categories() {
  const index = useCategoryIndex()
  const category = PROJECT_CATEGORIES[index]

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return
      if (event.key === "ArrowLeft") stepCategory(-1)
      else if (event.key === "ArrowRight") stepCategory(1)
      else return
      event.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
      // The next visit starts at the first again.
      resetCategories()
    }
  }, [])

  return (
    <div className="portal-categories">
      <button type="button" className="portal-category-step" aria-label="Previous" onClick={() => stepCategory(-1)}>
        <MenuIcon id="previous" size={22} />
      </button>
      {/* Keyed, so the name comes in fresh with each turn rather than being
          rewritten in place. aria-live tells a screen reader what turned up. */}
      <Link key={category.id} href={category.href} className="portal-word portal-category-name" aria-live="polite">
        {category.label}
      </Link>
      <button type="button" className="portal-category-step" aria-label="Next" onClick={() => stepCategory(1)}>
        <MenuIcon id="next" size={22} />
      </button>
    </div>
  )
}
