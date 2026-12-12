"use client"

import { Suspense, useEffect, useRef } from "react"
import { Canvas } from "@react-three/fiber"

import { registerMinimapPoint } from "@/helpers/minimap"
import { MiniIsland, MiniMapCamera } from "@/components/canvas/MiniIsland"
import type { TimeOfDay } from "@/components/canvas/environmentPresets"
import { JOURNEY_STOPS, journeyPose } from "@/config/journey"
import type { JourneyStopId } from "@/config/journey"
import { CONTACT_POSITION } from "@/config/contact"
import {
  HOME_HOTSPOT_POSITION,
  LEFT_TREE_HOTSPOT_POSITION,
  UPPER_ISLAND_HOTSPOT_POSITION,
} from "@/config/positions"
import * as THREE from "three"

/** The four destinations, in WORLD space.
 *
 *  World, not map percentages, and that is the change the turning map forced.
 *  These used to be `{u, v}` computed once at module load -- correct only while
 *  the view was fixed. The map swings round the island now, so a baked
 *  percentage is wrong the moment you walk anywhere, and every marker is
 *  re-projected each frame through the live heading instead (see
 *  MinimapMarker).
 *
 *  It also takes the hydration problem away rather than working around it: the
 *  old version had to round `journeyPose`'s output to six decimals because the
 *  server and the client disagreed on its last two digits and React reported a
 *  mismatch on the SVG attributes. Nothing about a position is serialised into
 *  the HTML any more.
 *
 *  The camera's ROUTE used to be drawn here too, as a 401-point polyline taken
 *  from the journey's own curve. It is gone: the moving dot already says where
 *  you are, and the line's bounds were what forced the map wide enough to leave
 *  the island small. `journeyPolyline` still exists for the `?path` debug
 *  overlay.
 */
/** Where each destination's marker stands, height and all, so it sits on the
 *  rock it belongs to: its ring in the world, except at Contact, whose ring
 *  hangs well above the island and whose stone is the place. */
const PINS: Record<JourneyStopId, readonly [number, number, number]> = {
  home: HOME_HOTSPOT_POSITION,
  "left-tree": LEFT_TREE_HOTSPOT_POSITION,
  upper: UPPER_ISLAND_HOTSPOT_POSITION,
  "moon-island": CONTACT_POSITION,
}

/** `x`/`z` are where the camera STANDS at the stop, which is what turns the map
 *  to face it; `pin` is where the marker goes. They were one point, the camera's,
 *  which is why every marker floated off over the sea. */
const STOPS: { id: JourneyStopId; x: number; z: number; pin: { x: number; y: number; z: number } }[] = (() => {
  const position = new THREE.Vector3()
  const look = new THREE.Vector3()
  return JOURNEY_STOPS.map((stop) => {
    journeyPose(stop.u, position, look)
    const [px, py, pz] = PINS[stop.id]
    return { id: stop.id, x: position.x, z: position.z, pin: { x: px, y: py, z: pz } }
  })
})()

export { STOPS as MINIMAP_STOPS }

type Pin = (typeof STOPS)[number]["pin"]

/** Registers a node as a point on the map, positioned every frame from the
 *  world point it stands for. */
function useMinimapPoint(world: Pin) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    return registerMinimapPoint({ el, world })
  }, [world])
  return ref
}

/** One destination: four corners round the spot, and its name beside them
 *  once the map is big enough to read one. Lit where you are, and brighter
 *  still while it is pointed at. */
function Stop({ pin, label, active, here }: { pin: Pin; label: string; active?: boolean; here?: boolean }) {
  const ref = useMinimapPoint(pin) as React.RefObject<HTMLDivElement | null>
  return (
    <div
      ref={ref}
      className="minimap-stop"
      data-active={active ? "true" : undefined}
      data-here={here ? "true" : undefined}
      aria-hidden="true"
    >
      <span className="minimap-stop-name">{label}</span>
    </div>
  )
}

/** A destination's 44px hit target, on the same footing. */
function StopHit({ pin, label, onPick, onHover }: {
  pin: Pin; label: string; onPick: () => void; onHover?: (on: boolean) => void
}) {
  const ref = useMinimapPoint(pin) as React.RefObject<HTMLButtonElement | null>
  return (
    <button
      ref={ref}
      type="button"
      className="minimap-hit"
      aria-label={label}
      onClick={onPick}
      // Focus as well as hover, so a keyboard visitor tabbing the map gets the
      // same preview a pointer does.
      onPointerEnter={() => onHover?.(true)}
      onPointerLeave={() => onHover?.(false)}
      onFocus={() => onHover?.(true)}
      onBlur={() => onHover?.(false)}
    />
  )
}

/** The shared innards: the island and the destinations.
 *
 *  One component for both sizes so the corner widget and the full-screen
 *  overlay cannot drift apart -- they are the same map, and the only difference
 *  between them is how big it is drawn and whether the destinations are
 *  clickable. */
export function MinimapFace({
  interactive = false,
  labels,
  onPick,
  phase = "day",
  activeStop = null,
  currentStop = null,
  onHoverStop,
  live = true,
}: {
  interactive?: boolean
  labels?: Record<string, string>
  onPick?: (id: JourneyStopId) => void
  phase?: TimeOfDay
  /** The destination being previewed, from the list or from the map itself. */
  activeStop?: JourneyStopId | null
  onHoverStop?: (id: JourneyStopId | null) => void
  /** Where the visitor is, lit. */
  currentStop?: string | null
  /** False keeps the island's renderer from existing at all, for a phone that
   *  only builds it while the map is open. */
  live?: boolean
}) {
  return (
    <div className="minimap-face">
      {/* The island, live, in its own renderer.
          
          This was a 2D canvas holding a 512-square photograph of the scene,
          which is why the map looked like a low-resolution texture at both
          sizes -- it was one, stretched. A real render at the canvas's own
          device resolution is sharp by construction.

          frameloop="demand" is what makes that affordable. Nothing in here
          animates (the sea is a flat colour, deliberately), so it draws on
          mount, on resize and on a change of light, and then never again --
          the same budget as the still it replaces.

          pointerEvents none: the 44px .minimap-hit buttons and the widget's own
          <button> have to keep receiving the clicks. */}
      {live && <Canvas
        aria-hidden="true"
        frameloop="demand"
        orthographic
        gl={{ alpha: true, antialias: true }}
        // MEASURED BY LAYOUT, NOT BY WHAT IS ON SCREEN.
        //
        // r3f sizes the drawing buffer from react-use-measure, which reads
        // getBoundingClientRect -- and that reports the box AFTER ancestor
        // transforms. MinimapStage lays this out at its expanded size and
        // scales it down into the corner, so the default measurement sees
        // 222px and allocates a 443px buffer; the map would then be a 443px
        // render stretched across 702px as soon as it opened, which is softer
        // than the map it replaced.
        //
        // `offsetSize` swaps in offsetWidth/offsetHeight, which transforms do
        // not affect (react-use-measure's index.js). The buffer is then sized
        // once, for the expanded view, and the corner shows that same render
        // supersampled about 3x -- sharper there than a 222px canvas, and
        // nothing is reallocated by the animation.
        resize={{ offsetSize: true }}
        style={{ width: "100%", height: "100%", pointerEvents: "none" }}
      >
        <MiniMapCamera />
        <Suspense fallback={null}>
          <MiniIsland phase={phase} />
        </Suspense>
      </Canvas>}
      {/* The destinations, over the island. Positioned every frame by
          MinimapMarker, because the map turns.

          NO "YOU" DOT ANY MORE. It stood where the camera was, which at every
          destination is out over the water looking in, so it read as a stray
          orange dot near the right marker. Where you are is the lit one. */}
      {STOPS.map((stop) => (
        <Stop
          key={stop.id}
          pin={stop.pin}
          label={labels?.[stop.id] ?? stop.id}
          active={stop.id === activeStop}
          here={stop.id === currentStop}
        />
      ))}
      {interactive && onPick && (
        <div className="minimap-hits">
          {STOPS.map((stop) => (
            <StopHit
              key={stop.id}
              pin={stop.pin}
              label={`Travel to ${labels?.[stop.id] ?? stop.id}`}
              onPick={() => onPick(stop.id)}
              onHover={(on) => onHoverStop?.(on ? stop.id : null)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
