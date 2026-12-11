"use client"

import Link from "next/link"
import { useAtomValue } from "jotai"

import type { PortalDefinition } from "@/config/portals"
import { PLACES } from "@/config/places"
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
