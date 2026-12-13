"use client"

import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from "react"
import * as THREE from "three"
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import { Stars } from "@react-three/drei"
import { useGLTF } from "@/helpers/useGLTF"
import { PRESETS, type TimeOfDay } from "@/components/canvas/environmentPresets"
import {
  ARC_RADIUS,
  MOON_DISC_SCALE,
  MOON_FACE_CORRECTION,
  SUN_DISC_SCALE,
  SUN_FACE_CORRECTION,
  skyFragmentShader,
  skyVertexShader,
} from "@/components/canvas/Environment"
import { Aurora } from "@/components/canvas/Aurora"
import { Sun } from "@/components/models/Sun"
import { Moon } from "@/components/models/Moon"
import { Plane } from "@/components/models/Plane"
import { UFO } from "@/components/models/UFO"
import { ShootingStar } from "@/components/canvas/ShootingStar"
import { prefersReducedMotion } from "@/helpers/motion"
import { ISLAND_FOV_Y, ISLAND_FOV_Y_PORTRAIT } from "@/config/camera"
import { warmupTrial } from "@/helpers/warmupTrial"

// THE LOADING SCREEN'S WORLD: high above a sea of the island's own clouds,
// under the sky the island has right now. The sun (the moon at night) climbs
// out of the cloud sea as the island loads, so the light coming up over the
// clouds is the progress bar. Enter dives the camera into the clouds; the
// island takes over under a veil of cloud colour (see LoadingScreen).
//
// Its own small canvas, not part of the island's. The island's scene is hidden
// until its programs are compiled (SceneWarmup) and its frames belong to the
// composer, so there is nothing to draw this into until the very moment it
// stops being needed. Two canvases cannot drift apart here the way the old
// LiDAR title screen did, because they are never on screen together: the
// change from one to the other happens under a full veil.
//
// Everything it draws comes from the island: the cloud model, the sun and moon
// discs, the sky shader, the aurora and the four phases' colours. None of it
// is a lookalike.

/** What LoadingScreen drives, written from outside React's render. Module
 *  level, like cameraBase and pointerState: it is read in the frame loop and
 *  written from gsap and event handlers, and there is one loading screen. */
export interface BootRig {
  /** Smoothed load progress, 0..100. */
  progress: number
  /** The dive into the clouds, 0..1, eased by the caller. */
  dive: number
  /** The pointer, -1..1 across the window, for a slight drift of the view. */
  pointerX: number
  pointerY: number
}
export const bootRig: BootRig = { progress: 0, dive: 0, pointerX: 0, pointerY: 0 }

/** The colour of the inside of a cloud, per phase: what the dive ends in, and
 *  the veil the island appears from behind. */
export const BOOT_VEIL: Record<TimeOfDay, string> = {
  dawn: "#f3d9d6",
  day: "#eef3f8",
  evening: "#f1c7ab",
  night: "#1f2b45",
}

const CAMERA_HEIGHT = 9
/** Looking a little down, so the cloud sea fills the lower half of the frame. */
const CAMERA_PITCH = -0.1
/** How far the view drifts with the pointer, in radians. */
const LOOK_YAW = 0.035
const LOOK_PITCH = 0.02

/** The cloud sea: heaps of the island's cloud, three to five puffs each,
 *  packed so they overlap, over a field wider and deeper than anything the
 *  camera can see, drifting towards it. Packed and heaped rather than one
 *  puff to a place: single puffs on a floor read as floes on ice. */
const FIELD_WIDTH = 280
/** The field fans out with distance, the shape of the view: half as wide as
 *  FAN_NEAR at the camera, growing by FAN_GROWTH per unit out. So a heap
 *  keeps its bearing as it drifts in, and the near field, where the camera
 *  sees least ground, is as full as the far. */
const FAN_NEAR = 34
const FAN_GROWTH = 0.85
const FIELD_NEAR = 22
const FIELD_FAR = -240
const HEAP_COUNT = 200
const HEAP_COUNT_TOUCH = 110
const HEAP_SCALE: [number, number] = [2.2, 4]
/** The model's dome is along its +z, for the island, which sees its clouds
 *  side on. Seen from above they are turned dome up, and a little flattened
 *  so the sea reads as a layer. */
const CLOUD_UPRIGHT = -Math.PI / 2
const CLOUD_SQUASH = 0.7
/** The floor under the heaps: rolling, faceted like the puffs, and in the
 *  shade at the foot of the depth band below, so the gaps read as deeper
 *  cloud rather than a surface. Its relief repeats every FLOOR_PERIOD units
 *  of depth, which lets it drift with the puffs and wrap without a seam. */
const FLOOR_Y = -2.6
const FLOOR_CELL = 6
const FLOOR_PERIOD = FLOOR_CELL * 4
const FLOOR_RELIEF = 0.8
const DRIFT_SPEED = 1.6
/** Depth shading: a cloud sea is bright on its tops and shadowed down in
 *  its valleys. Below DEPTH_TOP every surface is tinted toward the phase's
 *  shade, fully by DEPTH_BASE; multiplied, so the light on each facet still
 *  shows and the floor keeps its relief. */
const DEPTH_TOP = 1.4
const DEPTH_BASE = -3
const SHADE: Record<TimeOfDay, string> = {
  dawn: "#b38f9f",
  day: "#9cb0cf",
  evening: "#906f8e",
  night: "#5a6a96",
}

const FOG_NEAR = 30
const FOG_FAR = 215

/** Where the disc sits: far enough to be behind every cloud, at the same
 *  apparent size as over the island, times BODY_SIZE. */
const BODY_DISTANCE = 500
const BODY_SIZE = 0.62
/** Elevation, in radians, the disc climbs from (hidden in the clouds) and to
 *  (per phase, roughly where the island's own sun or moon sits). */
const BODY_START = -0.24
const BODY_END: Record<TimeOfDay, number> = { dawn: 0.1, day: 0.2, evening: 0.09, night: 0.17 }

/** How the dive moves the camera. */
const DIVE_DROP = CAMERA_HEIGHT + 1.5
const DIVE_FORWARD = 18
const DIVE_PITCH = 0.75

/** Seconds between shooting stars at evening: rarer than at night. */
const EVENING_STAR_GAP = [9, 15] as const

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 0..1, how far the disc has come up. Shared by the lights and the sky. */
function riseOf(progress: number) {
  return smooth(0, 100, progress)
}

interface CloudSlot {
  /** Bearing across the fan, -1..1, and the heap's own centre in depth. */
  u: number
  z: number
  /** This puff's place in its heap, in world units. */
  dx: number
  dz: number
  y: number
  scale: number
  turn: number
  bob: number
}

function layCloudSea(heaps: number): CloudSlot[] {
  const random = mulberry32(0xc10d)
  const depth = FIELD_NEAR - FIELD_FAR
  const columns = Math.round(Math.sqrt((heaps * FIELD_WIDTH) / depth))
  const rows = Math.ceil(heaps / columns)
  const cellX = FIELD_WIDTH / columns
  const cellZ = depth / rows
  const slots: CloudSlot[] = []
  let made = 0
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns && made < heaps; c++, made++) {
      const u = -1 + ((c + 0.1 + random() * 0.8) * cellX * 2) / FIELD_WIDTH
      const z = FIELD_FAR + (r + 0.1 + random() * 0.8) * cellZ
      const size = HEAP_SCALE[0] + random() * (HEAP_SCALE[1] - HEAP_SCALE[0])
      const puffs = 3 + Math.floor(random() * 3)
      for (let p = 0; p < puffs; p++) {
        // The first is the crown: biggest and highest. The rest crowd round
        // it, lower and smaller, so the heap has a shoulder on every side.
        const crown = p === 0
        const angle = random() * Math.PI * 2
        const reach = crown ? 0 : size * (0.7 + random() * 0.8)
        slots.push({
          u,
          z,
          dx: Math.cos(angle) * reach,
          dz: Math.sin(angle) * reach * 0.8,
          y: crown ? -1.3 + random() * 0.8 : -2.3 + random() * 0.8,
          scale: size * (crown ? 1 : 0.5 + random() * 0.35),
          turn: random() * Math.PI * 2,
          bob: random() * 100,
        })
      }
    }
  }
  return slots
}

function useCloudFloor() {
  const geometry = useMemo(() => {
    const width = FIELD_WIDTH * 1.6
    const depth = FIELD_NEAR - FIELD_FAR + FLOOR_PERIOD
    const columns = Math.round(width / FLOOR_CELL)
    const rows = Math.round(depth / FLOOR_CELL)
    const plane = new THREE.PlaneGeometry(width, depth, columns, rows)
    plane.rotateX(-Math.PI / 2)
    const random = mulberry32(0xf100)
    const periodRows = FLOOR_PERIOD / FLOOR_CELL
    const relief: number[] = []
    for (let i = 0; i < (columns + 1) * periodRows; i++) relief.push((random() - 0.5) * 2 * FLOOR_RELIEF)
    const position = plane.attributes.position
    for (let i = 0; i < position.count; i++) {
      const column = i % (columns + 1)
      const row = Math.floor(i / (columns + 1)) % periodRows
      position.setY(i, relief[row * (columns + 1) + column])
    }
    const faceted = plane.toNonIndexed()
    plane.dispose()
    faceted.computeVertexNormals()
    return faceted
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

/** The island's cloud material with the depth shading added: a copy, so the island's
 *  own clouds are untouched. */
function useDepthMaterial(base: THREE.MeshStandardMaterial) {
  const shade = useMemo(() => ({ value: new THREE.Color() }), [])
  const material = useMemo(() => {
    const m = base.clone()
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uShade = shade
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vDepthY;")
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          vec4 depthAt = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            depthAt = instanceMatrix * depthAt;
          #endif
          vDepthY = (modelMatrix * depthAt).y;`,
        )
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vDepthY;\nuniform vec3 uShade;")
        .replace(
          "#include <tonemapping_fragment>",
          `gl_FragColor.rgb *= mix(uShade, vec3(1.0), smoothstep(${DEPTH_BASE.toFixed(2)}, ${DEPTH_TOP.toFixed(2)}, vDepthY));
          #include <tonemapping_fragment>`,
        )
    }
    m.customProgramCacheKey = () => "boot-depth"
    return m
  }, [base, shade])
  useEffect(() => () => material.dispose(), [material])
  return { material, shade }
}

function CloudSea({ coarse, phase }: { coarse: boolean; phase: TimeOfDay }) {
  const { nodes, materials } = useGLTF("/models/cloud.glb")
  const slots = useMemo(() => layCloudSea(coarse ? HEAP_COUNT_TOUCH : HEAP_COUNT), [coarse])
  const mesh = useRef<THREE.InstancedMesh>(null)
  const floor = useRef<THREE.Mesh>(null)
  const floorGeometry = useCloudFloor()
  const { material, shade } = useDepthMaterial(materials.CloudMaterial)
  const scratch = useMemo(() => new THREE.Object3D(), [])

  useFrame((state) => {
    const m = mesh.current
    if (!m) return
    const t = state.clock.elapsedTime
    const depth = FIELD_NEAR - FIELD_FAR
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i]
      // Wrapped at the far end, which the fog has taken entirely.
      const z = FIELD_FAR + ((((s.z - FIELD_FAR + t * DRIFT_SPEED) % depth) + depth) % depth)
      const half = FAN_NEAR / 2 + FAN_GROWTH * Math.max(0, -z)
      scratch.position.set(s.u * half + s.dx, s.y + Math.sin(t / 1.5 + s.bob) * 0.2, z + s.dz)
      scratch.rotation.set(CLOUD_UPRIGHT, s.turn, 0, "YXZ")
      // Local axes: the model's z is the one turned upright.
      scratch.scale.set(s.scale, s.scale, s.scale * CLOUD_SQUASH)
      scratch.updateMatrix()
      m.setMatrixAt(i, scratch.matrix)
    }
    m.instanceMatrix.needsUpdate = true
    if (floor.current) floor.current.position.z = (FIELD_NEAR + FIELD_FAR) / 2 - FLOOR_PERIOD / 2 + ((t * DRIFT_SPEED) % FLOOR_PERIOD)
    shade.value.set(SHADE[phase])
  })

  // dispose={null}: the geometry is the island's own, out of the shared
  // loader cache, and the island still needs it after this goes.
  return (
    <>
      <instancedMesh
        ref={mesh}
        args={[nodes.Cloud_0.geometry, material, slots.length]}
        frustumCulled={false}
        dispose={null}
      />
      <mesh ref={floor} geometry={floorGeometry} material={material} position-y={FLOOR_Y} frustumCulled={false} dispose={null} />
    </>
  )
}

/** Tells the loading screen once the clouds and the sun or moon have been
 *  drawn, so it can fade them in rather than pop them. Frame two: the first
 *  frame callback runs before the first draw. */
function FirstFrame({ onDrawn }: { onDrawn: () => void }) {
  const frames = useRef(0)
  useFrame(() => {
    if (++frames.current === 2) onDrawn()
  })
  return null
}

/** Your plane, crossing the sky high over the clouds on a shallow arc, then
 *  back the other way after a pause. Small: found, not featured. */
const PLANE_CROSSING = 35
const PLANE_SCALE = 2.7
/** The model's nose, as a turn about the vertical from +z. */
const PLANE_NOSE = 0
/** How far it flies out past the edge of the picture before it turns back,
 *  in world units at its own distance: its own size, and the little the
 *  camera turns after the pointer. */
const PLANE_MARGIN = 12
/** It waits off screen until the page has finished loading AND this many
 *  frames in a row have come in on time. On a first visit the island is still
 *  being parsed and compiled behind the loading screen, and every stall that
 *  makes stopped the plane dead and jumped it on: on the live site, half a
 *  second at a time. Clouds that move that slowly hide it; a plane does not. */
const PLANE_STEADY_FRAMES = 30
/** Late enough to be a stall: the ones on the live site ran from 67 ms to
 *  730. A device that only manages 30 frames a second is under it. */
const PLANE_LATE_FRAME = 1 / 20
/** If it never settles, it flies anyway, this long after loading has
 *  finished: a little jitter is better than no plane. */
const PLANE_GIVE_UP = 6

function BootPlane({ portrait }: { portrait: boolean }) {
  const group = useRef<THREE.Group>(null)
  const flight = useRef({ t: 0, dir: 1, wait: 0, started: false, steady: 0, loaded: 0 })
  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    const f = flight.current
    const camera = state.camera as THREE.PerspectiveCamera
    // Where the edge of the picture is at the plane's distance, and so where
    // its run has to start and end to be out of sight at both.
    const edge = 120 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect + PLANE_MARGIN
    const half = Math.max(portrait ? 48 : 105, edge)
    if (!f.started) {
      g.visible = false
      f.steady = delta < PLANE_LATE_FRAME ? f.steady + 1 : 0
      if (bootRig.progress < 99.5) return
      f.loaded += Math.min(delta, 0.1)
      if (f.steady < PLANE_STEADY_FRAMES && f.loaded < PLANE_GIVE_UP) return
      // In from just past the left edge, not from wherever the run would
      // have got to by now.
      f.started = true
      f.t = (half - edge) / (2 * half)
    }
    const dt = Math.min(delta, 0.1)
    if (f.wait > 0) {
      f.wait -= dt
      g.visible = false
      return
    }
    f.t += dt / PLANE_CROSSING
    if (f.t >= 1) {
      f.t = 0
      f.dir *= -1
      f.wait = 4 + Math.random() * 4
      g.visible = false
      return
    }
    g.visible = true
    const u = f.dir > 0 ? f.t : 1 - f.t
    const arc = Math.sin(u * Math.PI)
    g.position.set(THREE.MathUtils.lerp(-half, half, u), CAMERA_HEIGHT + 13 + arc * 3, -120 + arc * 18)
    // Heading along the path, banked a little into the arc.
    const dx = 2 * half * f.dir
    const dz = 18 * Math.PI * Math.cos(u * Math.PI) * f.dir
    g.rotation.set(0, Math.atan2(dx, dz) + PLANE_NOSE, -0.12 * f.dir * Math.cos(u * Math.PI))
  })
  return (
    <group ref={group} rotation-order="YXZ" visible={false}>
      <Plane scale={PLANE_SCALE} />
    </group>
  )
}

/** Your UFO at night, off to the left of the moon: drifting, bobbing, and now
 *  and then darting somewhere new and settling there. */
/** Big enough to be found against the night without hunting for it. */
const UFO_SCALE = 13.5
const UFO_LIGHT = 160

function BootUFO({ portrait }: { portrait: boolean }) {
  const group = useRef<THREE.Group>(null)
  const hover = useRef({ x: 0, y: 0, toX: 0, toY: 0, next: 4 })
  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    const h = hover.current
    const t = state.clock.elapsedTime
    const dt = Math.min(delta, 0.1)
    h.next -= dt
    if (h.next <= 0) {
      h.toX = (Math.random() - 0.5) * (portrait ? 8 : 20)
      h.toY = (Math.random() - 0.5) * 5
      h.next = 6 + Math.random() * 4
    }
    const dart = 1 - Math.exp(-dt * 3.5)
    h.x += (h.toX - h.x) * dart
    h.y += (h.toY - h.y) * dart
    const baseX = portrait ? -10 : -30
    g.position.set(baseX + h.x + Math.sin(t * 0.3) * 2, CAMERA_HEIGHT + 12 + h.y + Math.sin(t * 1.1) * 0.5, -88)
  })
  return (
    <group ref={group}>
      <UFO scale={UFO_SCALE} />
      {/* Lights the hull from the camera's side, or it is a black shape on a
          black sky. A light, not a glow: nothing of it shows but the UFO.
          Its reach stops short of the cloud tops below. */}
      <pointLight position={[0, UFO_SCALE * 0.9, UFO_SCALE * 0.8]} intensity={UFO_LIGHT} distance={UFO_SCALE * 1.25} decay={2} color="#cfe0ff" />
    </group>
  )
}

/** A soft glow behind the disc, standing in for the island's bloom. */
function useGlowTexture() {
  const texture = useMemo(() => {
    const size = 128
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = size
    const ctx = canvas.getContext("2d")!
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, "rgba(255,255,255,1)")
    g.addColorStop(0.25, "rgba(255,255,255,0.45)")
    g.addColorStop(1, "rgba(255,255,255,0)")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

function Body({ phase, portrait }: { phase: TimeOfDay; portrait: boolean }) {
  const night = phase === "night"
  const group = useRef<THREE.Group>(null)
  const material = useRef<THREE.MeshBasicMaterial>(null)
  const glow = useGlowTexture()
  const scale = (night ? MOON_DISC_SCALE : SUN_DISC_SCALE) * (BODY_DISTANCE / ARC_RADIUS) * BODY_SIZE
  // The disc's radius in world units, for the glow: the sun model is 1.74
  // across its radius, the moon 37.
  const radius = scale * (night ? 37 : 1.74)

  useFrame((state) => {
    const g = group.current
    if (!g) return
    const elevation = THREE.MathUtils.lerp(BODY_START, BODY_END[phase], smooth(0, 100, bootRig.progress))
    const yaw = portrait ? 0.07 : 0.26
    g.position.set(
      Math.sin(yaw) * Math.cos(elevation) * BODY_DISTANCE,
      CAMERA_HEIGHT + Math.sin(elevation) * BODY_DISTANCE,
      -Math.cos(yaw) * Math.cos(elevation) * BODY_DISTANCE,
    )
    g.lookAt(state.camera.position)
  })

  return (
    // Drawn after the stars, so they never show through the disc.
    <group ref={group} renderOrder={10}>
      <sprite scale={radius * (night ? 5 : 6)} renderOrder={9}>
        <spriteMaterial
          map={glow}
          color={night ? "#cfdcff" : "#ffb070"}
          opacity={night ? 0.32 : 0.6}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          fog={false}
          transparent
        />
      </sprite>
      <group scale={scale}>
        <group rotation={night ? MOON_FACE_CORRECTION : SUN_FACE_CORRECTION}>
          {night ? <Moon materialRef={material} /> : <Sun materialRef={material} />}
        </group>
      </group>
    </group>
  )
}

const workColor = new THREE.Color()

function World({ phase, coarse, onDrawn }: { phase: TimeOfDay; coarse: boolean; onDrawn: () => void }) {
  const portrait = useThree((s) => s.size.width < s.size.height)
  const preset = PRESETS[phase]
  const night = phase === "night"
  const still = useMemo(() => prefersReducedMotion(), [])

  const sky = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertexShader,
        fragmentShader: skyFragmentShader,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color() },
          uMid: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
        },
      }),
    [],
  )
  useEffect(() => () => sky.dispose(), [sky])

  // Held in a ref and written only from the frame loop: the compiler will not
  // have a hook's result changed, and this changes every frame.
  const fog = useRef<THREE.Fog | null>(null)

  const ambient = useRef<THREE.AmbientLight>(null)
  const hemi = useRef<THREE.HemisphereLight>(null)
  const key = useRef<THREE.DirectionalLight>(null)
  const fill = useRef<THREE.DirectionalLight>(null)
  const aurora = useRef<THREE.ShaderMaterial | null>(null)
  const look = useRef({ x: 0, y: 0 })

  useFrame((state, delta) => {
    const { camera, scene, gl } = state
    const rise = riseOf(bootRig.progress)
    const d = bootRig.dive

    if (!fog.current) {
      fog.current = new THREE.Fog("#000000", FOG_NEAR, FOG_FAR)
      scene.fog = fog.current
      gl.toneMapping = THREE.AgXToneMapping
      camera.rotation.order = "YXZ"
    }
    const lens = camera as THREE.PerspectiveCamera
    const fov = portrait ? ISLAND_FOV_Y_PORTRAIT : ISLAND_FOV_Y
    if (lens.fov !== fov) {
      lens.fov = fov
      lens.updateProjectionMatrix()
    }

    // The view: a slight drift after the pointer, then the dive.
    const follow = 1 - Math.exp(-delta * 2.5)
    look.current.x += (-bootRig.pointerX * LOOK_YAW - look.current.x) * follow
    look.current.y += (-bootRig.pointerY * LOOK_PITCH - look.current.y) * follow
    camera.position.set(0, CAMERA_HEIGHT - DIVE_DROP * d, -DIVE_FORWARD * d)
    camera.rotation.set(CAMERA_PITCH + look.current.y - DIVE_PITCH * smooth(0, 0.75, d), look.current.x, 0)

    // Before the light comes up the sky is a dimmer version of itself.
    const dim = THREE.MathUtils.lerp(night ? 0.72 : 0.5, 1, rise)
    sky.uniforms.uTop.value.set(preset.skyTop).multiplyScalar(dim)
    sky.uniforms.uMid.value.set(preset.skyMid).multiplyScalar(dim)
    sky.uniforms.uHorizon.value.set(preset.skyHorizon).multiplyScalar(dim)

    // The far clouds dissolve into the horizon, and in the dive everything
    // dissolves into the inside of a cloud.
    const into = smooth(0.25, 1, d)
    const f = fog.current
    f.color.set(preset.skyHorizon).multiplyScalar(dim).lerp(workColor.set(BOOT_VEIL[phase]), into)
    f.near = THREE.MathUtils.lerp(FOG_NEAR, 0, into)
    f.far = THREE.MathUtils.lerp(FOG_FAR, 6, Math.pow(d, 0.6))

    gl.toneMappingExposure = preset.exposure

    if (ambient.current) {
      ambient.current.color.set(preset.ambientColor)
      ambient.current.intensity = preset.ambientIntensity * 2
    }
    if (hemi.current) {
      hemi.current.color.set(preset.hemiSky)
      hemi.current.groundColor.set(preset.hemiGround)
      hemi.current.intensity = preset.hemiIntensity * THREE.MathUtils.lerp(1.1, 2.2, rise)
    }
    if (fill.current) {
      fill.current.color.set(preset.fillColor)
      // From behind the camera, so the faces turned this way are cloud
      // coloured rather than in the shadow of a light that is ahead.
      fill.current.intensity = preset.fillIntensity * 3.2
    }
    // The key comes from the disc, and grows as it clears the clouds.
    if (key.current) {
      const elevation = THREE.MathUtils.lerp(BODY_START, BODY_END[phase], rise)
      const yaw = portrait ? 0.07 : 0.26
      // From the disc's bearing but higher than it, so the light lands on the
      // cloud tops rather than only grazing them.
      key.current.position.set(Math.sin(yaw) * 60, 30 + Math.max(0, elevation) * 80, -Math.cos(yaw) * 60)
      key.current.color.set(preset.dirColor)
      key.current.intensity = preset.dirIntensity * smooth(BODY_START + 0.1, BODY_END[phase], elevation) * 1.2
    }
    if (aurora.current) {
      aurora.current.uniforms.uTime.value += delta
      aurora.current.uniforms.uOpacity.value = 0.45 + 0.55 * rise
    }
  })

  return (
    <>
      <mesh scale={800} renderOrder={-1000}>
        <sphereGeometry />
        <primitive object={sky} attach="material" />
      </mesh>
      <ambientLight ref={ambient} />
      <hemisphereLight ref={hemi} />
      <directionalLight ref={key} />
      <directionalLight ref={fill} position={[0, 18, 40]} />
      {night && (
        <>
          {/* Further out than the island's, so the whole cloud sea is in
              front of them, and bigger by the same ratio. */}
          <Stars radius={420} depth={80} count={coarse ? 1500 : 3000} factor={22} saturation={1} fade speed={1} />
          {/* Before the moon. Its disc is transparent and sits under nested
              groups, which reset the renderOrder its parent sets, so by
              distance alone the aurora sphere (centred on the camera) drew
              last and laid its green over the disc. */}
          <Aurora materialRef={aurora} renderOrder={-1} />
        </>
      )}
      {/* Stars falling at night, and now and then at evening, high enough to
          stay clear of the cloud sea. */}
      {(night || phase === "evening") && (
        <group>
          <ShootingStar startY={[0.5, 0.92]} gap={night ? undefined : EVENING_STAR_GAP} />
        </group>
      )}
      <Suspense fallback={null}>
        <Body phase={phase} portrait={portrait} />
        <CloudSea coarse={coarse} phase={phase} />
        <FirstFrame onDrawn={onDrawn} />
      </Suspense>
      {/* Their own boundary, so a model still on its way never holds the
          first frame back. Left out for anyone who would rather things
          stayed still. */}
      {!still && (
        <Suspense fallback={null}>{night ? <BootUFO portrait={portrait} /> : <BootPlane portrait={portrait} />}</Suspense>
      )}
    </>
  )
}

/** A failed boot canvas: the loading screen notices nothing was drawn and
 *  fades in its flat CSS sky instead. */
class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error) {
    console.error("[boot-scene]", error)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** Pixel ratio, and what it drops to while the island's quality trial is
 *  timing frames: for a second or so the clouds are a little softer, rather
 *  than the trial reading this canvas's cost as the island's and choosing a
 *  lower level than the island needs. */
const BOOT_DPR = 1.5
const BOOT_DPR_TRIAL = 1

/** Switches the pixel ratio from inside the frame loop. A resize clears the
 *  canvas; set from React, between frames, the browser can show it cleared
 *  for a frame, which over the loading screen's dark is a black flash. Here
 *  the resize and the redraw are the same frame. */
function TrialDpr() {
  useFrame((state) => {
    const cap = warmupTrial.snapshot() ? BOOT_DPR_TRIAL : BOOT_DPR
    const want = THREE.MathUtils.clamp(window.devicePixelRatio, 1, cap)
    if (state.viewport.dpr !== want) state.setDpr(want)
  }, -1)
  return null
}

export function BootScene({ phase, coarse, onDrawn }: { phase: TimeOfDay; coarse: boolean; onDrawn: () => void }) {
  return (
    <Quiet>
      <Canvas
        className="absolute inset-0"
        dpr={[1, BOOT_DPR]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        camera={{ position: [0, CAMERA_HEIGHT, 0], fov: ISLAND_FOV_Y, near: 0.5, far: 1200 }}
        aria-hidden
      >
        <TrialDpr />
        <World phase={phase} coarse={coarse} onDrawn={onDrawn} />
      </Canvas>
    </Quiet>
  )
}
