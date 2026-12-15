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

/** Seconds from the start of one star to the start of the next, and how long
 *  each one lasts. Twice as long as they were, now that they cross three times
 *  the sky: at the old life the head moved three times as fast and read as a
 *  flick rather than a fall. */
const GAP = [3.4, 4.6] as const
const LIFE = [2.4, 3.4] as const
/** How far out it is drawn: inside the shell <Stars> scatters over (100-150). */
const DISTANCE = 110
/** How long the streak is at its longest, and how far its head travels.
 *  Doubled from 15-24, with the width, after seeing them: they were too small
 *  and too short to read as anything more than a moving star. */
const TAIL = [30, 48] as const
/** Three times the 38-58 it was, so a star crosses most of the view. */
const TRAVEL = [114, 174] as const
/** Where on the screen it may start, in normalised device coordinates: mostly
 *  on the side it comes from (a little past the middle at most), so the long
 *  run crosses the view instead of leaving it at once. */
const START_X = [-0.25, 0.85] as const
const START_Y = [0.2, 0.85] as const
/** How steeply it falls, below horizontal on the screen: a shallow slide, not
 *  the 20-40 degree drop it had, which read as falling into the sea. */
const FALL = [6, 14] as const
/** How wide the streak is, in world units at DISTANCE: a few pixels. */
const WIDTH = 1
/** The head's radius. Half the width, so the round head is exactly as wide as
 *  the streak; the quad runs this far past the head so the disc is never cut
 *  by the quad's own edge. That edge is what made it square: the head was the
 *  brightest part and sat flush against the end of the quad, lit across its
 *  whole width, and the bloom turned that into a glowing block. */
const HEAD = WIDTH / 2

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
function pathIsClear(camera: THREE.Camera, travel: number, tail: number) {
  // Where the tail starts, where the head starts, and the first sixth of the
  // run: the stretch where it is first seen. Asking more of the run to be
  // clear found nowhere at all from Home, where the rock and the moon fill
  // most of the sky; past this it may go behind things, which it is drawn to
  // do. The tail's start counts because it is half the streak.
  for (let step = -1; step <= 2; step++) {
    POINT.copy(FROM).addScaledVector(HEADING, step < 0 ? -tail : (travel * step) / 12)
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

/** The streak: a quad from x = -1 (the end of the tail) to x = 0, the head a
 *  round glow one HEAD short of that end and the tail tapering to a point
 *  behind it.
 *
 *  Shaped in world units rather than UVs: the quad is stretched to the tail's
 *  length, so a circle drawn in UV space would be an ellipse dozens of times
 *  longer than it is wide. `uLength` is that stretch. */
function streakMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uFade: { value: 0 }, uLength: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      uniform float uLength;
      varying vec2 vUv;
      const float HEAD = ${HEAD.toFixed(3)};
      const float HALF = ${(WIDTH / 2).toFixed(3)};
      void main() {
        // World units: how far behind the head's centre, and how far off the
        // streak's centre line.
        float behind = (1.0 - vUv.x) * uLength - HEAD;
        float off = abs(vUv.y - 0.5) * 2.0 * HALF;
        float tail = max(uLength - HEAD, 0.001);
        // 1 at the head, 0 at the far end of the tail.
        float along = clamp(1.0 - behind / tail, 0.0, 1.0);

        // The head: a disc, soft all the way round.
        float head = 1.0 - smoothstep(0.0, HEAD, length(vec2(behind, off)));

        // The tail: narrower than the head where it leaves it, so the head
        // reads as a ball and not as the rounded end of a rod, then narrowing
        // to a point, its edges soft all the way. Nothing in front of the head.
        float halfWidth = HALF * 0.55 * along;
        float edge = (1.0 - smoothstep(0.0, halfWidth, off)) * step(0.0, behind);
        float body = pow(along, 2.2) * edge;

        float glow = (body * 0.9 + head * head * 2.4) * uFade;
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * glow * 2.6, min(glow, 1.0));
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  })
}

/** The loading screen's sky is lower in the frame than the island's and has a
 *  cloud sea across its foot, so it starts its stars higher (`startY`) and,
 *  at evening, less often (`gap`). The island passes neither. */
export function ShootingStar({ startY = START_Y, gap = GAP }: { startY?: readonly [number, number]; gap?: readonly [number, number] } = {}) {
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
      r.tail = between(TAIL)
      EYE.copy(camera.position)
      solidCount = 0
      scene.traverseVisible(gatherSolid)
      let clear = false
      for (let attempt = 0; attempt < TRIES && !clear; attempt++) {
        const side = Math.random() < 0.5 ? -1 : 1
        AT.set(-side * between(START_X), between(startY), 0.5).unproject(camera)
        AT.sub(camera.position).normalize().multiplyScalar(DISTANCE).add(camera.position)
        FROM.copy(AT)
        const fall = THREE.MathUtils.degToRad(between(FALL))
        HEADING.copy(RIGHT).multiplyScalar(Math.cos(fall) * side).addScaledVector(UP, -Math.sin(fall)).normalize()
        clear = pathIsClear(camera, r.travel, r.tail)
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
      r.age = 0
      r.active = true
    }

    r.age += dt
    const t = r.age / r.life
    if (t >= 1) {
      r.active = false
      r.wait = between(gap) - r.life
      node.visible = false
      return
    }
    // In quickly, out over the last third. The tail is never longer than the
    // way the head has come, so its far end waits at the start until the
    // head has drawn it out, then follows; as the star burns out it draws in
    // after the head. Its far end only ever goes forward. Grown on a curve of
    // its own, it grew faster than the head moved, and the back of the streak
    // slid backwards past where the star began.
    const fade = Math.min(1, r.age / 0.1) * (1 - THREE.MathUtils.smoothstep(t, 0.7, 1))
    const tail = Math.min(r.tail, r.travel * t) * (1 - 0.85 * THREE.MathUtils.smoothstep(t, 0.7, 1)) + 0.5
    // The quad's end is one HEAD past the head, so the disc sits whole on it.
    node.position.copy(FROM).addScaledVector(HEADING, r.travel * t + HEAD)
    node.scale.set(tail + HEAD, WIDTH, 1)
    node.material.uniforms.uFade.value = fade
    node.material.uniforms.uLength.value = tail + HEAD
    node.visible = true
  })

  return <mesh ref={mesh} geometry={geometry} material={material} visible={false} frustumCulled={false} renderOrder={1} />
}
