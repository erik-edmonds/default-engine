"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import gsap from "gsap"

import type { JourneyStopId } from "@/config/journey"
import { MINIMAP_STOPS, MinimapFace } from "@/components/layout/Minimap"
import {
  AboutPanel,
  FoundPanel,
  GuidePanel,
  LensSwitch,
  PANEL_TITLES,
  QualitySwitch,
  type AtlasPanel,
} from "@/components/layout/AtlasPanels"
import { mapHeading } from "@/config/minimap"
import { useAchievementCount } from "@/helpers/achievements"
import { setMinimapHeadingFocus } from "@/helpers/minimap"
import { prefersReducedMotion, tweenDuration } from "@/helpers/motion"
import type { TimeOfDay } from "@/components/canvas/environmentPresets"

/** How long a phone keeps the island's renderer after the Atlas shuts, so it
 *  fades out with the rest rather than going blank first. */
const LINGER_MS = 450

/** Everything in the Atlas a Tab can land on. */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

/** THE ATLAS: the map and the menu, as one place.
 *
 *  They were two overlays reached from two corners -- a map that grew out of
 *  the bottom right, and a tabbed menu with a 3D object beside each tab -- and
 *  each felt like half of something. Now the menu button and the corner map
 *  both open this: the island on the left, turning to face whatever is pointed
 *  at; the destinations on the right, with About and How to under them; and
 *  the switches along the foot. About, How to and the achievements take over
 *  the right-hand column when opened, with a way back.
 *
 *  On a phone there is no corner map. The Atlas is the same thing stacked, and
 *  its island renderer is only built while it is open.
 *
 *  What follows is the corner map's own history, which still holds. */

/** ONE MAP. The corner widget and the expanded map are the same element.
 *
 *  THEY USED TO BE TWO, and the seam was visible. Opening unmounted the
 *  corner `<Minimap>` and mounted a fresh `<MinimapFace>` inside an overlay,
 *  with a FLIP tween to make the second grow out of where the first had been.
 *  The tween was correct and ran exactly as written. It was also invisible,
 *  for a reason that only a measurement finds: the new face brings a new
 *  `<Canvas>`, and a new Canvas is a new WebGL context that has to be created,
 *  have the island loaded into it, and be drawn.
 *
 *  Measured on this machine, from the click:
 *
 *      t = +128 ms   the fourth renderer is created
 *      t = +146 ms   it draws for the first time
 *      t = +139 ms   the grow is already at scale 0.90
 *
 *  So for the first ~146 ms the thing being grown was an EMPTY BOX, and by the
 *  time anything appeared in it the animation was 90% finished. What a person
 *  sees is a dark scrim and then a full-size map, which is exactly what was
 *  reported: "the large one just appears".
 *
 *  Growing one element removes the cause rather than hiding it. There is a
 *  single Canvas, created once with the page, never unmounted, already drawn
 *  long before anyone clicks. It also takes the page from four live WebGL
 *  contexts back to three, which is the thing the old comment here was worried
 *  about in the first place.
 *
 *  TRANSFORM, NEVER WIDTH AND HEIGHT. The element is laid out at its EXPANDED
 *  size and scaled DOWN into the corner, so the canvas's backing store is
 *  sized once, for the big view, and never resized by the animation -- a
 *  resize would reallocate the drawing buffer and redraw the island on every
 *  frame of the transition. The corner map is then a 702px render displayed in
 *  222px, i.e. supersampled roughly 3x, which is sharper than the 222px canvas
 *  it replaces.
 */
export function MinimapStage({
  open,
  visible,
  corner,
  labels,
  currentStop,
  onOpen,
  onClose,
  onPick,
  phase = "day",
  soundToggle,
}: {
  open: boolean
  /** The corner map hides during the sky sequence and inside a portal. */
  visible: boolean
  /** Whether there is a corner map to grow out of. False on a phone. */
  corner: boolean
  labels: Record<string, string>
  currentStop: string
  onOpen: () => void
  onClose: () => void
  onPick: (id: JourneyStopId) => void
  phase?: TimeOfDay
  soundToggle: React.ReactNode
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const scrimRef = useRef<HTMLDivElement>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<HTMLDivElement>(null)
  const sideRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState<JourneyStopId | null>(null)
  const [panel, setPanel] = useState<AtlasPanel | null>(null)
  const { found, total } = useAchievementCount()

  // Shut is shut: it opens again on the destinations, not on whatever was
  // being read last time.
  if (!open && panel) setPanel(null)

  // On a phone the island is built while open, and kept a moment after.
  const [wasOpen, setWasOpen] = useState(open)
  const [lingering, setLingering] = useState(false)
  if (wasOpen !== open) {
    setWasOpen(open)
    setLingering(!open)
  }
  useEffect(() => {
    if (!lingering) return
    const timer = setTimeout(() => setLingering(false), LINGER_MS)
    return () => clearTimeout(timer)
  }, [lingering])
  const live = corner || open || lingering

  /** Pointing at a destination turns the island to show it from THAT
   *  viewpoint -- a preview of where you are about to go, through the same
   *  damping the visitor's own bearing uses. */
  const hover = useCallback((id: JourneyStopId | null) => {
    setHovered(id)
    const stop = id ? MINIMAP_STOPS.find((s) => s.id === id) : null
    setMinimapHeadingFocus(stop ? mapHeading(stop.x, stop.z) : null)
  }, [])

  useEffect(() => () => setMinimapHeadingFocus(null), [])

  /** Where the corner is, relative to where the map is laid out.
   *
   *  Measured from `.minimap-slot`, an empty element carrying the corner's own
   *  CSS, so the two states have ONE definition of the corner geometry and a
   *  change to the inset or the size cannot leave the animation landing
   *  somewhere else. The map's own rect has to be read with its transform
   *  cleared, because getBoundingClientRect reports the transformed box. */
  const collapsed = useCallback(() => {
    const map = mapRef.current
    const slot = slotRef.current
    if (!map || !slot) return null
    const applied = gsap.getProperty(map, "scale")
    gsap.set(map, { clearProps: "transform" })
    const natural = map.getBoundingClientRect()
    const corner = slot.getBoundingClientRect()
    if (applied !== 1) gsap.set(map, { x: gsap.getProperty(map, "x"), y: gsap.getProperty(map, "y"), scale: applied })
    if (!natural.width || !corner.width) return null
    return {
      x: corner.left - natural.left,
      y: corner.top - natural.top,
      scale: corner.width / natural.width,
    }
  }, [])

  /** The markers are absolute pixel sizes and they live INSIDE the scaled
   *  element, so without this they would be drawn at a third of their size in
   *  the corner. The counter is the reciprocal of whatever scale the tween is
   *  passing through, published as a custom property they multiply themselves
   *  by. */
  const setCounter = useCallback((scale: number) => {
    mapRef.current?.style.setProperty("--map-counter", String(1 / (scale || 1)))
  }, [])

  // Put the map in the corner before the first paint, or it shows full-screen
  // for a frame on load.
  useLayoutEffect(() => {
    if (!corner) return
    const c = collapsed()
    if (!c) return
    gsap.set(mapRef.current, { transformOrigin: "0 0", ...c })
    setCounter(c.scale)
  }, [corner, collapsed, setCounter])

  // Keep the corner geometry right across a resize. Only while closed: a
  // resize mid-animation is not worth chasing, and while open the map is at
  // its natural size anyway.
  useEffect(() => {
    if (open || !corner) return
    const onResize = () => {
      const c = collapsed()
      if (!c) return
      gsap.set(mapRef.current, { transformOrigin: "0 0", ...c })
      setCounter(c.scale)
    }
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [open, corner, collapsed, setCounter])

  /** THE GROW, and the shrink: one tween on one element, in both directions.
   *
   *  No FLIP, no captured rectangle, no module-level handoff between an
   *  element that is unmounting and one that is mounting -- there is only ever
   *  the one element, and the two states are just two transforms. Without a
   *  corner it is a fade, and a small settle. */
  useEffect(() => {
    const map = mapRef.current
    const scrim = scrimRef.current
    if (!map || !scrim) return

    const reduced = prefersReducedMotion()
    const duration = reduced ? 0 : tweenDuration(open ? 0.62 : 0.44)
    let tween: gsap.core.Tween
    if (corner) {
      const target = open ? { x: 0, y: 0, scale: 1 } : collapsed()
      if (!target) return
      tween = gsap.to(map, {
        transformOrigin: "0 0",
        ...target,
        duration,
        ease: open ? "power2.out" : "power2.in",
        // Written every frame rather than tweened as its own property, so the
        // markers cannot lag the box they sit in by even one frame.
        onUpdate: () => setCounter(gsap.getProperty(map, "scale") as number),
        onComplete: () => setCounter(target.scale),
      })
    } else {
      tween = gsap.fromTo(
        map,
        { opacity: open ? 0 : 1, scale: open ? 0.94 : 1 },
        { opacity: open ? 1 : 0, scale: open ? 1 : 0.97, transformOrigin: "50% 50%", duration: duration * 0.7, ease: "power2.out" },
      )
    }
    gsap.to(scrim, { opacity: open ? 1 : 0, duration: duration * 0.8, ease: open ? "power2.out" : "power2.in" })
    // The map leads and the rest follows it in; on the way out the rest goes
    // first, so nothing is left hanging beside a map that has already shrunk
    // away.
    const rest = [sideRef.current, barRef.current].filter(Boolean)
    gsap.to(rest, { opacity: open ? 1 : 0, duration: duration * 0.5, delay: open ? duration * 0.45 : 0 })
    return () => { tween.kill() }
  }, [open, corner, collapsed, setCounter])

  // Escape closes one thing at a time: a panel, then the Atlas. Tab goes round
  // inside it and never out to the scene underneath.
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        if (panel) setPanel(null)
        else onClose()
        return
      }
      if (event.key !== "Tab") return
      const stage = stageRef.current
      if (!stage) return
      const stops = [...stage.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (node) => node.offsetParent !== null && !node.closest("[inert]"),
      )
      if (!stops.length) return
      const first = stops[0]
      const last = stops[stops.length - 1]
      const at = document.activeElement
      if (event.shiftKey && (at === first || !stage.contains(at))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (at === last || !stage.contains(at))) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, panel, onClose])

  // Shut, focus goes back to whatever opened it, so a keyboard visitor is not
  // dropped at the top of the page. Only if it was inside, where it would
  // otherwise be lost: a destination picked elsewhere keeps its own.
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!open) return
    const before = document.activeElement
    opener.current = before instanceof HTMLElement && !stageRef.current?.contains(before) ? before : null
    const stage = stageRef.current
    return () => {
      const at = document.activeElement
      if (at && at !== document.body && !stage?.contains(at)) return
      opener.current?.focus({ preventScroll: true })
    }
  }, [open])

  // Focus goes where the reading starts: the first destination, or the way back
  // out of a panel.
  useEffect(() => {
    if (!open) return
    const side = sideRef.current
    side?.querySelector<HTMLButtonElement>(panel ? "button.atlas-back" : "button.minimap-name")?.focus()
  }, [open, panel])

  return (
    <div
      className="minimap-stage"
      data-open={open ? "true" : "false"}
      data-corner={corner ? "true" : "false"}
      ref={stageRef}
      role={open ? "dialog" : undefined}
      aria-modal={open ? "true" : undefined}
      aria-label={open ? "Atlas" : undefined}
      aria-hidden={!open && (!visible || !corner) ? "true" : undefined}
    >
      {/* The corner's geometry, and nothing else. Never painted; it exists so
          the closed state is defined in CSS beside everything else rather
          than as numbers in a tween. */}
      <div className="minimap-slot" ref={slotRef} aria-hidden="true" />

      <div
        className="minimap-scrim"
        ref={scrimRef}
        onPointerDown={() => { if (open) onClose() }}
      />

      <div className="minimap-stage-panel">
        <div
          className="minimap-stage-map"
          ref={mapRef}
          style={corner ? { opacity: open || visible ? 1 : 0, pointerEvents: open || visible ? "auto" : "none" } : undefined}
        >
          <MinimapFace
            interactive={open}
            labels={labels}
            onPick={onPick}
            phase={phase}
            activeStop={hovered}
            currentStop={currentStop}
            onHoverStop={hover}
            live={live}
          />
          {/* The whole map is the button while it is closed. An overlay rather
              than a wrapping <button>, because when open the map's own hit
              targets have to receive the clicks instead. */}
          {corner && !open && (
            <button
              type="button"
              className="minimap-open"
              aria-label="Open the atlas"
              onClick={onOpen}
            />
          )}
        </div>

        <div className="atlas-side" ref={sideRef} inert={!open}>
          {panel ? (
            <section className="atlas-panel" aria-labelledby="atlas-panel-title">
              <div className="atlas-panel-head">
                <h2 id="atlas-panel-title">{PANEL_TITLES[panel]}</h2>
                <button type="button" className="atlas-back" onClick={() => setPanel(null)}>
                  Back
                </button>
              </div>
              {/* data-lenis-prevent: this scrolls on its own, and the
                  journey's Lenis instance drives the document. */}
              <div className="atlas-panel-body" data-lenis-prevent>
                {panel === "about" && <AboutPanel />}
                {panel === "guide" && <GuidePanel />}
                {panel === "found" && <FoundPanel />}
              </div>
            </section>
          ) : (
            <>
              <nav className="minimap-names" aria-label="Destinations">
                {MINIMAP_STOPS.map((stop, i) => (
                  <button
                    key={stop.id}
                    type="button"
                    className="minimap-name"
                    // The stop you are already at is marked rather than
                    // removed: it is the answer to "where am I", which is half
                    // of what this is for.
                    aria-current={stop.id === currentStop ? "true" : undefined}
                    data-active={stop.id === hovered ? "true" : undefined}
                    onClick={() => onPick(stop.id)}
                    onPointerEnter={() => hover(stop.id)}
                    onPointerLeave={() => hover(null)}
                    onFocus={() => hover(stop.id)}
                    onBlur={() => hover(null)}
                  >
                    <span className="minimap-name-index">{String(i + 1).padStart(2, "0")}</span>
                    <span className="minimap-name-label">{labels[stop.id] ?? stop.id}</span>
                  </button>
                ))}
              </nav>
              <div className="atlas-more">
                <button type="button" onClick={() => setPanel("about")}>About</button>
                <span aria-hidden="true">·</span>
                <button type="button" onClick={() => setPanel("guide")}>How to</button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="atlas-bar" ref={barRef} inert={!open}>
        <div className="atlas-setting">
          <span className="atlas-setting-name">Sound</span>
          {soundToggle}
        </div>
        <QualitySwitch />
        <LensSwitch />
        <button
          type="button"
          className="atlas-found-button"
          aria-pressed={panel === "found"}
          onClick={() => setPanel(panel === "found" ? null : "found")}
        >
          <span className="atlas-setting-name">Found</span>
          <span className="atlas-found-total">{found}/{total}</span>
        </button>
      </div>

      {open && (
        <button type="button" className="minimap-close" onClick={onClose}>
          Close
        </button>
      )}
    </div>
  )
}
