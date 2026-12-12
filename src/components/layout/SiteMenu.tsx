"use client"

/** The menu button. It opens the Atlas (see MinimapStage), which is where the
 *  menu went: the destinations, About, How to and the switches, beside a map
 *  of the island.
 *
 *  It used to open a tabbed modal of its own, with a turning 3D object beside
 *  each tab, while the corner map opened a second overlay. Two halves of one
 *  thing, reached from two corners. */
export function SiteMenu({ open, onOpen }: { open: boolean; onOpen: () => void }) {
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
    </button>
  )
}
