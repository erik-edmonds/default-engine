"use client"

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref, type RefObject } from "react"
import * as THREE from "three"
import { createPortal, useFrame, useThree, type ComputeFunction } from "@react-three/fiber"
import { useFBO } from "@react-three/drei"
import { useSetAtom } from "jotai"

import { portalFillsFrame } from "@/helpers/portalLive"
import { warmRooms } from "@/helpers/warmup"

/** A window onto a scene of its own. This is drei's MeshPortalMaterial, cut
 *  down to what Card.tsx uses, with these things changed.
 *
 *    - Drei's window stores every pixel of the whole screen EIGHT times over,
 *      and gives no way to say otherwise. On a 3420-wide page that is most of
 *      a gigabyte for each portal. Four looks the same.
 *    - Drei redraws it every frame it is in shot. A portal you are not stood at
 *      is dark: one flat colour, which does not need drawing twice.
 *    - Drei draws it across the whole screen, whatever the window's share.
 *    - Going in and out takes two more full-screen buffers, and drei keeps them.
 *    - While you are inside, the island behind was still being drawn and lit and
 *      bloomed and then painted over. `portalFillsFrame` is how the page knows
 *      to stop.
 *
 *  It is also reachable by the warm-up, which drei's is not. */

const SAMPLES = 4
/** The window is a window: it does not need more than this. */
const MAX_RATIO = 1.5

const windowVertex = /* glsl */ `
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
const windowFragment = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 resolution;
  void main() {
    gl_FragColor = texture2D(map, gl_FragCoord.xy / resolution);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`
const mixVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`
const mixFragment = /* glsl */ `
  uniform sampler2D inside;
  uniform sampler2D outside;
  uniform float blend;
  varying vec2 vUv;
  void main() {
    gl_FragColor = mix(texture2D(outside, vUv), texture2D(inside, vUv), blend);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export interface PortalHandle {
  /** 0 is a window, 1 is the whole screen. Written by whoever holds the ref. */
  blend: number
}

interface PortalMaterialProps {
  ref: Ref<PortalHandle>
  /** The mesh this is the material of. */
  mesh: RefObject<THREE.Mesh | null>
  /** Whether the pointer belongs to what is inside. */
  events: boolean
  side: THREE.Side
  /** Asked every frame: is this showing nothing but its background? */
  resting?: () => boolean
  children: ReactNode
}

export function PortalMaterial({ ref, mesh, events, side, resting, children }: PortalMaterialProps) {
  const rootScene = useThree((s) => s.scene)
  const size = useThree((s) => s.size)
  const dpr = useThree((s) => s.viewport.dpr)
  const setEvents = useThree((s) => s.setEvents)

  const [run] = useState<PortalHandle>(() => ({ blend: 0 }))
  useImperativeHandle(ref, () => run, [run])

  const [room] = useState(() => {
    const scene = new THREE.Scene()
    // It goes wherever the window is, and Room puts it there.
    scene.matrixAutoUpdate = false
    return scene
  })
  const ratio = Math.min(dpr, MAX_RATIO)
  const pane = useFBO(size.width * ratio, size.height * ratio, { samples: SAMPLES })
  const [material] = useState(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { map: { value: pane.texture }, resolution: { value: new THREE.Vector2() } },
        vertexShader: windowVertex,
        fragmentShader: windowFragment,
      }),
  )

  useEffect(() => setEvents({ enabled: !events }), [events, setEvents])

  const compute = useCallback<ComputeFunction>(
    (event, state) => {
      const frame = mesh.current
      if (!frame) return false
      state.pointer.set((event.offsetX / state.size.width) * 2 - 1, -(event.offsetY / state.size.height) * 2 + 1)
      state.raycaster.setFromCamera(state.pointer, state.camera)
      if (run.blend === 0 && !state.raycaster.intersectObject(frame).length) {
        // Not aimed at the window, so nothing inside it can be aimed at.
        ;(state.raycaster as unknown as { camera?: THREE.Camera }).camera = undefined
        return false
      }
    },
    [mesh, run],
  )

  return (
    <>
      <primitive
        object={material}
        attach="material"
        side={side}
        uniforms-resolution-value={[size.width * dpr, size.height * dpr]}
      />
      {createPortal(
        <>
          {children}
          <Room run={run} mesh={mesh} pane={pane} rootScene={rootScene} events={events} resting={resting} />
          {/* Something for the event system to hold on to. */}
          <group onPointerOver={() => null} />
        </>,
        room,
        { events: { compute, priority: 0 } },
      )}
    </>
  )
}

/** Draw the room into `target`, leaving the renderer as it was found. */
function drawInto(target: THREE.WebGLRenderTarget, gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const { autoClear } = gl
  const xr = { enabled: gl.xr.enabled, isPresenting: gl.xr.isPresenting }
  const previous = gl.getRenderTarget()
  gl.autoClear = true
  gl.xr.enabled = false
  gl.xr.isPresenting = false
  gl.setRenderTarget(target)
  gl.render(scene, camera)
  gl.setRenderTarget(previous)
  gl.autoClear = autoClear
  gl.xr.enabled = xr.enabled
  gl.xr.isPresenting = xr.isPresenting
}

/** The window is drawn a little before the island is, so the camera can have
 *  moved on by the time it shows. This share of the screen is drawn round it. */
const WINDOW_MARGIN = 0.08

const corner = new THREE.Vector3()

/** Only the part of `pane` that the window will show, or all of it. */
function cropToWindow(pane: THREE.WebGLRenderTarget, frame: THREE.Mesh, camera: THREE.Camera, crop: boolean) {
  pane.scissorTest = false
  if (!crop) return
  camera.updateMatrixWorld()
  if (!frame.geometry.boundingBox) frame.geometry.computeBoundingBox()
  const { min, max } = frame.geometry.boundingBox!
  let left = 1
  let right = -1
  let bottom = 1
  let top = -1
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(frame.matrixWorld)
    corner.applyMatrix4(camera.matrixWorldInverse)
    // Level with the camera, or behind it: it has no place on the screen.
    if (corner.z > -0.1) return
    corner.applyMatrix4(camera.projectionMatrix)
    left = Math.min(left, corner.x)
    right = Math.max(right, corner.x)
    bottom = Math.min(bottom, corner.y)
    top = Math.max(top, corner.y)
  }
  const place = (ndc: number) => THREE.MathUtils.clamp(ndc * 0.5 + 0.5, 0, 1)
  const x = Math.floor(place(left - WINDOW_MARGIN) * pane.width)
  const y = Math.floor(place(bottom - WINDOW_MARGIN) * pane.height)
  const width = Math.ceil(place(right + WINDOW_MARGIN) * pane.width) - x
  const height = Math.ceil(place(top + WINDOW_MARGIN) * pane.height) - y
  if (width <= 0 || height <= 0) return
  pane.scissor.set(x, y, width, height)
  pane.scissorTest = true
}

/** Everything in the room on and in shot, for as long as `work` takes. */
function withAllLit(scene: THREE.Scene, work: () => void) {
  const changed: [THREE.Object3D, boolean, boolean][] = []
  scene.traverse((o) => {
    if (o.visible && !o.frustumCulled) return
    changed.push([o, o.visible, o.frustumCulled])
    o.visible = true
    o.frustumCulled = false
  })
  work()
  for (const [o, visible, culled] of changed) {
    o.visible = visible
    o.frustumCulled = culled
  }
}

function drawWhole(pane: THREE.WebGLRenderTarget, gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  pane.scissorTest = false
  drawInto(pane, gl, scene, camera)
}

/** Call `told` every time this is drawn. */
function onDrawn(object: THREE.Object3D, told: () => void) {
  const before = object.onBeforeRender
  object.onBeforeRender = told
  return () => {
    object.onBeforeRender = before
  }
}

function drawMix(quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>, blend: number, gl: THREE.WebGLRenderer) {
  quad.material.uniforms.blend.value = blend
  gl.setRenderTarget(null)
  gl.render(quad, quadCamera)
}

const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

interface RoomProps {
  run: PortalHandle
  mesh: RefObject<THREE.Mesh | null>
  pane: THREE.WebGLRenderTarget
  rootScene: THREE.Scene
  events: boolean
  resting?: () => boolean
}

/** Lives inside the room, so `scene` here is the room's. */
function Room({ run, mesh, pane, rootScene, events, resting }: RoomProps) {
  const scene = useThree((s) => s.scene)
  const setEvents = useThree((s) => s.setEvents)
  const setFills = useSetAtom(portalFillsFrame)

  const inside = useFBO()
  const outside = useFBO()
  const [quad] = useState(() => {
    const material = new THREE.ShaderMaterial({
      uniforms: { inside: { value: inside.texture }, outside: { value: outside.texture }, blend: { value: 0 } },
      vertexShader: mixVertex,
      fragmentShader: mixFragment,
      depthTest: false,
      depthWrite: false,
    })
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
    plane.frustumCulled = false
    return plane
  })

  useEffect(() => setEvents({ enabled: events }), [events, setEvents])

  const inShot = useRef(false)
  // Not a layout effect: those run from the inside out, and this is inside the
  // mesh it needs.
  useEffect(() => {
    if (mesh.current) return onDrawn(mesh.current, () => (inShot.current = true))
  }, [mesh])

  useEffect(() => {
    const warm = {
      compile: (gl: THREE.WebGLRenderer, camera: THREE.Camera) => {
        const previous = gl.getRenderTarget()
        const waits: Promise<unknown>[] = []
        withAllLit(scene, () => {
          // Twice: through the window, and filling the screen.
          gl.setRenderTarget(pane)
          waits.push(gl.compileAsync(scene, camera))
          gl.setRenderTarget(null)
          waits.push(gl.compileAsync(scene, camera), gl.compileAsync(quad, quadCamera))
        })
        gl.setRenderTarget(previous)
        return Promise.all(waits)
      },
      prime: (gl: THREE.WebGLRenderer, camera: THREE.Camera) => {
        withAllLit(scene, () => drawWhole(pane, gl, scene, camera))
      },
    }
    warmRooms.add(warm)
    return () => {
      warmRooms.delete(warm)
    }
  }, [scene, pane, quad])

  // What the pane was last painted with: whether that was the resting room,
  // at what size, and in which colour.
  const painted = useRef({ resting: false, width: 0, height: 0, colour: new THREE.Color() })
  const [priority, setPriority] = useState(0)

  // The page is told the portal has the screen from here rather than from the
  // frame below, so that the room going away takes the claim with it. Set from
  // the frame, nothing ever cleared it when a link inside a portal navigated
  // off the island: the room unmounted mid-claim, the jotai store outlived it
  // (it lives in the root layout), and the island that came back mounted with
  // its composer stood down and no portal left to draw -- a black screen.
  useEffect(() => {
    if (!priority) return
    setFills(true)
    return () => setFills(false)
  }, [priority, setFills])

  useFrame((state) => {
    const wanted = run.blend > 0 ? 1 : 0
    if (wanted !== priority) setPriority(wanted)

    const frame = mesh.current
    if (!frame) return
    // Nothing draws the island at that point, so nothing else moves it.
    if (run.blend === 1) frame.updateWorldMatrix(true, false)
    scene.matrixWorld.copy(frame.matrixWorld)

    const seen = inShot.current
    inShot.current = false
    const p = painted.current
    const resized = p.width !== pane.width || p.height !== pane.height
    if (!seen && !resized) return
    const still = resting?.() ?? false
    const colour = scene.background instanceof THREE.Color ? scene.background : null
    if (still && p.resting && !resized && (!colour || colour.equals(p.colour))) return

    // A resting window is not drawn again as it moves, so that has to be all
    // of it. It is one flat colour.
    cropToWindow(pane, frame, state.camera, !still)
    drawInto(pane, state.gl, scene, state.camera)
    p.resting = still
    p.width = pane.width
    p.height = pane.height
    if (colour) p.colour.copy(colour)
  })

  // Going in, or out: this has the screen, and the composer has stood down.
  useFrame(({ gl, camera }) => {
    const { blend } = run
    if (!priority || blend <= 0) return
    if (blend < 1) {
      drawInto(inside, gl, scene, camera)
      drawInto(outside, gl, rootScene, camera)
      drawMix(quad, blend, gl)
      return
    }
    gl.render(scene, camera)
  }, priority)

  // The two big buffers are wanted for a second or so. Asking for them again
  // is free; keeping them is not.
  useEffect(() => {
    if (priority) return
    inside.dispose()
    outside.dispose()
  }, [priority, inside, outside])

  return null
}
