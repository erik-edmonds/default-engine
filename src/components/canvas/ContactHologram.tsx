"use client"

import { SpotLight, Text } from "@react-three/drei"
import { useFrame } from "@react-three/fiber"
import { useEffect, useMemo, useRef, useState, type RefObject } from "react"
import * as THREE from "three"

import { BeaconNet } from "@/components/models/BeaconNet"
import { RuneSpill, RuneStone } from "@/components/models/RuneStone"
import {
  CONTACT_ALIVE,
  CONTACT_DRAG,
  CONTACT_GLYPH,
  CONTACT_GRAIN_RADIUS,
  CONTACT_GRAIN_RADIUS_TOUCH,
  CONTACT_GRAINS,
  CONTACT_GRAINS_TOUCH,
  CONTACT_GROUND_NORMAL,
  CONTACT_ICONS,
  CONTACT_LEAN,
  CONTACT_LIVE_DISTANCE,
  CONTACT_POSITION,
  CONTACT_PUSH,
  CONTACT_PUSH_RADIUS,
  CONTACT_REACH,
  CONTACT_SEAM,
  CONTACT_SETTLE_MS,
  CONTACT_SPRING,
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
import { glyphPoints, type Glyph as GlyphCloud } from "@/helpers/glyphPoints"
import { prefersReducedMotion } from "@/helpers/motion"
import { stageRun } from "@/helpers/stage"
import { useCoarsePointer } from "@/helpers/useCoarsePointer"
import { useCursorHover } from "@/helpers/useCursorHover"
import { useSfx } from "@/helpers/useSfx"

/** How you reach Erik: a rune stone on the moon island with light burning
 *  out of its carvings, and an icon built of stone grains standing over it. The
 *  cursor parts the grains; they always come back. The words underneath sit
 *  in a row: the bracketed one in the middle is the link, and pressing either
 *  of the others slides the row to bring it in. On a phone a swipe across the
 *  icon or the words does the same.
 *
 *  While you are here the rest of the world goes dark and two lamps come up on
 *  it. See helpers/stage.ts.
 *
 *  LIT STONE, NOT A GLOWING CLOUD, although "hologram" suggests the second.
 *  The island has broad daylight in two of its four phases, and additive
 *  particles against a pale sky are invisible. Grains that take the scene's
 *  own light hold up in all four. */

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

/** What a disturbed grain flashes, and what lights the glyph from below: the
 *  accent, hotter. */
const EMBER = new THREE.Color("#ff8a3d")
const PALE = new THREE.Color("#eef2f3")
/** Past white, so that it is white once the scene has been tone-mapped, and
 *  carries the faintest glow. */
const BRIGHT = new THREE.Color(1.7, 1.75, 1.8)
const ACCENT = new THREE.Color("#d25a1a")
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

// --- the grains -----------------------------------------------------------

/** The cloud and its physics. A class because it is a machine with state --
 *  positions, velocities, where each grain belongs -- that advances once a
 *  frame and that React has no business knowing about. */
class GrainCloud {
  readonly geometry = new THREE.InstancedBufferGeometry()
  readonly material: THREE.MeshStandardMaterial

  private readonly count: number
  /** xyz + heat, the only thing uploaded per frame. */
  private readonly state: THREE.InstancedBufferAttribute
  private readonly velocity: Float32Array
  private readonly icons: GlyphCloud[]
  private readonly from: Float32Array
  private readonly home: Float32Array
  /** Per grain: a direction to scatter in mid-switch, and a delay. */
  private readonly chance: Float32Array
  private to: GlyphCloud
  /** 1 on the mark, 0 on the orange fill. Uploaded only while switching. */
  private readonly face: THREE.InstancedBufferAttribute
  private readonly faceFrom: Float32Array
  private progress = 1
  private readonly uniforms = {
    uSeam: { value: 0 },
    uTime: { value: 0 },
    uDrift: { value: 0 },
    uEmber: { value: EMBER },
    uAccent: { value: ACCENT },
  }

  constructor(count: number, radius: number) {
    this.count = count
    this.icons = CONTACT_ICONS.map((icon, i) =>
      glyphPoints(icon.path, icon.back, count, CONTACT_GLYPH.size, CONTACT_GLYPH.depth, 101 + i),
    )
    this.to = this.icons[0]
    this.home = this.to.points.slice()
    this.from = this.to.points.slice()
    this.faceFrom = this.to.face.slice()
    this.velocity = new Float32Array(count * 3)
    this.chance = new Float32Array(count * 4)

    const look = new Float32Array(count * 3)
    const state = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) {
      const h = (n: number) => {
        const s = Math.sin((i + 1) * n) * 43758.5453
        return s - Math.floor(s)
      }
      state.set(this.home.subarray(i * 3, i * 3 + 3), i * 4)
      look[i * 3] = radius * (0.55 + h(12.9898) ** 2 * 1.15)
      look[i * 3 + 1] = h(78.233) * Math.PI * 2
      look[i * 3 + 2] = 0.62 + h(39.425) * 0.38
      this.chance[i * 4] = h(4.1414) - 0.5
      this.chance[i * 4 + 1] = h(94.673) - 0.5
      this.chance[i * 4 + 2] = h(27.61) - 0.5
      this.chance[i * 4 + 3] = h(51.77)
    }

    // A twenty-sided chip. Round enough to be a grain, cheap enough for
    // thousands, and faceted like everything else on this island.
    const chip = new THREE.IcosahedronGeometry(1, 0)
    this.geometry.setAttribute("position", chip.getAttribute("position"))
    this.geometry.setAttribute("normal", chip.getAttribute("normal"))
    this.state = new THREE.InstancedBufferAttribute(state, 4)
    this.state.setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute("aGrain", this.state)
    this.geometry.setAttribute("aLook", new THREE.InstancedBufferAttribute(look, 3))
    this.face = new THREE.InstancedBufferAttribute(this.to.face.slice(), 1)
    this.face.setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute("aFace", this.face)
    this.geometry.instanceCount = count

    this.material = new THREE.MeshStandardMaterial({ color: "#b4b7b6", roughness: 0.95, flatShading: true })
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          attribute vec4 aGrain;
          attribute vec3 aLook;
          attribute float aFace;
          uniform float uTime;
          uniform float uDrift;
          varying float vFace;
          varying float vHeat;
          varying float vShade;
          varying float vLow;`,
        )
        .replace(
          "#include <begin_vertex>",
          // Each chip gets its own angle, or the light would catch every one
          // of them on the same facet at once, and turns at its own pace.
          //
          // The drift is added here, on top of wherever the physics has put
          // the grain, so a grain the cursor has pushed is still alive. It is
          // three crossed swirls, one per axis, each bent by another: grains
          // near each other move together, and the surface crawls.
          `float roll = aLook.y + uTime * (aLook.z - 0.8) * 5.0;
          float gc = cos(roll), gs = sin(roll);
          vec3 g = aGrain.xyz;
          vec3 drift = vec3(
            sin(g.y * 8.0 + uTime + 2.0 * sin(g.z * 6.0 - uTime * 0.7)),
            sin(g.z * 8.0 + uTime * 0.9 + 2.0 * sin(g.x * 6.0 + uTime * 0.6)),
            sin(g.x * 8.0 - uTime * 1.1 + 2.0 * sin(g.y * 6.0 - uTime * 0.8)));
          drift += 0.5 * vec3(sin(uTime * 2.1 + aLook.y * 7.0), cos(uTime * 1.7 + aLook.y * 11.0), sin(uTime * 1.9 + aLook.y * 5.0));
          vec3 chip = position;
          chip.xz = mat2(gc, gs, -gs, gc) * chip.xz;
          chip.xy = mat2(gc, gs, -gs, gc) * chip.xy;
          vec3 transformed = chip * aLook.x * (1.0 + aGrain.w * 0.25) + g + drift * vec3(1.0, 1.0, 0.35) * uDrift;
          vHeat = aGrain.w;
          vShade = aLook.z;
          vFace = aFace;
          vLow = exp(-(aGrain.y + ${(CONTACT_GLYPH.size / 2).toFixed(3)}) * 2.6);`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uSeam;
          uniform vec3 uEmber;
          uniform vec3 uAccent;
          varying float vFace;
          varying float vHeat;
          varying float vShade;
          varying float vLow;`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          diffuseColor.rgb = mix(mix(uAccent, diffuseColor.rgb, vFace) * vShade, uEmber, vHeat * 0.85);`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          // The orange carries a little light of its own, so it stays the
          // accent in shadow instead of going brown. The stone below warms
          // the underside, and a floor keeps the mark legible at night.
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += uEmber * vHeat * 0.4;
          totalEmissiveRadiance += uAccent * (1.0 - vFace) * 0.45 * vShade;
          totalEmissiveRadiance += (vec3(0.06) + uEmber * vLow * uSeam * 0.5) * vShade;`,
        )
    }
  }

  show(index: number) {
    const next = this.icons[index]
    if (!next || next === this.to) return
    this.from.set(this.home)
    this.faceFrom.set(this.face.array as Float32Array)
    this.to = next
    this.progress = 0
  }

  /** `ray` is in the cloud's own turning frame, or null for no cursor. */
  step(dt: number, time: number, seam: number, ray: THREE.Ray | null, still: boolean) {
    this.uniforms.uSeam.value = seam
    this.uniforms.uTime.value = time * CONTACT_ALIVE.speed
    this.uniforms.uDrift.value = still ? 0 : CONTACT_ALIVE.drift
    const { count, home, from, velocity, chance, faceFrom } = this
    const { points: to, face: faceTo } = this.to
    const face = this.face.array as Float32Array
    const grain = this.state.array as Float32Array

    const switching = this.progress < 1
    if (switching) this.progress = Math.min(1, this.progress + dt / (still ? 0.25 : CONTACT_SWITCH_SECONDS))
    const p = this.progress

    const drag = Math.exp(-CONTACT_DRAG * dt)
    const cool = Math.exp(-3.2 * dt)
    const reach2 = CONTACT_PUSH_RADIUS * CONTACT_PUSH_RADIUS

    for (let i = 0; i < count; i++) {
      const a = i * 3
      const g = i * 4
      if (switching) {
        // Staggered, so the shape comes apart rather than sliding across.
        const s = chance[g + 3] * 0.4
        const t = Math.min(1, Math.max(0, (p - s) / 0.6))
        const e = t * t * (3 - 2 * t)
        face[i] = faceFrom[i] + (faceTo[i] - faceFrom[i]) * e
        const loose = still ? 0 : Math.sin(e * Math.PI) * 0.75
        home[a] = from[a] + (to[a] - from[a]) * e + chance[g] * loose
        home[a + 1] = from[a + 1] + (to[a + 1] - from[a + 1]) * e + chance[g + 1] * loose
        home[a + 2] = from[a + 2] + (to[a + 2] - from[a + 2]) * e + chance[g + 2] * loose
      }

      let x = grain[g]
      let y = grain[g + 1]
      let z = grain[g + 2]

      // Patches that wander over the shape. Inside one the spring lets go and
      // the grains fall behind the turn, sag and churn; when it moves on they
      // are pulled back. One grain in eight or so at any time.
      let spring = CONTACT_SPRING
      let w = 0
      if (!still) {
        const hx = home[a]
        const hy = home[a + 1]
        const hz = home[a + 2]
        w =
          Math.sin(hx * 3.1 + time * 0.8 + Math.sin(hy * 2.3 - time * 0.55) * 1.2) *
          Math.sin(hy * 2.9 - time * 0.7 + hz * 4 + Math.sin(hx * 1.9 + time * 0.45))
        w = w > 0.55 ? ((w - 0.55) / 0.45) * (0.35 + chance[g + 3] * 0.9) * CONTACT_ALIVE.loose : 0
        spring *= 1 - 0.7 * Math.min(1, w)
      }
      let fx = (home[a] - x) * spring
      let fy = (home[a + 1] - y) * spring
      let fz = (home[a + 2] - z) * spring
      if (w > 0) {
        const churn = time * 2.4 + chance[g + 3] * 19
        fx += w * (-z * 2.6 + Math.sin(churn + y * 5) * 1.7)
        fy += w * (Math.sin(churn * 0.8 + x * 5) * 1.6 - 0.8)
        fz += w * (x * 2.6 + Math.cos(churn * 1.1 + y * 4) * 1.7)
      }

      let heat = grain[g + 3] * cool
      if (ray) {
        // Away from the LINE of sight, not from a point on it, so the hole
        // goes all the way through and you can see sky in it.
        const ox = x - ray.origin.x
        const oy = y - ray.origin.y
        const oz = z - ray.origin.z
        const along = ox * ray.direction.x + oy * ray.direction.y + oz * ray.direction.z
        const px = ox - ray.direction.x * along
        const py = oy - ray.direction.y * along
        const pz = oz - ray.direction.z * along
        const d2 = px * px + py * py + pz * pz
        if (d2 < reach2) {
          const d = Math.sqrt(d2) + 1e-4
          const f = 1 - d / CONTACT_PUSH_RADIUS
          const push = (f * f * CONTACT_PUSH) / d
          fx += px * push
          fy += py * push
          fz += pz * push
          if (f > heat) heat = f
        }
      }

      velocity[a] = (velocity[a] + fx * dt) * drag
      velocity[a + 1] = (velocity[a + 1] + fy * dt) * drag
      velocity[a + 2] = (velocity[a + 2] + fz * dt) * drag
      x += velocity[a] * dt
      y += velocity[a + 1] * dt
      z += velocity[a + 2] * dt
      grain[g] = x
      grain[g + 1] = y
      grain[g + 2] = z
      grain[g + 3] = heat
    }
    this.state.needsUpdate = true
    if (switching) this.face.needsUpdate = true
  }

  dispose() {
    this.geometry.dispose()
    this.material.dispose()
  }
}

function Glyph({ active }: { active: number }) {
  const coarse = useCoarsePointer()
  const turn = useRef<THREE.Group>(null)
  const cloud = useMemo(
    () =>
      coarse
        ? new GrainCloud(CONTACT_GRAINS_TOUCH, CONTACT_GRAIN_RADIUS_TOUCH)
        : new GrainCloud(CONTACT_GRAINS, CONTACT_GRAIN_RADIUS),
    [coarse],
  )
  const still = useMemo(() => prefersReducedMotion(), [])
  useEffect(() => () => cloud.dispose(), [cloud])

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
    cloud.show(active)
  }, [active, cloud, still])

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
    const time = state.clock.elapsedTime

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
    cloud.step(delta, time, live.seam, pointing ? LOCAL_RAY : null, still)
  })

  return (
    <group ref={turn} position={OVERHEAD}>
      {/* Never culled: the bounds three would compute are those of one chip
          at the origin. */}
      <mesh geometry={cloud.geometry} material={cloud.material} frustumCulled={false} />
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
