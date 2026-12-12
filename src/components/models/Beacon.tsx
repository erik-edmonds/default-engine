"use client"

import { MeshDistortMaterial } from "@react-three/drei"
import { useFrame } from "@react-three/fiber"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import * as THREE from "three"

import {
  MAGNETIC_RADIUS,
  MAGNETIC_SNAP_RADIUS,
  activateTarget,
  registerMagneticTarget,
  type MagneticTarget,
} from "@/helpers/cursor"
import { lensLive } from "@/helpers/lensPanel"
import { opticsRun } from "@/helpers/optics"
import { useCursorHover } from "@/helpers/useCursorHover"
import { useSfx } from "@/helpers/useSfx"

/** The glowing sphere on the pier, and the thing that will house the AI.
 *
 *  NO TRANSFORM OF ITS OWN. Hologram wraps this in a group and that group
 *  carries position and scale, so BeaconCompanion has one node to fly and this
 *  file stays about what the beacon IS rather than where it is. */
type BeaconProps = {
  /** Where a click goes when the call site has nothing better. Kept for
   *  /Blob, which renders a Hologram with no behaviour attached. */
  route?: string
  /** What a click actually does. Given one, `route` is never read.
   *
   *  Behaviour belongs at the call site for the same reason position does:
   *  Scene.tsx fires the optics run, /Blob pushes a route, and neither has to
   *  know about the other. */
  onActivate?: () => void
}

/** Weak on purpose. The beacon is a large, close target that the pointer
 *  reaches easily, and a full-strength magnet on something this big drags the
 *  cursor off the hotspot rings behind it. */
const BEACON_MAGNETIC_STRENGTH = 0.7

/** THE ORB'S FOUR STATES, in the order they are checked.
 *
 *  State beats hover, deliberately. Orange is the "you can click this"
 *  signal, and the moment the panel is open or she is composing, clicking is
 *  no longer the thing the orb is telling you about -- so orange only ever
 *  means clickable, and never competes with what she is actually doing.
 *
 *  Idle is the same blue as OPTICS_WAVE_COLOR and the pedestal's panels; it
 *  is spelled out here rather than imported because this file is also mounted
 *  by /Blob, which has no optics run behind it. */
const IDLE_COLOR = new THREE.Color("#1fb2f5")
const HOVER_COLOR = new THREE.Color("#ff7d1c")
/** The panel is open. */
const ACTIVE_COLOR = new THREE.Color("#f50cf5")
/** An answer is streaming. */
const BUSY_COLOR = new THREE.Color("#fc1912")

/** How fast the orb crosses between two of them. Big enough that a state
 *  change reads as immediate, small enough that it reads as a light changing
 *  rather than a value being assigned. */
const COLOR_LAMBDA = 9

/** Scratch, at module scope. A Color allocated per frame is exactly what the
 *  immutability lint in this project exists to catch, and 60 of them a second
 *  is 60 of them a second. */
const WANT = new THREE.Color()

/** How much bigger than the orb its halo is. */
const HALO_SCALE = 1.75

/** The air around her lit up.
 *
 *  The glow used to come from bloom alone, and bloom only takes what is past
 *  white -- at Low quality and on a phone that is very little, and she read as
 *  a plain ball. A shell drawn from inside, added on top of what is behind it,
 *  brightest where it hugs the orb and gone by its own edge, is there whatever
 *  the post chain is doing. */
function haloMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(IDLE_COLOR) }, uStrength: { value: 1.5 } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        // Seen from inside, so the normal points away: facing is how squarely
        // this bit of the shell is behind the orb, 1 in the middle, 0 at its rim.
        float facing = clamp(dot(-vNormal, vView), 0.0, 1.0);
        // The orb covers the middle; what shows is the ring round it, fading
        // out toward the shell's own edge.
        float glow = pow(facing, 1.7) * uStrength;
        // Deeper than the orb's own colour, so the air round her reads as blue
        // light and not as a white haze.
        gl_FragColor = vec4(uColor * uColor * 1.6 * glow, glow);
      }`,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  })
}

export function Beacon({ route = "/", onActivate }: BeaconProps) {
  const router = useRouter()
  const mesh = useRef<THREE.Mesh>(null)
  // Typed off the component rather than as MeshStandardMaterial: drei's
  // MeshDistortMaterial is its own impl class (it carries the distortion
  // uniforms), and the two are not assignable.
  const material = useRef<React.ComponentRef<typeof MeshDistortMaterial>>(null)
  const play = useSfx()
  const halo = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>(null)
  const [haloShader] = useState(haloMaterial)
  useEffect(() => () => haloShader.dispose(), [haloShader])

  const [pointerOver, setPointerOver] = useState(false)
  const [magnetHeld, setMagnetHeld] = useState(false)
  // TWO WAYS TO BE HOVERED, unioned, for the reason CameraHotspot.tsx:104-122
  // sets out: r3f's raycast is exact but CameraLook's parallax carries a
  // target away from where you aimed, so the magnet's 62px lock is usually
  // what actually fires.
  const hovered = pointerOver || magnetHeld

  // Replaces drei's useCursor, which this file was the last holdout for.
  // drei's writes document.body.style.cursor, which is invisible here (the
  // scene draws its own cursor) and actively harmful (an inline style on
  // <body> beats the rule that hides the native one).
  useCursorHover(hovered, "interactive")

  // Publish it for the lure ring on the pier, which lives in a frame callback
  // and tightens under the cursor. An effect rather than a write during
  // render: this is state crossing out of React, and writing it while
  // rendering is the "cannot modify during render" rule the compiler lint
  // enforces elsewhere in this project.
  useEffect(() => {
    opticsRun.hovered = hovered
    return () => {
      opticsRun.hovered = false
    }
  }, [hovered])

  // THE COLOUR IS WRITTEN HERE, NOT IN THE JSX BELOW.
  //
  // It used to be `hovered ? HOVER : IDLE` on the material props, which had
  // two problems. It could only say one thing, and it said it through React:
  // `lensLive.thinking` changes with every streamed chunk, so reading the
  // panel's state through a hook would re-render this component -- and the
  // distort material under it -- a few times a second for the length of an
  // answer.
  //
  // Three module-level flags and one lerp instead. Nothing subscribes,
  // nothing re-renders, and the crossing is damped so a state change reads as
  // the light in the orb turning over rather than a value being swapped.
  useFrame((_, delta) => {
    const mat = material.current
    if (!mat) return
    // ON TOP OF EVERYTHING once it is on the screen with you. Drawn last and
    // without the depth test, so a tree or a cliff the camera passes cannot
    // cut into it. Transparent so that it goes in the pass after the clouds
    // too, which are themselves see-through. Swapped only on the change: the
    // switch to transparent means a different program.
    const front = opticsRun.front
    if (mat.depthTest === front) {
      mat.depthTest = !front
      mat.transparent = front
      mat.needsUpdate = true
      if (mesh.current) mesh.current.renderOrder = front ? 1000 : 0
      // Under the orb in the order, so the orb is laid over its own glow.
      if (halo.current) {
        halo.current.material.depthTest = !front
        halo.current.material.needsUpdate = true
        halo.current.renderOrder = front ? 999 : 0
      }
    }
    if (lensLive.thinking) WANT.copy(BUSY_COLOR)
    else if (lensLive.open) WANT.copy(ACTIVE_COLOR)
    else if (opticsRun.hovered) WANT.copy(HOVER_COLOR)
    else WANT.copy(IDLE_COLOR)
    // The exponential form THREE.MathUtils.damp uses, spelled out because
    // damp itself takes a number and this is a Color. Frame-rate independent:
    // the same wall-clock crossing at 30fps and at 120.
    const t = 1 - Math.exp(-COLOR_LAMBDA * delta)
    mat.color.lerp(WANT, t)
    mat.emissive.lerp(WANT, t)
    halo.current?.material.uniforms.uColor.value.copy(mat.emissive)
  })

  /** The registered target, kept so the JSX click can route through it. */
  const magnet = useRef<MagneticTarget | null>(null)

  useEffect(() => {
    const object = mesh.current
    if (!object) return
    const target: MagneticTarget = {
      object,
      type: "interactive",
      strength: BEACON_MAGNETIC_STRENGTH,
      radius: MAGNETIC_RADIUS,
      snapRadius: MAGNETIC_SNAP_RADIUS,
      isEnabled: () => true,
      // The orb opens the lens panel, and that panel suppresses scene input
      // while it is up -- so without this the orb goes inert the instant it
      // has done its job and cannot close what it opened. See the flag's own
      // comment in helpers/cursor.ts for why it is this narrow.
      survivesSuppression: true,
      // The click sound lives HERE, not in the JSX handler, so an assisted
      // click sounds identical to a direct one -- CameraHotspot.tsx:158-176
      // records why the two drifting apart was worth fixing.
      activate: () => {
        play("click")
        if (onActivate) onActivate()
        else router.push(route)
      },
      onLockChange: setMagnetHeld,
    }
    magnet.current = target
    const unregister = registerMagneticTarget(target)
    return () => {
      magnet.current = null
      unregister()
    }
    // Re-registered when any of these change rather than read through a ref
    // written during render. The churn is nil in practice: `play` changes only
    // when sound is switched on, and the call sites pass module-level
    // handlers, so these identities are stable for the session.
  }, [play, onActivate, route, router])

  return (
    <>
    <mesh
      ref={mesh}
      onClick={(event) => {
        event.stopPropagation()
        // Routed THROUGH the registry rather than calling the handler
        // directly, so a direct click and an assisted one share the single
        // ACTIVATE_DEBOUNCE_MS window and a click that lands both ways fires
        // once. The fallback covers the frame before registration completes.
        const target = magnet.current
        if (target) activateTarget(target)
        else {
          play("click")
          if (onActivate) onActivate()
          else router.push(route)
        }
      }}
      onPointerOver={() => setPointerOver(true)}
      onPointerOut={() => setPointerOver(false)}
    >
      <sphereGeometry args={[1, 64, 64]} />
      {/* `color` and `emissive` are the FIRST-FRAME values only -- the frame
          callback above owns them from then on. React must not keep writing
          them every render, or the two fight and the damp never arrives. */}
      <MeshDistortMaterial
        ref={material}
        roughness={0.5}
        speed={5}
        color={IDLE_COLOR}
        emissive={IDLE_COLOR}
        // Brighter than before but short of white: pushed far enough for bloom
        // to take the core, she burned out to a flat pale disc. The halo is
        // what glows now.
        emissiveIntensity={1.5}
        toneMapped={false}
      />
    </mesh>
    {/* Not a child of the orb: nothing about the glow should be clickable, and
        r3f raycasts children with their parent. */}
    <mesh ref={halo} scale={HALO_SCALE} material={haloShader} raycast={() => null}>
      <sphereGeometry args={[1, 32, 24]} />
    </mesh>
    </>
  )
}
