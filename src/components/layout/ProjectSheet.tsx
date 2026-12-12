"use client"

import Link from "next/link"
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react"
import { animated, easings, to, useSpring, useSprings, useTransition } from "@react-spring/web"

import { MenuIcon } from "@/components/layout/MenuIcons"
import { PROJECT_CATEGORIES, projectTitle, type ProjectCategory } from "@/config/projects"
import { closeSheet, useOpenSheet } from "@/helpers/categories"
import { prefersReducedMotion } from "@/helpers/motion"

/** The projects under one kind of work, on a sheet that comes up from the
 *  bottom of the screen over the portal.
 *
 *  THE MOTION. The scene behind dims, and the sheet rises with its top corners
 *  rounded. It lands covering the whole screen, the corners squaring off over
 *  the last of the rise so nothing of the scene shows round them. Once it is
 *  nearly up, the title and then the cards fade up after it, one after another.
 *
 *  It goes with the close button, with Escape, or with leaving the portal --
 *  which puts everything in helpers/categories.ts back, sheet included. */

/** How dark the scene behind goes. */
const DIM = 0.35
/** The top corners while it rises, and over how much of the last of the rise
 *  (as a share of the screen's height) they square off. */
const CORNER_PX = 28
const CORNER_FLATTEN = 8
/** When the content starts after the sheet sets off, and how far apart each
 *  piece follows the one before. */
const CONTENT_DELAY_MS = 220
const CONTENT_STAGGER_MS = 70
/** The tilt card, after react-spring's own: the spring it uses, how far it
 *  leans at most, and how much it lifts. */
const TILT_SPRING = { mass: 5, tension: 350, friction: 40 }
const TILT_DEGREES = 10
const TILT_LIFT = 1.04
/** The card's hairline edge, a shade under the card itself. */
const CARD_EDGE = "#d3cab8"

const corner = (rise: number) => `${CORNER_PX * Math.min(1, Math.max(0, rise) / CORNER_FLATTEN)}px`

export function ProjectSheet() {
  const id = useOpenSheet()
  const category = PROJECT_CATEGORIES.find((c) => c.id === id) ?? null
  const still = prefersReducedMotion()

  const transitions = useTransition(category, {
    keys: (item) => item?.id ?? "none",
    from: { rise: 100, dim: 0 },
    enter: { rise: 0, dim: 1 },
    leave: { rise: 100, dim: 0 },
    // Critically damped on the way up, so it lands without a bounce; quicker
    // and accelerating on the way down, so it gets out of the way.
    config: (_item, _index, phase) =>
      String(phase) === "leave" ? { duration: 300, easing: easings.easeInCubic } : { tension: 260, friction: 32 },
    immediate: still,
  })

  return transitions((style, item, transition) =>
    item ? (
      <>
        <animated.div
          className="project-sheet-scrim"
          aria-hidden="true"
          style={{ opacity: style.dim.to((v) => v * DIM) }}
        />
        <animated.div
          className="project-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={item.label}
          style={{
            transform: style.rise.to((v) => `translate3d(0, ${v}%, 0)`),
            borderTopLeftRadius: style.rise.to(corner),
            borderTopRightRadius: style.rise.to(corner),
          }}
          // The island listens for the wheel; what scrolls here is the sheet.
          onWheel={(event) => event.stopPropagation()}
        >
          <SheetBody category={item} leaving={String(transition.phase) === "leave"} still={still} />
        </animated.div>
      </>
    ) : null,
  )
}

function SheetBody({ category, leaving, still }: { category: ProjectCategory; leaving: boolean; still: boolean }) {
  const projects = category.projects ?? []
  const close = useRef<HTMLButtonElement>(null)
  // The title, then each card.
  const [pieces, api] = useSprings(projects.length + 1, () => ({ opacity: 0, rise: 20, scale: 0.96 }))

  useEffect(() => {
    if (leaving) {
      api.start({ opacity: 0, config: { duration: 150 }, immediate: still })
      return
    }
    api.start((i) => ({
      opacity: 1,
      rise: 0,
      scale: 1,
      delay: still ? 0 : CONTENT_DELAY_MS + i * CONTENT_STAGGER_MS,
      config: { tension: 280, friction: 30 },
      immediate: still,
    }))
  }, [api, leaving, still])

  // Escape closes the sheet before anything else hears it: the island's own
  // Escape would leave the portal underneath. Caught on the way down, and
  // marked as dealt with.
  useEffect(() => {
    if (leaving) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      closeSheet()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [leaving])

  // Focus to the way out on arrival, and back where it was on leaving.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    close.current?.focus({ preventScroll: true })
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  const piece = (i: number) => ({
    opacity: pieces[i].opacity,
    transform: to([pieces[i].rise, pieces[i].scale], (y, s) => `translate3d(0, ${y}px, 0) scale(${s})`),
  })

  return (
    <div className="project-sheet-inner">
      <animated.header className="project-sheet-head" style={piece(0)}>
        <h2 className="project-sheet-title">{category.label}</h2>
        <button ref={close} type="button" className="project-sheet-close" aria-label="Close" onClick={closeSheet}>
          <MenuIcon id="close" size={28} />
        </button>
      </animated.header>
      <ul className="project-sheet-grid">
        {projects.map((href, i) => (
          <animated.li key={href} style={piece(i + 1)}>
            <TiltCard href={href} title={projectTitle(href)} still={still} />
          </animated.li>
        ))}
      </ul>
    </div>
  )
}

/** A card that leans toward the pointer and lifts, after react-spring's own
 *  example: the same spring and the same perspective. The image and the name
 *  are both inside it, after Semantic UI's card, and lean as one.
 *
 *  Measured from the card's own middle rather than the window's, or in a grid
 *  every card would lean the same way. No lean for a finger, which has no
 *  hover to lean toward. */
function TiltCard({ href, title, still }: { href: string; title: string; still: boolean }) {
  const card = useRef<HTMLSpanElement>(null)
  const [tilt, api] = useSpring(() => ({ xys: [0, 0, 1], config: TILT_SPRING }))

  const lean = (event: ReactPointerEvent) => {
    if (event.pointerType !== "mouse" || still || !card.current) return
    const box = card.current.getBoundingClientRect()
    const across = (event.clientX - box.left) / box.width - 0.5
    const down = (event.clientY - box.top) / box.height - 0.5
    api.start({ xys: [-down * 2 * TILT_DEGREES, across * 2 * TILT_DEGREES, TILT_LIFT] })
  }
  const rest = () => api.start({ xys: [0, 0, 1] })

  return (
    <Link href={href} className="project-card" onPointerMove={lean} onPointerLeave={rest} onBlur={rest}>
      <animated.span
        ref={card}
        className="project-card-body"
        style={{
          transform: tilt.xys.to((x, y, s) => `perspective(600px) rotateX(${x}deg) rotateY(${y}deg) scale(${s})`),
          // The shadow deepens as it lifts, as in the example: warmer and
          // lighter than its black, which would muddy a pale sheet. The thin
          // edge underneath keeps the card's shape on a sheet near its colour.
          boxShadow: tilt.xys.to((_x, _y, s) => {
            const up = Math.min(1, Math.max(0, (s - 1) / (TILT_LIFT - 1)))
            return `0 0 0 1px ${CARD_EDGE}, 0 ${4 + 26 * up}px ${14 + 66 * up}px ${-5 - 5 * up}px rgba(60, 45, 25, ${0.14 + 0.14 * up})`
          }),
        }}
      >
        <span className="project-card-image">
          {/* A placeholder until there are pictures: the name, set in the
              middle of the image. */}
          <span className="project-card-placeholder">{title}</span>
        </span>
        <span className="project-card-name">{title}</span>
      </animated.span>
    </Link>
  )
}
