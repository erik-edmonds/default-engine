"use client"

import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"

import { prefersReducedMotion } from "@/helpers/motion"

/** A shooting star now and then, at night.
 *
 *  ONE AT A TIME, ONE MESH. A single thin quad is moved to a new place for
 *  each star, so there is nothing to allocate and nothing to keep a list of.
 *
 *  It lives inside the stars' own group in Environment, so it is shown and
 *  hidden with them -- which is to say only at night -- and while that group
 *  is hidden it does nothing at all. */

/** Seconds between one star and the next, and how long each one lasts. */
const GAP = [2.4, 3.6] as const
const LIFE = [1.2, 1.7] as const
/** How far out it is drawn: inside the shell <Stars> scatters over (100-150). */
const DISTANCE = 110
/** How long the streak is at its longest, and how far its head travels. */
const TAIL = [15, 24] as const
const TRAVEL = [38, 58] as const
/** Where on the screen it may start, in normalised device coordinates. */
const START_X = 0.8
const START_Y = [0.05, 0.85] as const
/** How steeply it falls, below horizontal on the screen. */
const FALL = [20, 40] as const
/** How wide the streak is, in world units at DISTANCE: a few pixels. */
const WIDTH = 0.5

/** How many places to try for a star in open sky before waiting a moment
 *  and trying again. */
const TRIES = 16

const between = ([low, high]: readonly [number, number]) => low + Math.random() * (high - low)

const AT = new THREE.Vector3()
const RIGHT = new THREE.Vector3()
const UP = new THREE.Vector3()
const BACK = new THREE.Vector3()
const BASIS = new THREE.Matrix4()
/** Where the current star started and which way it is going. One star at a
 *  time, so one of each. */
const FROM = new THREE.Vector3()
const HEADING = new THREE.Vector3()
const RAY = new THREE.Ray()
const POINT = new THREE.Vector3()
const HIT = new THREE.Vector3()
const INSTANCE = new THREE.Matrix4()
/** The bounds of the solid things in view, gathered afresh for each star into
 *  boxes that are kept and reused. */
const SOLID: THREE.Box3[] = []
let solidCount = 0
/** The camera the boxes are gathered for, so the gathering can pass over
 *  anything that surrounds it. */
const EYE = new THREE.Vector3()

function addBox(box: THREE.Box3) {
  if (box.isEmpty() || box.containsPoint(EYE)) return
  if (solidCount === SOLID.length) SOLID.push(new THREE.Box3())
  SOLID[solidCount++].copy(box)
}
const SCRATCH = new THREE.Box3()

/** Whether anything solid stands between the camera and the star's path.
 *
 *  THE SKY IS SMALLER THAN IT LOOKS. From the first stop the floating island
 *  covers most of the left of the view and the moon the upper right, and the
 *  streak is depth-tested, so it hides behind them as it should. Placed at
 *  random, more than half the stars burned out unseen, which made "about
 *  every three seconds" more like every six or seven.
 *
 *  Only meshes that write depth can hide it: the aurora, the sparkles and the
 *  stars themselves do not. Anything whose bounds hold the camera (the sky,
 *  the sea) is passed over, and the test is against each mesh's bounds, not
 *  its triangles: a little over-careful at the edges, and cheap enough to run
 *  once a star. */
function pathIsClear(camera: THREE.Camera, travel: number) {
  // Where it starts and halfway: the first half is where the head is
  // brightest, and asking the whole run to be clear found nowhere often.
  for (let step = 0; step <= 2; step++) {
    POINT.copy(FROM).addScaledVector(HEADING, (travel * step) / 4)
    RAY.origin.copy(camera.position)
    RAY.direction.copy(POINT).sub(camera.position).normalize()
    for (let i = 0; i < solidCount; i++) {
      if (RAY.intersectBox(SOLID[i], HIT) && HIT.distanceTo(camera.position) < DISTANCE) return false
    }
  }
  return true
}

/** One box per mesh, and one per instance of an instanced one: the cloud
 *  rings are each a single InstancedMesh, and their combined box covers the
 *  whole sky. */
function gatherSolid(object: THREE.Object3D) {
  if (!(object instanceof THREE.Mesh)) return
  const material = object.material as THREE.Material | THREE.Material[]
  const first = Array.isArray(material) ? material[0] : material
  if (!first || !first.depthWrite) return
  if (object instanceof THREE.InstancedMesh) {
    const geometry = object.geometry
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, INSTANCE)
      INSTANCE.premultiply(object.matrixWorld)
      addBox(SCRATCH.copy(geometry.boundingBox!).applyMatrix4(INSTANCE))
    }
    return
  }
  addBox(SCRATCH.setFromObject(object))
}

/** The streak: a quad from x = -1 (the end of the tail) to x = 0 (the head),
 *  bright at the head and thinning to nothing along the tail and at its
 *  edges. */
function streakMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uFade: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying vec2 vUv;
      void main() {
        // 1 at the head, 0 at the far end of the tail.
        float along = vUv.x;
        float across = abs(vUv.y - 0.5) * 2.0;
        // The tail thins as it goes, so the streak tapers to a point.
        float edge = 1.0 - smoothstep(along * 0.9, along * 0.9 + 0.1, across);
        float body = pow(along, 2.2);
        float head = smoothstep(0.9, 1.0, along) * (1.0 - smoothstep(0.0, 0.6, across));
        float glow = (body * 0.9 + head * 1.6) * edge * uFade;
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * glow * 1.4, glow);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  })
}

export function ShootingStar() {
  const mesh = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>>(null)
  const [geometry] = useState(() => new THREE.PlaneGeometry(1, 1).translate(-0.5, 0, 0))
  const [material] = useState(streakMaterial)
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )
  // Where the current star is in its run, and the shape of it.
  const run = useRef({ wait: 1.5, age: 0, life: 0, tail: 0, travel: 0, active: false })

  useFrame(({ camera, scene }, delta) => {
    const node = mesh.current
    if (!node) return
    const r = run.current
    // Only with the stars out, and not for anyone who would rather things
    // stayed still.
    if (!node.parent?.visible || prefersReducedMotion()) {
      node.visible = false
      r.active = false
      return
    }
    const dt = Math.min(delta, 0.1)

    if (!r.active) {
      node.visible = false
      r.wait -= dt
      if (r.wait > 0) return
      // A new one: somewhere in the upper part of the view where the sky is
      // open, falling one way or the other.
      RIGHT.setFromMatrixColumn(camera.matrixWorld, 0)
      UP.setFromMatrixColumn(camera.matrixWorld, 1)
      BACK.setFromMatrixColumn(camera.matrixWorld, 2)
      r.travel = between(TRAVEL)
      EYE.copy(camera.position)
      solidCount = 0
      scene.traverseVisible(gatherSolid)
      let clear = false
      for (let attempt = 0; attempt < TRIES && !clear; attempt++) {
        AT.set((Math.random() * 2 - 1) * START_X, between(START_Y), 0.5).unproject(camera)
        AT.sub(camera.position).normalize().multiplyScalar(DISTANCE).add(camera.position)
        FROM.copy(AT)
        const fall = THREE.MathUtils.degToRad(between(FALL))
        const side = Math.random() < 0.5 ? -1 : 1
        HEADING.copy(RIGHT).multiplyScalar(Math.cos(fall) * side).addScaledVector(UP, -Math.sin(fall)).normalize()
        clear = pathIsClear(camera, r.travel)
      }
      // Nowhere open this time: look again shortly rather than fire one that
      // cannot be seen.
      if (!clear) {
        r.wait = 0.25
        return
      }
      // Turned once to face the camera, its length along the way it falls.
      UP.crossVectors(BACK, HEADING).normalize()
      BASIS.makeBasis(HEADING, UP, BACK)
      node.quaternion.setFromRotationMatrix(BASIS)
      r.life = between(LIFE)
      r.tail = between(TAIL)
      r.age = 0
      r.active = true
    }

    r.age += dt
    const t = r.age / r.life
    if (t >= 1) {
      r.active = false
      r.wait = between(GAP) - r.life
      node.visible = false
      return
    }
    // In quickly, out over the last third; the tail grows behind the head
    // and draws in after it as it burns out.
    const fade = Math.min(1, r.age / 0.1) * (1 - THREE.MathUtils.smoothstep(t, 0.7, 1))
    const tail = r.tail * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.5
    node.position.copy(FROM).addScaledVector(HEADING, r.travel * t)
    node.scale.set(tail, WIDTH, 1)
    node.material.uniforms.uFade.value = fade
    node.visible = true
  })

  return <mesh ref={mesh} geometry={geometry} material={material} visible={false} frustumCulled={false} renderOrder={1} />
}
