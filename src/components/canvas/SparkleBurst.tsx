"use client"

import { forwardRef, useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { useAtomValue } from "jotai"
import * as THREE from "three"
import { festiveRun, festiveWindow } from "@/helpers/festive"
import { glowShare } from "@/helpers/stage"
import { openPortalId } from "@/helpers/StateProvider"

/** How many motes in one burst: sparkles flung out and up, a spiral of them
 *  whirling up the column where the thing stood, and soft puffs of snow
 *  kicked out low along the ground. */
const SPARKLES = 170
const SPIRAL = 110
const PUFFS = 46

const vertexShader = /* glsl */ `
  attribute vec4 aFlight;  // direction x, rise, direction z, speed
  attribute vec3 aLook;    // size, seed, kind (0 sparkle, 1 puff, 2 spiral)
  uniform float uT;
  uniform float uTime;
  uniform float uRadius;
  uniform float uHeight;
  uniform float uSize;
  uniform float uPxPerUnit;
  uniform float uMaxPx;
  varying float vAlpha;
  varying float vKind;
  varying float vSeed;
  void main() {
    float t = uT;
    // Out fast, then hanging in the air: easeOutCubic.
    float e = 1.0 - pow(1.0 - t, 3.0);
    float kind = aLook.z;
    float seed = aLook.y;
    vec3 p;
    float fade;
    float grow;
    if (kind > 1.5) {
      // The spiral: each mote leaves the ground at its own moment and climbs
      // a tightening helix to about the height of what stood there.
      float start = seed * 0.45;
      float u = clamp((t - start) / 0.55, 0.0, 1.0);
      float climb = 1.0 - pow(1.0 - u, 2.0);
      float angle = aFlight.w * 6.2831 + climb * 7.0;
      float r = uRadius * (0.42 - 0.28 * climb) * (0.7 + 0.6 * aFlight.y);
      p = vec3(cos(angle) * r, climb * uHeight * (0.55 + 0.45 * aFlight.y), sin(angle) * r);
      fade = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.6, 1.0, u)) * step(0.001, u);
      grow = 1.0 - 0.3 * u;
    } else {
      vec2 dir = aFlight.xz;
      // A whirl about the burst's own axis, strongest for the sparkles, so
      // the cloud turns as it opens rather than just spreading.
      float swirl = (1.0 - kind) * (1.6 + seed * 1.2) * e;
      float s = sin(swirl), c = cos(swirl);
      dir = mat2(c, -s, s, c) * dir;
      float reach = aFlight.w * uRadius * e;
      p = vec3(dir.x * reach, 0.0, dir.y * reach);
      // Sparkles rise and then sink a little at the end; puffs stay low.
      p.y = mix(aFlight.y * uRadius * 1.5 * e - 0.35 * uRadius * t * t, aFlight.y * uRadius * 0.25 * e, kind);
      // A flash at the start, then a slow fade; puffs swell as they thin.
      fade = smoothstep(0.0, 0.05, t) * pow(1.0 - t, mix(1.2, 1.1, kind));
      grow = mix(1.0 - 0.4 * t, 0.6 + 1.2 * e, kind);
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float puff = step(0.5, kind) * step(kind, 1.5);
    float twinkle = mix(0.6 + 0.4 * sin(uTime * 24.0 + seed * 80.0), 1.0, puff);
    vAlpha = fade * twinkle;
    gl_PointSize = min(uSize * aLook.x * grow * uPxPerUnit / max(-mv.z, 0.05), uMaxPx);
    vKind = puff;
    vSeed = seed;
  }
`

/** One gold sparkle, shared with the sleigh's trail so the two read as the
 *  same magic: a hot core with four thin rays (`c` is gl_PointCoord - 0.5),
 *  warm gold or white by seed, bright enough for the bloom to halo it. */
export const SPARKLE_GLSL = /* glsl */ `
  float sparkleStar(vec2 c) {
    float core = exp(-dot(c, c) * 90.0);
    float rays = exp(-abs(c.x) * 38.0) * exp(-abs(c.y) * 7.0) + exp(-abs(c.y) * 38.0) * exp(-abs(c.x) * 7.0);
    return core + rays * 0.55;
  }
  vec3 sparkleGold(float seed) {
    return mix(vec3(1.0, 0.78, 0.38), vec3(1.0, 0.95, 0.85), step(0.6, seed)) * 2.4;
  }
`

const fragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying float vAlpha;
  varying float vKind;
  varying float vSeed;
  ${SPARKLE_GLSL}
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d2 = dot(c, c);
    // A sparkle, or a puff: a soft round cloud of snow.
    float star = sparkleStar(c);
    float puff = exp(-d2 * 14.0) * 0.32;
    float shape = mix(star, puff, vKind);
    // The snow puffs stay well under the bloom.
    vec3 gold = sparkleGold(vSeed);
    vec3 snow = vec3(0.92, 0.95, 1.0);
    vec3 color = mix(gold, snow, vKind);
    float a = shape * vAlpha * uOpacity;
    if (a < 0.004) discard;
    // Additive (src alpha, one): this adds color * a.
    gl_FragColor = vec4(color, a);
  }
`

function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type BurstProps = {
  /** The stretch of festiveRun.amount it plays over. Played forward as the
   *  mode comes in, it bursts out; played backward as the mode goes out, the
   *  same motes gather back in, which is what makes the thing it hides
   *  appear to form out of them. */
  from: number
  to: number
  /** How far it spreads, world units. */
  radius?: number
  /** How high the spiral climbs, world units: about the height of what
   *  stood there. */
  height?: number
  /** Mote size, as a multiple of the default. */
  size?: number
  seed?: number
}

/** A burst of gold sparkles and snow at its origin, set by the group it sits
 *  in. Every mote's place is a function of one number, so the burst runs
 *  backward as cleanly as forward and costs nothing at all while idle. */
export const SparkleBurst = forwardRef<THREE.Group, BurstProps & Omit<React.ComponentProps<"group">, "ref">>(
  function SparkleBurst({ from, to, radius = 1.2, height = 2.5, size = 1, seed = 7, ...props }, ref) {
    const portal = useAtomValue(openPortalId)
    const points = useRef<THREE.Points>(null)
    // Drawn, invisibly, for the first couple of frames: the shader compiles
    // then, while nothing is happening, rather than as the swap starts.
    const warm = useRef(2)

    const geometry = useMemo(() => {
      const n = SPARKLES + SPIRAL + PUFFS
      const g = new THREE.BufferGeometry()
      const random = seeded(seed)
      const flight = new Float32Array(n * 4)
      const look = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        const kind = i < SPARKLES ? 0 : i < SPARKLES + SPIRAL ? 2 : 1
        const angle = random() * Math.PI * 2
        flight[i * 4] = Math.cos(angle)
        flight[i * 4 + 1] = kind === 1 ? 0.2 + random() * 0.3 : kind === 2 ? random() : 0.35 + random() * 0.9
        flight[i * 4 + 2] = Math.sin(angle)
        flight[i * 4 + 3] = kind === 1 ? 0.55 + random() * 0.5 : kind === 2 ? random() : 0.25 + random() * 0.85
        look[i * 3] = kind === 1 ? 0.4 + random() * 0.4 : 0.16 + random() * 0.26
        look[i * 3 + 1] = random()
        look[i * 3 + 2] = kind
      }
      // Positions are all made in the shader; this only sizes the draw.
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3))
      g.setAttribute("aFlight", new THREE.BufferAttribute(flight, 4))
      g.setAttribute("aLook", new THREE.BufferAttribute(look, 3))
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), Math.max(radius * 3, height))
      return g
    }, [seed, radius, height])
    useEffect(() => () => geometry.dispose(), [geometry])

    const material = useMemo(
      () =>
        new THREE.ShaderMaterial({
          vertexShader,
          fragmentShader,
          uniforms: {
            uT: { value: 0 },
            uTime: { value: 0 },
            uRadius: { value: radius },
            uHeight: { value: height },
            uSize: { value: size },
            uPxPerUnit: { value: 1 },
            uMaxPx: { value: 90 },
            uOpacity: { value: 1 },
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      [radius, height, size],
    )
    useEffect(() => () => material.dispose(), [material])

    useFrame((state, delta) => {
      const p = points.current
      if (!p) return
      if (warm.current > 0) {
        warm.current--
        p.visible = true
        material.uniforms.uOpacity.value = 0
        return
      }
      const t = festiveWindow(festiveRun.amount, from, to)
      p.visible = t > 0 && t < 1 && portal === null
      if (!p.visible) return
      const u = material.uniforms
      u.uT.value = t
      u.uTime.value += Math.min(delta, 0.1)
      u.uOpacity.value = glowShare()
      const cam = state.camera as THREE.PerspectiveCamera
      const dpr = state.gl.getPixelRatio()
      u.uPxPerUnit.value = (state.size.height * dpr * 0.5) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
      u.uMaxPx.value = 90 * dpr
    })

    return (
      <group ref={ref} {...props}>
        <points ref={points} geometry={geometry} material={material} visible={false} frustumCulled={false} raycast={() => null} />
      </group>
    )
  },
)
