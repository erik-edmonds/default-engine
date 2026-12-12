"use client"

import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { useFrame, useThree, type RootState } from "@react-three/fiber"
import { useProgress } from "@react-three/drei"

import { stepDown, stepUp, type QualityLevel } from "@/config/quality"
import { batchScene } from "@/helpers/drawBatching"
import { measureVisionPoints, visionCloud } from "@/lib/vision/points"
import { warmRooms, warmupHeld } from "@/helpers/warmup"
import { qualityIsAuto, qualityLevel, setAutoQuality } from "@/helpers/quality"
import { setWarmupTrial } from "@/helpers/warmupTrial"

/** Everything the first real frame would otherwise have to stop and do, done
 *  while the loading screen still covers it.
 *
 *  THE FREEZE ON ENTER WAS THIS WORK. Drei's `Preload` compiles the scene, but
 *  for the screen -- and the scene never draws to the screen. It draws into the
 *  composer's float buffer, with no tone mapping and linear output, and those
 *  two are part of a program's identity. So every program it built was thrown
 *  away unused and a hundred and forty more were built on the click.
 *
 *  Three stages, all behind the plate:
 *
 *    wait     the loader has to go quiet first, or a model that lands late
 *             brings its programs with it
 *    compile  against a float target, which is what the composer is
 *    draw     a frame with nothing culled, so geometry and textures are
 *             on the card before anything looks at them
 *
 *  and then, if the visitor has not chosen a quality, a fourth: time real
 *  frames and move up or down. Nobody sees the buffers being rebuilt. */

/** Frames the loader has to stay quiet for. A resolved Suspense boundary can
 *  mount a child that starts the next download. */
const QUIET_FRAMES = 4
const COMPILE_TIMEOUT_MS = 8000
/** The longest a font is worth waiting for once everything else is in. */
const HOLD_CAP_MS = 8000

/** The trial: frames thrown away after a change, frames counted, and the most
 *  time one level is given -- which is what a machine at four frames a second
 *  needs to not be sat here. */
const SETTLE_FRAMES = 8
const SAMPLE_FRAMES = 20
const SAMPLE_MIN = 6
const SAMPLE_CAP_MS = 900
/** Slower than this a frame and the level is too much.
 *
 *  Looser than it looks like it should be, because the loading screen is being
 *  drawn over the top the whole time and costs a third of a frame on its own:
 *  an M4 measures 24ms here at High and a steady 16.7 once inside. */
const TOO_SLOW_MS = 30
/** Faster than this and there may be room for the next one up. */
const ROOMY_MS = 19

type Stage = "wait" | "compile" | "draw" | "trial" | "done"

class Warmup {
  private stage: Stage = "wait"
  private quiet = 0
  private loadedAt = performance.now()
  private frames = 0
  private samples: number[] = []
  private sampleStart = 0
  /** Where the trial came from, so it cannot go up and down forever. */
  private cameFrom: QualityLevel | null = null
  /** The level that has been found too slow once. It takes twice: whatever
   *  else the machine is busy with as a page opens can spoil one reading. */
  private doubted: QualityLevel | null = null
  private onReady: () => void
  /** What batching needs done every frame, for the life of the scene. */
  private afterFrame: () => void = () => {}

  constructor(onReady: () => void) {
    this.onReady = onReady
  }

  step({ gl, scene, camera }: RootState, delta: number) {
    // Nothing is drawn until the driver is done: drawing with a half-built
    // program blocks the page until it is built, which is the freeze again.
    //
    // Set from the stage on every frame rather than once on the way in and
    // once on the way out. A model landing late suspends this boundary, which
    // re-runs its effects -- and an effect that hid the scene on the way in ran
    // a second time, after the warm-up was over, with nothing left to undo it.
    scene.visible = this.stage !== "wait" && this.stage !== "compile"
    this.afterFrame()
    if (this.stage === "wait") this.wait(gl, scene, camera)
    else if (this.stage === "draw") this.draw(gl, scene, camera)
    else if (this.stage === "trial") this.trial(delta)
  }

  private wait(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const loading = useProgress.getState().active
    if (loading) this.loadedAt = performance.now()
    const held = warmupHeld() && performance.now() - this.loadedAt < HOLD_CAP_MS
    this.quiet = loading || held ? 0 : this.quiet + 1
    if (this.quiet < QUIET_FRAMES) return
    this.stage = "compile"
    this.afterFrame = batchScene(scene)
    visionCloud.current = measureVisionPoints(scene)

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    const previous = gl.getRenderTarget()
    const toneMapping = gl.toneMapping
    gl.toneMapping = THREE.NoToneMapping
    gl.setRenderTarget(target)
    // Lights are only counted if they can be seen, and the count is part of
    // every lit program.
    scene.visible = true
    const compiled: Promise<unknown>[] = [gl.compileAsync(scene, camera)]
    scene.visible = false
    for (const room of warmRooms) compiled.push(room.compile(gl, camera))
    gl.setRenderTarget(previous)
    gl.toneMapping = toneMapping

    const timeout = new Promise((resolve) => setTimeout(resolve, COMPILE_TIMEOUT_MS))
    Promise.race([Promise.all(compiled), timeout])
      .catch(() => {})
      .then(() => {
        target.dispose()
        this.stage = "draw"
      })
  }

  private draw(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    // One frame with nothing culled puts every mesh and texture on the card.
    // Held only for the frame: a component that manages its own culling must
    // not find it changed for longer than that.
    if (this.frames++ === 0) {
      for (const room of warmRooms) room.prime(gl, camera)
      scene.traverse((o) => {
        if (!o.frustumCulled) return
        o.frustumCulled = false
        this.culled.push(o)
      })
      return
    }
    for (const o of this.culled) o.frustumCulled = true
    this.culled.length = 0
    this.frames = 0
    if (qualityIsAuto()) {
      this.stage = "trial"
      setWarmupTrial(true)
    } else this.finish()
  }
  private culled: THREE.Object3D[] = []

  private trial(delta: number) {
    if (++this.frames <= SETTLE_FRAMES) {
      this.sampleStart = performance.now()
      return
    }
    this.samples.push(delta * 1000)
    const count = this.samples.length
    const spent = performance.now() - this.sampleStart
    if (count < SAMPLE_FRAMES && !(spent > SAMPLE_CAP_MS && count >= SAMPLE_MIN)) return

    this.samples.sort((a, b) => a - b)
    const median = this.samples[count >> 1]
    this.samples.length = 0
    this.frames = 0

    const level = qualityLevel()
    if (median > TOO_SLOW_MS && this.doubted !== level) {
      this.doubted = level
      return
    }
    const next = median > TOO_SLOW_MS ? stepDown(level) : median < ROOMY_MS ? stepUp(level) : level
    // Already right, or at the end of the range.
    if (next === level) return this.finish()
    // Going up was too much, so come back and stop. Going down was enough, so
    // do not go and find that out again.
    if (next === this.cameFrom) {
      if (median > TOO_SLOW_MS) setAutoQuality(next)
      return this.finish()
    }
    this.cameFrom = level
    setAutoQuality(next)
  }

  private finish() {
    this.stage = "done"
    setWarmupTrial(false)
    this.onReady()
  }
}

export function SceneWarmup({ onReady }: { onReady: () => void }) {
  const [warmup] = useState(() => new Warmup(onReady))

  useFrame((state, delta) => warmup.step(state, delta))

  return null
}

/** How long after Enter the watch starts. The arrival is the busiest few
 *  seconds of the visit and says nothing about the rest of it. */
const WATCH_DELAY_S = 6
const WATCH_WINDOW_S = 4
/** Frames a second, averaged over a window. */
const WATCH_FLOOR = 38

/** Auto's second opinion. Two slow windows in a row and it steps down, ONCE.
 *
 *  It replaces a monitor that walked the resolution down in halves whenever
 *  frames ran long. Each of those reallocated every buffer on the card, which
 *  made the next frames long, which walked it down again: a machine that had
 *  one slow moment ended at the bottom. One step, and it is finished. */
export function QualityWatch() {
  const w = useRef({ age: 0, time: 0, frames: 0, slow: 0, spent: false })

  useFrame((_, delta) => {
    const r = w.current
    if (r.spent || !qualityIsAuto()) return
    // A tab coming back from the background reports the whole absence as one
    // frame.
    if (delta > 0.5) {
      r.time = r.frames = 0
      return
    }
    r.age += delta
    if (r.age < WATCH_DELAY_S) return
    r.time += delta
    r.frames++
    if (r.time < WATCH_WINDOW_S) return
    r.slow = r.frames / r.time < WATCH_FLOOR ? r.slow + 1 : 0
    r.time = r.frames = 0
    if (r.slow < 2) return
    r.spent = true
    setAutoQuality(stepDown(qualityLevel()))
  })

  return null
}

/** Stops small things casting shadows at Low.
 *
 *  Every object in shot is drawn a second time into the shadow map, and a
 *  pebble's shadow is a couple of texels of it. */
export function ShadowCasters({ minRadius }: { minRadius: number }) {
  const scene = useThree((s) => s.scene)

  useEffect(() => {
    if (minRadius <= 0) return
    const silenced: THREE.Object3D[] = []
    const size = new THREE.Vector3()
    const trim = () => {
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh || !mesh.castShadow) return
        // Skinned and instanced meshes move or spread past their own bounds.
        if ((mesh as THREE.SkinnedMesh).isSkinnedMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
        mesh.getWorldScale(size)
        const radius = (mesh.geometry.boundingSphere?.radius ?? 0) * Math.max(size.x, size.y, size.z)
        if (radius >= minRadius) return
        mesh.castShadow = false
        silenced.push(mesh)
      })
    }
    trim()
    // And once more for anything that was still mounting.
    const late = setTimeout(trim, 3000)
    return () => {
      clearTimeout(late)
      for (const o of silenced) o.castShadow = true
    }
  }, [scene, minRadius])

  return null
}
