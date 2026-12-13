"use client"

import { SpotLight, Text } from "@react-three/drei"
import { useFrame } from "@react-three/fiber"
import { useEffect, useMemo, useRef, useState, type RefObject } from "react"
import * as THREE from "three"

import { BeaconNet } from "@/components/models/BeaconNet"
import { RuneSpill, RuneStone } from "@/components/models/RuneStone"
import {
  CONTACT_GLITCH,
  CONTACT_GLYPH,
  CONTACT_GROUND_NORMAL,
  CONTACT_HOLO,
  CONTACT_ICONS,
  CONTACT_LEAN,
  CONTACT_LIVE_DISTANCE,
  CONTACT_POSITION,
  CONTACT_REACH,
  CONTACT_SEAM,
  CONTACT_SETTLE_MS,
  CONTACT_SWITCH_SECONDS,
  CONTACT_TURN_SECONDS,
  CONTACT_YAW,
  STAGE_LAMBDA,
  STAGE_BEAM,
  STAGE_LAMPS,
} from "@/config/contact"
import {
  activateTarget,
  cursorScreen,
  isPointerOverChrome,
  isSceneInputSuppressed,
  registerMagneticTarget,
  type MagneticTarget,
} from "@/helpers/cursor"
import { GLYPH_PAD, glyphMask } from "@/helpers/glyphMask"
import { prefersReducedMotion } from "@/helpers/motion"
import { stageRun } from "@/helpers/stage"
import { useCoarsePointer } from "@/helpers/useCoarsePointer"
import { useCursorHover } from "@/helpers/useCursorHover"
import { useSfx } from "@/helpers/useSfx"

/** How you reach Erik: a rune stone on the moon island with light burning
 *  out of its carvings, and the icon of wherever you would be writing to
 *  projected over it, in the same orange light. Where the cursor passes
 *  through it the image breaks up, and it comes back. The words underneath sit
 *  in a row: the bracketed one in the middle is the link, and pressing either
 *  of the others slides the row to bring it in. On a phone a swipe across the
 *  icon or the words does the same.
 *
 *  While you are here the rest of the world goes dark and two lamps come up on
 *  it. See helpers/stage.ts.
 *
 *  LIGHT, ADDED OVER THE TOP. The island has broad daylight in two of its four
 *  phases, and added light against a pale sky is invisible, which is why the
 *  first icon here was grains of lit stone. But the stage takes the world and
 *  the sky down at every hour, so up close it always stands on dark. From the
 *  beach it is a few pixels either way. */

// --- shared, per frame ----------------------------------------------------

/** One object rather than props: everything here changes every frame and
 *  nothing about it should re-render. */
const live = {
  /** Close enough to press things. */
  near: false,
  /** Close enough to be worth simulating. */
  awake: false,
  /** The rune light, 0 to 1. */
  seam: 1,
  /** How far apart the words are, and how big. */
  step: 1.26,
  type: 1,
  /** The controls fading in as you arrive, and the net, from further off. */
  show: 0,
  veil: 0,
}

/** Where the row of words has slid to, in words, and where it is headed.
 *  Never wrapped, so a slide from the last word to the first is one more step
 *  the same way and not a run back through all of them. */
const drum = { turn: 0, target: 0 }
/** How quickly the row slides. */
const DRUM_LAMBDA = 7

/** Where on the screen the icon and its names are, in client pixels, so a
 *  swipe there can be told from one anywhere else. Written by Hud every frame
 *  the hologram is close enough to use. */
const swipeArea = { left: 0, right: 0, top: 0, bottom: 0, ready: false }
/** How far across a finger has to go to count, and how much more across than
 *  down. */
const SWIPE_PX = 40
const SWIPE_SLANT = 1.5

/** When something in here was last pressed, and when the icon last changed.
 *  Shared, because one click can arrive twice at two different things: the
 *  cursor's magnet may be holding one control while the pointer is over
 *  another, and each would answer. */
const pressed = { at: -Infinity, switched: -Infinity }
const PRESS_GAP_MS = 250

/** A finger, in client pixels. `cursorScreen` cannot supply this: the drawn
 *  cursor ignores touch on purpose. */
const finger = { x: 0, y: 0, down: false }

/** Where the cursor breaks the icon, and a hovered word: the accent, hotter. */
const EMBER = new THREE.Color("#ff8a3d")
const PALE = new THREE.Color("#eef2f3")
/** Past white, so that it is white once the scene has been tone-mapped, and
 *  carries the faintest glow. */
const BRIGHT = new THREE.Color(1.7, 1.75, 1.8)
const INK = "#0b1b25"
/** Subset to the letters these labels use. A file rather than the next/font
 *  face the rest of the site has: troika parses fonts itself and cannot read
 *  woff2. New label, new letters -- resubset it. */
const FONT = "/fonts/geist-mono-500.ttf"

// Scratch.
const WORLD = new THREE.Vector3(...CONTACT_POSITION)
const NDC = new THREE.Vector2()
const CASTER = new THREE.Raycaster()
const LOCAL_RAY = new THREE.Ray()
const TO_LOCAL = new THREE.Matrix4()
const MIDDLE = new THREE.Vector3()
const SWIPE_CORNER = new THREE.Vector3()

// --- the icon -------------------------------------------------------------

/** The icon's light. HOT is the stone's own burn (see RuneStone): orange
 *  barely counts toward luminance, so it has to be well past 1.0 for Bloom to
 *  take the rim. GLOW is the body of the mark, under the threshold. */
const HOT = new THREE.Color(4, 0.6, 0.05)
const GLOW = new THREE.Color(1, 0.24, 0.02)
/** Across the plane each slice is drawn on, halo margin included. */
const PLANE = (CONTACT_GLYPH.size * (24 + GLYPH_PAD * 2)) / 24

/** Slices of one mark stacked through the icon's thickness, merged into one
 *  mesh: one draw for all of them. The outer two carry most of the light and
 *  the ones between are faint, so face on it reads as one mark with a rim and
 *  turned it reads as a solid. Weights sum to one, so the shader's numbers are
 *  what you see face on. */
function slices(count: number) {
  const half = PLANE / 2
  const weights = Array.from({ length: count }, (_, i) => (i === 0 || i === count - 1 ? 1 : 0.2))
  const total = weights.reduce((a, b) => a + b, 0)
  const position: number[] = []
  const uv: number[] = []
  const weight: number[] = []
  const index: number[] = []
  for (let i = 0; i < count; i++) {
    const z = (count === 1 ? 0 : i / (count - 1) - 0.5) * CONTACT_GLYPH.depth
    position.push(-half, -half, z, half, -half, z, half, half, z, -half, half, z)
    uv.push(0, 0, 1, 0, 1, 1, 0, 1)
    for (let k = 0; k < 4; k++) weight.push(weights[i] / total)
    const o = i * 4
    index.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
  geometry.setAttribute("aWeight", new THREE.Float32BufferAttribute(weight, 1))
  geometry.setIndex(index)
  return geometry
}

const HOLO_VERTEX = /* glsl */ `
  attribute float aWeight;
  varying vec2 vUv;
  varying float vWeight;
  void main() {
    vUv = uv;
    vWeight = aWeight;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const HOLO_FRAGMENT = /* glsl */ `
  uniform sampler2D uFrom;
  uniform sampler2D uTo;
  uniform float uWipe;
  uniform float uTime;
  uniform float uMotion;
  uniform vec2 uCursor;
  uniform float uPoke;
  uniform vec3 uHot;
  uniform vec3 uGlow;
  uniform vec3 uEmber;
  uniform float uLines;
  uniform float uClimb;
  uniform float uSweep;
  uniform float uFlicker;
  uniform float uTear;
  uniform float uReach;
  uniform float uThrow;
  varying vec2 vUv;
  varying float vWeight;

  float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }

  void main() {
    // Read the right way round from either side. It turns, and from behind
    // a mark is mirrored; the change happens edge on, where nothing shows.
    vec2 uv = vec2(gl_FrontFacing ? vUv.x : 1.0 - vUv.x, vUv.y);

    // Now and then one band of the image slips sideways for a moment.
    float slot = floor(uTime * 3.0);
    float tearing = step(0.86, hash(slot)) * uMotion;
    float torn = tearing * step(abs(vUv.y - hash(slot + 1.7)), 0.03 + 0.07 * hash(slot + 3.1));
    uv.x += torn * (hash(slot + 5.3) - 0.5) * 2.0 * uTear;

    // Where the cursor is, the lines are thrown about in short bands.
    float near = uPoke * (1.0 - smoothstep(0.0, uReach, distance(vUv, uCursor)));
    float band = floor(vUv.y * uLines * 0.25);
    uv.x += near * (hash(band + floor(uTime * 24.0)) - 0.5) * 2.0 * uThrow;

    // A switch is a scan climbing the icon: the new mark below it, the old
    // one still above.
    float bar = mix(-0.08, 1.08, uWipe);
    vec3 m = vUv.y < bar ? texture2D(uTo, uv).rgb : texture2D(uFrom, uv).rgb;
    float switching = step(0.0001, uWipe) * step(uWipe, 0.9999);
    float across = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
    float scan = switching * across * exp(-abs(vUv.y - bar) * 70.0);

    float mark = m.r;
    float rim = mark * (1.0 - smoothstep(0.55, 0.85, m.g));
    float halo = (1.0 - mark) * m.g;
    float wash = m.b * (1.0 - mark);

    // Scanlines, in the icon's own frame so they turn with it, climbing.
    // Smoothed to their average once they are finer than a couple of pixels.
    float y = vUv.y * uLines - uTime * uClimb * uMotion;
    float s = 0.5 + 0.5 * sin(y * 6.2831853);
    float line = mix(0.12, 1.0, s * s);
    line = mix(line, 0.5, smoothstep(0.3, 0.7, fwidth(vUv.y * uLines)));
    line = mix(line, 0.3 + 1.2 * hash(floor(y) + floor(uTime * 30.0)), near);

    float sweepAt = mix(-0.2, 1.2, fract(uTime / uSweep));
    float sweep = uMotion * exp(-pow((vUv.y - sweepAt) / 0.05, 2.0));
    float flick = 1.0 - uFlicker * step(0.965, hash(floor(uTime * 14.0))) * uMotion;

    vec3 colour = uGlow * ((mark * 0.55 + wash * 0.12) * line + halo * 0.3)
      + uHot * (rim * 0.8 + sweep * mark * 0.3 + scan * (0.25 + 0.75 * m.g));
    colour += uEmber * 2.4 * (mark * line + halo) * near;
    gl_FragColor = vec4(colour * flick * vWeight, 1.0);
    #include <colorspace_fragment>
  }
`

/** The icon and what it is doing. A class because it is a machine with state
 *  -- which mark, how far through a switch, where the cursor broke it -- that
 *  advances once a frame and that React has no business knowing about. */
class Hologram {
  readonly geometry = slices(CONTACT_HOLO.slices)
  readonly material: THREE.ShaderMaterial
  private readonly masks = CONTACT_ICONS.map((icon) => glyphMask(icon.path, icon.back))
  private showing = 0
  private progress = 1
  private readonly uniforms = {
    uFrom: { value: this.masks[0] as THREE.Texture | undefined },
    uTo: { value: this.masks[0] as THREE.Texture | undefined },
    uWipe: { value: 1 },
    uTime: { value: 0 },
    uMotion: { value: 1 },
    uCursor: { value: new THREE.Vector2(-9, -9) },
    uPoke: { value: 0 },
    uHot: { value: HOT },
    uGlow: { value: GLOW },
    uEmber: { value: EMBER },
    uLines: { value: CONTACT_HOLO.lines },
    uClimb: { value: CONTACT_HOLO.climb },
    uSweep: { value: CONTACT_HOLO.sweep },
    uFlicker: { value: CONTACT_HOLO.flicker },
    uTear: { value: CONTACT_HOLO.tear },
    uReach: { value: CONTACT_GLITCH.reach },
    uThrow: { value: CONTACT_GLITCH.throw },
  }

  constructor() {
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: HOLO_VERTEX,
      fragmentShader: HOLO_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  }

  show(index: number) {
    if (!this.masks[index] || index === this.showing) return
    this.uniforms.uFrom.value = this.masks[this.showing]
    this.uniforms.uTo.value = this.masks[index]
    this.showing = index
    this.progress = 0
  }

  /** `ray` is in the icon's own turning frame, or null for no cursor. */
  step(dt: number, time: number, ray: THREE.Ray | null, still: boolean) {
    const u = this.uniforms
    u.uMotion.value = still ? 0 : 1
    u.uTime.value = still ? 0 : time
    if (this.progress < 1) this.progress = Math.min(1, this.progress + dt / (still ? 0.25 : CONTACT_SWITCH_SECONDS))
    u.uWipe.value = this.progress

    // Where the ray crosses the icon's middle plane, in its texture's terms.
    // Edge on it crosses nowhere useful, and the break fades where it was.
    let over = false
    if (ray && Math.abs(ray.direction.z) > 0.08) {
      const t = -ray.origin.z / ray.direction.z
      if (t > 0) {
        const x = (ray.origin.x + ray.direction.x * t) / PLANE + 0.5
        const y = (ray.origin.y + ray.direction.y * t) / PLANE + 0.5
        over = x > -0.05 && x < 1.05 && y > -0.05 && y < 1.05
        if (over) u.uCursor.value.set(x, y)
      }
    }
    u.uPoke.value = THREE.MathUtils.damp(u.uPoke.value, over && !still ? 1 : 0, over ? 14 : 5, dt)
  }

  dispose() {
    this.geometry.dispose()
    this.material.dispose()
    this.masks.forEach((mask) => mask.dispose())
  }
}

function Glyph({ active }: { active: number }) {
  const coarse = useCoarsePointer()
  const turn = useRef<THREE.Group>(null)
  const [holo] = useState(() => new Hologram())
  const still = useMemo(() => prefersReducedMotion(), [])
  useEffect(() => () => holo.dispose(), [holo])

  /** Where it has turned to, and the radians a switch still has to throw in:
   *  one full revolution each. */
  const angle = useRef(0)
  const spin = useRef(0)
  const shown = useRef(active)
  useEffect(() => {
    if (shown.current === active) return
    const count = CONTACT_ICONS.length
    const forward = (active - shown.current + count) % count === 1
    if (!still) spin.current = (forward ? -1 : 1) * Math.PI * 2
    shown.current = active
    holo.show(active)
  }, [active, holo, still])

  // A finger, by window listener and passive: the island scrolls on touch, so
  // this watches the gesture go past without ever claiming it.
  useEffect(() => {
    if (!coarse) return
    const track = (event: TouchEvent) => {
      const t = event.touches[0]
      finger.down = !!t
      if (!t) return
      finger.x = t.clientX
      finger.y = t.clientY
    }
    const names = ["touchstart", "touchmove", "touchend", "touchcancel"] as const
    names.forEach((n) => window.addEventListener(n, track, { passive: true }))
    return () => {
      finger.down = false
      names.forEach((n) => window.removeEventListener(n, track))
    }
  }, [coarse])

  useFrame((state, rawDelta) => {
    const group = turn.current
    if (!group || !live.awake) return
    const delta = Math.min(rawDelta, 1 / 30)

    spin.current = THREE.MathUtils.damp(spin.current, 0, 3.4, delta)
    angle.current = still ? 0.35 : (angle.current + (delta / CONTACT_TURN_SECONDS) * Math.PI * 2) % (Math.PI * 2)
    group.rotation.y = angle.current + spin.current

    const pointing = finger.down || (cursorScreen.started && !isSceneInputSuppressed() && !isPointerOverChrome())
    if (pointing) {
      const { width, height, left, top } = state.size
      NDC.set(
        (((finger.down ? finger.x : cursorScreen.x) - left) / width) * 2 - 1,
        -(((finger.down ? finger.y : cursorScreen.y) - top) / height) * 2 + 1,
      )
      CASTER.setFromCamera(NDC, state.camera)
      group.updateWorldMatrix(true, false)
      LOCAL_RAY.copy(CASTER.ray).applyMatrix4(TO_LOCAL.copy(group.matrixWorld).invert())
    }
    holo.step(delta, state.clock.elapsedTime, pointing ? LOCAL_RAY : null, still)
  })

  return (
    <group ref={turn} position={OVERHEAD}>
      <mesh geometry={holo.geometry} material={holo.material} />
    </group>
  )
}

// --- the stone ------------------------------------------------------------

/** Which way the stone's top faces, in this group's own turned frame. */
const UP = new THREE.Vector3(...CONTACT_GROUND_NORMAL).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), -CONTACT_YAW)
const LIE = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), UP)

/** Over the middle of it. See CONTACT_LEAN. */
const OVERHEAD = new THREE.Vector3(UP.x * CONTACT_LEAN, UP.y, UP.z * CONTACT_LEAN).multiplyScalar(CONTACT_GLYPH.y / UP.y)

// --- the stage ------------------------------------------------------------

function dimStage(to: number, delta: number) {
  stageRun.dim = THREE.MathUtils.damp(stageRun.dim, to, STAGE_LAMBDA, Math.min(delta, 0.1))
  if (Math.abs(stageRun.dim - to) < 0.002) stageRun.dim = to
}

/** The middle of the stone, which is what they point at. One object for both:
 *  a light follows its target's place in the scene. */
const AIM = new THREE.Object3D()
AIM.position.set(...CONTACT_POSITION)

/** One of the lamps. Drei's, with three things changed.
 *
 *  It draws the NEAR side of its beam, which would lie over the icon; this
 *  turns it round to draw the far side. It casts no shadow: that is another
 *  drawing of the scene a frame, each. And it is always mounted, dark until it
 *  is wanted, because three rebuilds every material in the scene when the
 *  number of lights changes. */
function Lamp({ colour, across, above, toward, angle, intensity }: (typeof STAGE_LAMPS)[number]) {
  const light = useRef<THREE.SpotLight>(null)
  const at = useMemo(
    () =>
      new THREE.Vector3(across, above, toward)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), CONTACT_YAW)
        .add(WORLD),
    [across, above, toward],
  )
  // The beam is drawn a little past the ground, and the hill cuts it off.
  const throwTo = at.distanceTo(WORLD) + 0.5

  useEffect(() => {
    const lamp = light.current
    const beam = lamp?.children[0] as Beam | undefined
    if (!lamp || !beam) return
    // `distance` is how long to draw the beam, but also where the light has
    // faded to nothing, which would be the stone.
    lamp.distance = 0
    beam.material.side = THREE.BackSide
    // Nothing pale to disappear against: it only shows when the world is dark.
    beam.material.blending = THREE.AdditiveBlending
    beam.visible = false
  }, [])

  useFrame(() => {
    const lamp = light.current
    if (!lamp) return
    lamp.intensity = intensity * stageRun.dim
    const beam = lamp.children[0] as Beam | undefined
    if (!beam) return
    beam.visible = stageRun.dim > 0.01
    beam.material.uniforms.opacity.value = STAGE_BEAM * stageRun.dim
  })

  return (
    <SpotLight
      ref={light}
      position={at}
      target={AIM}
      color={colour}
      angle={angle}
      penumbra={1}
      // The same strength wherever it lands: a lamp, not a bulb.
      decay={0}
      intensity={0}
      castShadow={false}
      distance={throwTo}
      attenuation={throwTo * 1.8}
      anglePower={4}
      radiusTop={0.1}
      radiusBottom={Math.tan(angle) * throwTo * 0.8}
      opacity={0}
    />
  )
}

type Beam = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>

// --- the controls ---------------------------------------------------------

/** Something in the hologram you can press.
 *
 *  Narrower magnets than the site's usual 180/62. These stand around an object
 *  whose whole point is moving the cursor through it, and at the default reach
 *  they would fight over every pass. A `quiet` one has no magnet and does not
 *  answer to being hovered: it can be clicked and that is all. */
function Press({
  size,
  onPress,
  hotRef,
  radius = 64,
  quiet = false,
  children,
}: {
  size: [number, number]
  onPress: () => void
  radius?: number
  quiet?: boolean
  /** Written with the hover, for the frame loop to read. */
  hotRef?: RefObject<boolean>
  children?: React.ReactNode
}) {
  const hit = useRef<THREE.Mesh>(null)
  const magnet = useRef<MagneticTarget | null>(null)
  const [over, setOver] = useState(false)
  const [held, setHeld] = useState(false)
  const hovered = !quiet && (over || held)
  const play = useSfx()
  useCursorHover(hovered, "interactive")

  const latest = useRef({ onPress, play, quiet })
  useEffect(() => {
    latest.current = { onPress, play, quiet }
    if (hotRef) hotRef.current = hovered
  })

  useEffect(() => {
    const object = hit.current
    if (!object) return
    const target: MagneticTarget = {
      object,
      type: "interactive",
      strength: 0.5,
      radius,
      snapRadius: 28,
      isEnabled: () => live.near && !latest.current.quiet,
      activate: () => {
        const now = performance.now()
        if (now - pressed.at < PRESS_GAP_MS) return
        pressed.at = now
        latest.current.play("click")
        latest.current.onPress()
      },
      onLockChange: setHeld,
    }
    magnet.current = target
    const unregister = registerMagneticTarget(target)
    return () => {
      magnet.current = null
      unregister()
    }
  }, [radius])

  return (
    <group>
      <mesh
        ref={hit}
        onClick={(event) => {
          if (!live.near || !magnet.current) return
          event.stopPropagation()
          // Dragged across, not clicked.
          if (event.delta > 6) return
          activateTarget(magnet.current)
        }}
        onPointerOver={() => live.near && setOver(true)}
        onPointerOut={() => setOver(false)}
      >
        <planeGeometry args={size} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      {children}
    </group>
  )
}

interface Ink {
  line: THREE.MeshBasicMaterial
  /** The dark edge that keeps the line visible on a pale sky. */
  edge: THREE.MeshBasicMaterial
}

function useInk() {
  const [ink] = useState<Ink>(() => ({
    line: new THREE.MeshBasicMaterial({ color: BRIGHT, transparent: true, opacity: 0, depthWrite: false }),
    edge: new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0, depthWrite: false }),
  }))
  useEffect(() => () => {
    ink.line.dispose()
    ink.edge.dispose()
  }, [ink])
  return ink
}

function Rule({
  length,
  at,
  angle = 0,
  weight = 1,
  ink,
}: {
  length: number
  at: [number, number]
  angle?: number
  weight?: number
  ink: Ink
}) {
  return (
    <group position={[at[0], at[1], 0]} rotation-z={angle}>
      <mesh position-z={-0.004} material={ink.edge}>
        <planeGeometry args={[length + 0.018 * weight, 0.032 * weight]} />
      </mesh>
      <mesh material={ink.line} renderOrder={1}>
        <planeGeometry args={[length, 0.014 * weight]} />
      </mesh>
    </group>
  )
}

// Everything from here down lies in the plane of the SCREEN: across and up as
// the viewer sees them, and toward the viewer. See Hud below.
const LABEL_SIZE = 0.088
const LABEL_TRACKING = 0.02
const LABEL_Y = -0.98
/** In front of the stone, so that neither covers the other. */
const LABEL_Z = 1.43
/** How strong a word that is not the link is at its near end. It is nothing by
 *  its far one: see rowMaterial. */
const LABEL_FAINT = 0.5

/** Geist Mono advances 0.6em a letter, so a width needs no measuring. */
const labelWidth = (label: string) => label.length * LABEL_SIZE * (0.6 + LABEL_TRACKING)

/** The row of words dissolves toward its ends. One mask across all of it, in
 *  the camera's own frame, rather than a fade on each word: a word sliding out
 *  is worn away from its leading edge, and no letter needs to know which word
 *  it is in. */
const row = { uCentre: { value: 0 }, uReach: { value: 1.26 } }

/** Troika builds its own material on top of whatever it is handed, and runs
 *  this first. One per word: the colour lives on it. */
function rowMaterial() {
  const material = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, row)
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vAcross;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvAcross = mvPosition.x;")
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uCentre;\nuniform float uReach;\nvarying float vAcross;")
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        gl_FragColor.a *= 1.0 - smoothstep(uReach - 0.28, uReach + 0.3, abs(vAcross - uCentre));`,
      )
  }
  return material
}

/** `n` into the run from -half to +half, so every word has one place in the
 *  row and crosses to the other end only where it cannot be seen. */
const aroundDrum = (n: number, count: number) => ((((n + count / 2) % count) + count) % count) - count / 2

/** Bring word `index` to the middle: the short way, from wherever the row is
 *  already headed. */
function turnDrumTo(index: number, count: number) {
  pressed.switched = performance.now()
  drum.target += aroundDrum(index - drum.target, count)
}

function Label({ index, active, onPress }: { index: number; active: number; onPress: () => void }) {
  const { label } = CONTACT_ICONS[index]
  const group = useRef<THREE.Group>(null)
  const text = useRef<THREE.Mesh & { fillOpacity: number; outlineOpacity: number; color: THREE.Color }>(null)
  const hot = useRef(false)
  const fade = useRef(0)
  const [tint] = useState(() => PALE.clone())
  const [material] = useState(rowMaterial)
  useEffect(() => () => material.dispose(), [material])

  const count = CONTACT_ICONS.length
  const offset = (index - active + count) % count
  const slot = offset > count / 2 ? offset - count : offset

  useFrame((_, delta) => {
    const node = group.current
    const type = text.current
    if (live.show <= 0 || !node || !type) return
    // ONE SLIDE FOR THE WHOLE ROW, so the words move together and no word ever
    // jumps: each is placed from the shared position rather than chasing a
    // slot of its own. The one leaving one end crosses to the other only once
    // the row's fade has already taken it.
    const around = aroundDrum(index - drum.turn, count)
    // Flat across the screen: the words slide, they do not turn.
    node.position.x = around * live.step
    node.scale.setScalar(live.type)
    const front = 1 - Math.min(1, Math.abs(around))
    fade.current = THREE.MathUtils.damp(fade.current, LABEL_FAINT + (1 - LABEL_FAINT) * front, 14, delta)
    // Gone before it crosses, whatever the row's fade makes of a long word in
    // a narrow window, so the crossing is never seen.
    const back = 1 - THREE.MathUtils.smoothstep(Math.abs(around), 1.05, 1.45)
    type.fillOpacity = fade.current * back * live.show
    // Only the word that is the link has an edge at all.
    type.outlineOpacity = Math.max(0, fade.current - LABEL_FAINT) * 1.4 * back * live.show
    tint.lerp(hot.current ? EMBER : slot === 0 ? BRIGHT : PALE, 1 - Math.exp(-12 * delta))
    type.color = tint
  })

  return (
    // Placed by the frame callback alone. A position prop here would be
    // written again on every change of word, over the row's own placing.
    <group ref={group} position={[0, LABEL_Y, LABEL_Z]}>
      {/* A magnet that ends inside the word, so it cannot still be holding
          this one when the pointer has reached the next. */}
      <Press size={[labelWidth(label) + 0.34, 0.36]} onPress={onPress} hotRef={hot} radius={44} quiet={slot !== 0}>
        <Text
          ref={text}
          font={FONT}
          fontSize={LABEL_SIZE}
          letterSpacing={LABEL_TRACKING}
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.006}
          outlineColor={INK}
          material={material}
        >
          {label}
        </Text>
      </Press>
    </group>
  )
}

/** Four corners around the word that is live. */
function Brackets({ width }: { width: number }) {
  const corners = useRef<THREE.Group>(null)
  const { line, edge } = useInk()
  const inks = useRef({ line, edge })
  useFrame((_, delta) => {
    if (live.show <= 0) return
    inks.current.line.opacity = inks.current.edge.opacity = live.show
    corners.current?.scale.setScalar(live.type)
    corners.current?.children.forEach((corner, i) => {
      corner.position.x = THREE.MathUtils.damp(corner.position.x, (i % 2 ? 1 : -1) * (width / 2 + 0.2), 10, delta)
    })
  })
  return (
    <group ref={corners} position={[0, LABEL_Y, LABEL_Z]}>
      {[0, 1, 2, 3].map((i) => {
        const sx = i % 2 ? 1 : -1
        const sy = i < 2 ? 1 : -1
        return (
          <group key={i} position={[sx * 0.4, sy * 0.125, 0]}>
            <Rule length={0.06} at={[-sx * 0.03, 0]} weight={0.6} ink={{ line, edge }} />
            <Rule length={0.06} at={[0, -sy * 0.03]} angle={Math.PI / 2} weight={0.6} ink={{ line, edge }} />
          </group>
        )
      })}
    </group>
  )
}

/** Holds what is inside it square to the screen, wherever the camera turns.
 *  Facing the viewpoint is not enough: the camera looks DOWN on this, and it
 *  leans with the mouse, and either one skews a word. */
function Hud({ children }: { children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null)
  useFrame(({ camera, size }) => {
    swipeArea.ready = false
    const node = group.current
    if (!node || live.show <= 0) return
    node.quaternion.copy(camera.quaternion)
    // Where the middle of the row is, from the camera's point of view.
    row.uCentre.value = MIDDLE.copy(node.position).applyMatrix4(camera.matrixWorldInverse).x
    row.uReach.value = live.step
    if (!live.near) return
    // From the icon's top down to just under the names, and as wide as the
    // row shows. Square to the screen like everything else in here, so two
    // corners are enough.
    node.updateMatrixWorld()
    const reach = (live.step + 0.3) * live.type
    const corner = (x: number, y: number) => {
      SWIPE_CORNER.set(x, y, LABEL_Z).applyMatrix4(node.matrixWorld).project(camera)
      return SWIPE_CORNER
    }
    const a = corner(-reach, CONTACT_GLYPH.y + CONTACT_GLYPH.size * 0.6)
    const left = (a.x * 0.5 + 0.5) * size.width
    const top = (0.5 - a.y * 0.5) * size.height
    const b = corner(reach, LABEL_Y - 0.3)
    if (a.z > 1 || b.z > 1) return
    swipeArea.left = left
    swipeArea.top = top
    swipeArea.right = (b.x * 0.5 + 0.5) * size.width
    swipeArea.bottom = (0.5 - b.y * 0.5) * size.height
    swipeArea.ready = true
  })
  return (
    <group ref={group} position={CONTACT_POSITION}>
      {children}
    </group>
  )
}

export function ContactHologram() {
  const [active, setActive] = useState(0)
  const still = useMemo(() => prefersReducedMotion(), [])
  const count = CONTACT_ICONS.length
  const select = (index: number) => {
    turnDrumTo(index, count)
    setActive(index)
  }
  // A fresh visit starts with the first word in front, as `active` does.
  useEffect(() => {
    drum.turn = drum.target = 0
  }, [])

  // A SWIPE ACROSS THE ICON OR THE NAMES slides to the next one, for a finger,
  // which has no good way to aim at a small word at the side. Passive, and on
  // the window like the grains' own listener: it watches the gesture and never
  // claims it, so the island's own touch handling is untouched.
  const step = useRef<(by: 1 | -1) => void>(() => {})
  useEffect(() => {
    step.current = (by) => select((((active + by) % count) + count) % count)
  })
  useEffect(() => {
    let from: { x: number; y: number } | null = null
    const start = (event: TouchEvent) => {
      const t = event.touches[0]
      from = null
      if (event.touches.length !== 1 || !t || !live.near || !swipeArea.ready) return
      const { left, right, top, bottom } = swipeArea
      if (t.clientX < left || t.clientX > right || t.clientY < top || t.clientY > bottom) return
      from = { x: t.clientX, y: t.clientY }
    }
    const end = (event: TouchEvent) => {
      const t = event.changedTouches[0]
      if (!from || !t) return
      const dx = t.clientX - from.x
      const dy = t.clientY - from.y
      from = null
      if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * SWIPE_SLANT) return
      // Pushed left, so the next word comes in from the right.
      step.current(dx < 0 ? 1 : -1)
    }
    const cancel = () => {
      from = null
    }
    window.addEventListener("touchstart", start, { passive: true })
    window.addEventListener("touchend", end, { passive: true })
    window.addEventListener("touchcancel", cancel, { passive: true })
    return () => {
      window.removeEventListener("touchstart", start)
      window.removeEventListener("touchend", end)
      window.removeEventListener("touchcancel", cancel)
    }
  }, [step])

  // First in this subtree to run, so the rest read this frame's answer.
  useFrame((state, delta) => {
    const distance = state.camera.position.distanceTo(WORLD)
    live.near = distance < CONTACT_REACH
    live.awake = distance < CONTACT_LIVE_DISTANCE
    live.show = THREE.MathUtils.clamp(CONTACT_REACH - distance, 0, 1)
    live.veil = THREE.MathUtils.clamp((CONTACT_LIVE_DISTANCE - distance) / 4, 0, 1)
    // The lights go down on the way in, not while passing by to somewhere
    // else, and once down they stay down for as long as you look around.
    const near = distance < (stageRun.dim > 0.3 ? CONTACT_LIVE_DISTANCE : CONTACT_REACH)
    dimStage(stageRun.here && near ? 1 : 0, delta)
    const { low, high, period } = CONTACT_SEAM
    const swell = still ? 0.6 : 0.5 + 0.5 * Math.sin((state.clock.elapsedTime / period) * Math.PI * 2)
    live.seam = low + (high - low) * swell
    drum.turn = still ? drum.target : THREE.MathUtils.damp(drum.turn, drum.target, DRUM_LAMBDA, delta)
    if (Math.abs(drum.turn - drum.target) < 0.0005) drum.turn = drum.target
    // Portrait is narrower than the row wants to be.
    const portrait = state.size.width < state.size.height
    live.step = portrait ? 1 : 1.26
    live.type = portrait ? 1.25 : 1
  })

  const open = () => {
    if (performance.now() - pressed.switched < CONTACT_SETTLE_MS) return
    const { href } = CONTACT_ICONS[active]
    if (href.startsWith("mailto:")) window.location.assign(href)
    else window.open(href, "_blank", "noopener")
  }

  return (
    <>
      <primitive object={AIM} />
      {STAGE_LAMPS.map((lamp) => (
        <Lamp key={lamp.colour} {...lamp} />
      ))}
      <RuneSpill position={CONTACT_POSITION} light={live} />
      <group name="contact-hologram" position={CONTACT_POSITION} rotation-y={CONTACT_YAW}>
        <group quaternion={LIE}>
          <RuneStone light={live} />
        </group>
        <BeaconNet light={live} up={UP} lean={CONTACT_LEAN} still={still} />
        <Glyph active={active} />
      </group>
      <Hud>
        {CONTACT_ICONS.map((icon, i) => (
          <Label key={icon.label} index={i} active={active} onPress={i === active ? open : () => select(i)} />
        ))}
        <Brackets width={labelWidth(CONTACT_ICONS[active].label)} />
      </Hud>
    </>
  )
}
