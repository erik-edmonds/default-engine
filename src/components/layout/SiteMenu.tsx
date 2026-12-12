"use client"

import { useAchievementCount } from "@/helpers/achievements"

/** The menu button. It opens the Atlas (see MinimapStage), which is where the
 *  menu went: the destinations, About, How to, the switches and what has been
 *  found, beside a map of the island.
 *
 *  It used to open a tabbed modal of its own, with a turning 3D object beside
 *  each tab, while the corner map opened a second overlay. Two halves of one
 *  thing, reached from two corners. */
export function SiteMenu({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  const { found } = useAchievementCount()

  return (
    <button
      type="button"
      className="site-menu-button"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label="Menu"
      onClick={onOpen}
    >
      <span className="site-menu-bars" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      {/* The count rides the closed button, so there is a reason to open it.
          Hidden at zero: an empty score on arrival reads as a chore list
          rather than an invitation. */}
      {found > 0 && (
        <span className="site-menu-badge" aria-hidden="true">
          {found}
        </span>
      )}
    </button>
  )
}
