"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { SPARKLE_GLSL } from "@/components/canvas/SparkleBurst"
import { glowShare } from "@/helpers/stage"

/** Motes in flight at once, and how many leave each source a second. At the
 *  rate and life below, about 170 are alive per source. */
const COUNT = 360
const RATE = 120
/** Seconds a mote lasts. */
const LIFE = 1.4

const vertexShader = /* glsl */ `
  attribute float aBirth;
  attribute float aSeed;
  uniform float uTime;
  uniform float uLife;
  uniform float uSize;
  uniform float uPxPerUnit;
  uniform float uMaxPx;
  varying float vAlpha;
  varying float vSeed;
  void main() {
    float age = uTime - aBirth;
    float t = age / uLife;
    // Left behind where it was dropped, drifting down and a little apart as
    // it goes, like dust off the runners.
    float a = aSeed * 6.2831;
    vec3 p = position + vec3(cos(a) * 0.06 * age, -0.12 * age - 0.22 * age * age, sin(a) * 0.06 * age);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float alive = step(0.0, t) * step(t, 1.0);
    float twinkle = 0.55 + 0.45 * sin(uTime * 22.0 + aSeed * 90.0);
    vAlpha = alive * pow(1.0 - clamp(t, 0.0, 1.0), 1.6) * twinkle;
    float size = uSize * (0.5 + aSeed * 0.8) * (1.0 - 0.5 * t);
    gl_PointSize = alive * min(size * uPxPerUnit / max(-mv.z, 0.05), uMaxPx);
    vSeed = aSeed;
  }
`

const fragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying float vAlpha;
  varying float vSeed;
  ${SPARKLE_GLSL}
  void main() {
    float a = sparkleStar(gl_PointCoord - 0.5) * vAlpha * uOpacity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(sparkleGold(vSeed), a);
  }
`

export type TrailHandle = {
  /** Called once a frame by the thing that flies: where to drop motes from
   *  (world space, read off these objects), and how strongly, 0 to 1 (0
   *  stops new ones; those already out still fade). */
  sources: THREE.Object3D[]
  strength: number
}

const at = new THREE.Vector3()

/** A faint stream of gold sparkles off the sleigh's runners. Motes are
 *  dropped in world space where the runners are at that moment, so the
 *  stream draws the path the sleigh has flown. One draw call. */
export function SleighTrail({ handle }: { handle: React.RefObject<TrailHandle | null> }) {
  const points = useRef<THREE.Points>(null)
  const warm = useRef(2)
  const clock = useRef(0)
  const next = useRef(0)
  const owed = useRef(0)

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3).setUsage(THREE.DynamicDrawUsage))
    // Born long ago: nothing shows until a mote is dropped.
    g.setAttribute("aBirth", new THREE.BufferAttribute(new Float32Array(COUNT).fill(-1e4), 1).setUsage(THREE.DynamicDrawUsage))
    const seed = new Float32Array(COUNT)
    for (let i = 0; i < COUNT; i++) seed[i] = (i * 0.61803398875) % 1
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1))
    return g
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uLife: { value: LIFE },
          uSize: { value: 0.16 },
          uPxPerUnit: { value: 1 },
          uMaxPx: { value: 40 },
          uOpacity: { value: 1 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    [],
  )
  useEffect(() => () => material.dispose(), [material])

  useFrame((state, delta) => {
    const p = points.current
    const h = handle.current
    if (!p) return
    const geometry = p.geometry
    const dt = Math.min(delta, 0.1)
    const u = (p.material as THREE.ShaderMaterial).uniforms
    if (warm.current > 0) {
      warm.current--
      p.visible = true
      u.uOpacity.value = 0
      return
    }
    clock.current += dt
    u.uTime.value = clock.current
    const strength = h ? h.strength : 0
    // Drop new motes, spread evenly over the frame's time so a slow frame
    // doesn't leave them in clumps.
    if (h && strength > 0) {
      owed.current += RATE * h.sources.length * dt * strength
      const n = Math.floor(owed.current)
      owed.current -= n
      const pos = geometry.attributes.position as THREE.BufferAttribute
      const birth = geometry.attributes.aBirth as THREE.BufferAttribute
      for (let i = 0; i < n; i++) {
        const src = h.sources[i % h.sources.length]
        src.getWorldPosition(at)
        const slot = next.current
        next.current = (slot + 1) % COUNT
        pos.setXYZ(slot, at.x + (Math.random() - 0.5) * 0.05, at.y + (Math.random() - 0.5) * 0.03, at.z + (Math.random() - 0.5) * 0.05)
        // Back-dated across the frame, so a frame's batch isn't all one age.
        birth.setX(slot, clock.current - (dt * i) / Math.max(n, 1))
      }
      if (n > 0) {
        pos.needsUpdate = true
        birth.needsUpdate = true
      }
    } else {
      owed.current = 0
    }
    // Hidden once the last mote has faded.
    const lastBirth = (geometry.attributes.aBirth as THREE.BufferAttribute).getX((next.current + COUNT - 1) % COUNT)
    p.visible = clock.current - lastBirth < LIFE
    if (!p.visible) return
    u.uOpacity.value = glowShare()
    const cam = state.camera as THREE.PerspectiveCamera
    const dpr = state.gl.getPixelRatio()
    u.uPxPerUnit.value = (state.size.height * dpr * 0.5) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    u.uMaxPx.value = 40 * dpr
  })

  return <points ref={points} geometry={geometry} material={material} visible={false} frustumCulled={false} raycast={() => null} />
}
