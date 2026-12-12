"use client"

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react"
import gsap from "gsap"
import { prefersReducedMotion } from "@/helpers/motion"
import { PRESETS, type TimeOfDay } from "@/components/canvas/environmentPresets"
import { BOOT_VEIL, BootScene, bootRig } from "@/components/boot/BootScene"

// The loading screen: above the clouds, waiting for the island.
//
// The world is BootScene: the island's own clouds, sky, sun or moon, drawn in
// a small canvas of their own while the island loads behind. This file is the
// DOM over it (the percentage, Enter) and the hand-off:
//
//   dive()    the camera drops into the cloud sea until the screen is the
//             inside of a cloud, which is the veil below at full
//   reveal()  the world is gone; the veil clears off the island, which by
//             then is already descending into view (CameraController.intro)
//
// Reduced motion skips the dive: the island cross-fades in.

export interface LoadingScreenHandle {
  dive: () => Promise<void>
  reveal: () => Promise<void>
}

interface LoadingScreenProps {
  progress: number
  phase: TimeOfDay
  isCoarsePointer: boolean
  onEnter: () => void
}

/** The drop into the clouds, and the veil clearing off the island after. */
const DIVE_SECONDS = 2.5
const REVEAL_SECONDS = 1.4
/** Reduced motion: the whole screen fading off the island. */
const FADE_SECONDS = 0.6
/** The world fading up out of the dark once its first frame is drawn. */
const SHOW_SECONDS = 0.9
/** If nothing has been drawn by then (no WebGL, a failed model), the flat CSS
 *  sky fades in instead, so the screen is never left dark. */
const SHOW_FALLBACK_MS = 4000
/** The sun or moon takes at least this long to climb, however fast the load:
 *  a cached visit otherwise has it up before anyone sees it rise. */
const MIN_CLIMB_SECONDS = 2.5

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export const LoadingScreen = forwardRef<LoadingScreenHandle, LoadingScreenProps>(
  ({ progress, phase, isCoarsePointer, onEnter }, ref) => {
    const enterButtonRef = useRef<HTMLButtonElement>(null)
    const veilRef = useRef<HTMLDivElement>(null)
    const reducedMotion = useMemo(() => prefersReducedMotion(), [])

    /** The world has drawn its first frame (or given up), and fades in. */
    const [shown, setShown] = useState(false)
    /** It gave up: show the flat CSS sky instead. */
    const [flat, setFlat] = useState(false)
    const shownRef = useRef(false)
    /** The phase it showed with. Kept from then on, so nothing can switch the
     *  sky under the visitor while they wait. */
    const [lockedPhase, setLockedPhase] = useState<TimeOfDay | null>(null)
    const phaseNow = lockedPhase ?? phase
    const onDrawn = useCallback(() => {
      if (shownRef.current) return
      shownRef.current = true
      setLockedPhase(phase)
      setShown(true)
    }, [phase])
    useEffect(() => {
      const id = setTimeout(() => {
        if (shownRef.current) return
        shownRef.current = true
        setLockedPhase(phase)
        setFlat(true)
        setShown(true)
      }, SHOW_FALLBACK_MS)
      return () => clearTimeout(id)
      // Once, from mount: a later phase must not restart the wait.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    /** `?loading=40` holds the climb at 40%, for looking at one moment of it. */
    const pinnedProgress = useMemo(() => {
      if (typeof window === "undefined") return null
      const raw = new URLSearchParams(window.location.search).get("loading")
      return raw === null || raw === "" || Number.isNaN(Number(raw)) ? null : Math.min(100, Math.max(0, Number(raw)))
    }, [])

    // A fresh climb for each mount (a remount comes from a fallback reload).
    useEffect(() => {
      Object.assign(bootRig, { progress: 0, dive: 0, pointerX: 0, pointerY: 0 })
    }, [])

    const progressRef = useRef(pinnedProgress ?? progress)
    useEffect(() => {
      progressRef.current = pinnedProgress ?? progress
    }, [progress, pinnedProgress])

    const [displayPercent, setDisplayPercent] = useState(0)
    const [readyState, setReadyState] = useState(false)
    // Reduced motion has no chase loop, so it reads progress directly.
    const ready = reducedMotion ? progress >= 100 : readyState
    /** The dive has begun: the words go. */
    const [leaving, setLeaving] = useState(false)
    /** The world is gone and only the veil is left. */
    const [worldGone, setWorldGone] = useState(false)
    /** Reduced motion: the whole screen fading off the island. */
    const [fading, setFading] = useState(false)

    useEffect(() => {
      if (ready) enterButtonRef.current?.focus()
    }, [ready])

    // Smoothed progress, chased toward the real figure so the sun, the number
    // and Enter always agree. useProgress can dip when a new asset queues, so
    // it chases a running maximum, never the raw value.
    useEffect(() => {
      if (!reducedMotion) return
      bootRig.progress = pinnedProgress ?? progress
      setDisplayPercent(Math.round(progress))
    }, [reducedMotion, progress, pinnedProgress])
    useEffect(() => {
      if (reducedMotion) return
      let raf = 0
      let last = performance.now()
      let most = 0
      const tick = (now: number) => {
        const dt = Math.min((now - last) / 1000, 0.1)
        last = now
        // Nothing climbs until the world is on screen to be seen climbing.
        if (shownRef.current) {
          most = Math.max(most, progressRef.current)
          const step = (most - bootRig.progress) * (1 - Math.exp(-3 * dt))
          bootRig.progress += Math.min(step, (100 / MIN_CLIMB_SECONDS) * dt)
        }
        const rounded = Math.round(bootRig.progress)
        setDisplayPercent((prev) => (prev === rounded ? prev : rounded))
        if (bootRig.progress >= 99.5) setReadyState(true)
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      return () => cancelAnimationFrame(raf)
    }, [reducedMotion])

    // The view drifts a little after a mouse. Not on touch, where there is no
    // pointer to follow between taps.
    useEffect(() => {
      if (isCoarsePointer || reducedMotion) return
      const move = (e: PointerEvent) => {
        bootRig.pointerX = (e.clientX / window.innerWidth) * 2 - 1
        bootRig.pointerY = (e.clientY / window.innerHeight) * 2 - 1
      }
      window.addEventListener("pointermove", move)
      return () => window.removeEventListener("pointermove", move)
    }, [isCoarsePointer, reducedMotion])

    useImperativeHandle(ref, () => ({
      dive: () =>
        new Promise<void>((resolve) => {
          setLeaving(true)
          if (reducedMotion) return resolve()
          gsap.to(bootRig, {
            dive: 1,
            duration: DIVE_SECONDS,
            ease: "power2.in",
            onUpdate: () => {
              if (veilRef.current) veilRef.current.style.opacity = String(smooth(0.55, 1, bootRig.dive))
            },
            onComplete: () => resolve(),
          })
        }),
      reveal: () =>
        new Promise<void>((resolve) => {
          if (reducedMotion) {
            setFading(true)
            setTimeout(resolve, FADE_SECONDS * 1000)
            return
          }
          setWorldGone(true)
          const veil = { opacity: 1 }
          gsap.to(veil, {
            opacity: 0,
            duration: REVEAL_SECONDS,
            ease: "power1.out",
            onUpdate: () => {
              if (veilRef.current) veilRef.current.style.opacity = String(veil.opacity)
            },
            onComplete: () => resolve(),
          })
        }),
    }), [reducedMotion])

    const preset = PRESETS[phaseNow]
    // Only if the world never draws: the same sky, flat.
    const flatSky = `linear-gradient(to bottom, ${preset.skyTop} 0%, ${preset.skyMid} 38%, ${preset.skyHorizon} 58%, ${BOOT_VEIL[phaseNow]} 100%)`
    // Over pale morning and midday cloud the words are dark; over the
    // evening's violet and the night's blue they are cream.
    const light = phaseNow === "dawn" || phaseNow === "day"
    const ink = light ? "#17233a" : "rgba(250,246,238,0.96)"
    const shadow = light ? "0 0 16px rgba(255,255,255,0.6)" : "0 1px 14px rgba(10,14,30,0.45)"

    return (
      <div
        className="absolute inset-0 z-20"
        style={{
          // The page's own dark, so the first paint and the wait for the
          // world are one even black that the sky then opens out of.
          background: worldGone ? "transparent" : "#0a0a0a",
          pointerEvents: worldGone ? "none" : "auto",
          opacity: fading ? 0 : 1,
          transition: `opacity ${FADE_SECONDS}s ease`,
        }}
      >
        {!worldGone && (
          <div
            className="absolute inset-0"
            style={{
              background: flat ? flatSky : undefined,
              opacity: shown ? 1 : 0,
              transition: `opacity ${SHOW_SECONDS}s ease`,
            }}
          >
            {/* Kept mounted after the fallback: if it draws late, it covers
                the flat sky. */}
            <BootScene phase={phaseNow} coarse={isCoarsePointer} onDrawn={onDrawn} />
          </div>
        )}

        {/* The percentage and Enter share one place, low over the clouds:
            one becomes the other. */}
        <div
          className="absolute left-1/2 -translate-x-1/2 flex items-center justify-center"
          style={{
            top: "68%",
            height: 64,
            width: 240,
            opacity: leaving || !shown ? 0 : 1,
            transition: `opacity ${leaving ? 0.35 : SHOW_SECONDS}s ease`,
          }}
        >
          <div
            aria-live="polite"
            className="absolute tabular-nums text-base tracking-[0.18em]"
            style={{ fontFamily: "var(--font-bricolage)", color: ink, textShadow: shadow, opacity: ready ? 0 : 0.9, transition: "opacity 0.5s ease" }}
          >
            {displayPercent}%
          </div>
          <button
            ref={enterButtonRef}
            type="button"
            aria-label="Enter site"
            onClick={onEnter}
            disabled={!ready || leaving}
            className="boot-enter absolute font-nunito font-bold uppercase text-base sm:text-lg tracking-[0.32em] pl-[0.32em] py-3"
            style={{
              color: ink,
              textShadow: shadow,
              opacity: ready ? 1 : 0,
              pointerEvents: ready && !leaving ? "auto" : "none",
              transition: "opacity 0.7s ease 0.15s",
            }}
          >
            Enter
          </button>
        </div>

        <div
          ref={veilRef}
          aria-hidden
          className="absolute inset-0 pointer-events-none"
          style={{ background: BOOT_VEIL[phaseNow], opacity: 0 }}
        />
      </div>
    )
  }
)

LoadingScreen.displayName = "LoadingScreen"
