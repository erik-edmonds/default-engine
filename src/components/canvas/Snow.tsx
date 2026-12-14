"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { useAtomValue } from "jotai"
import * as THREE from "three"
import { SNOW_BOX, SNOW_COUNT, SNOW_FLAKE_SIZE, SNOW_MAX_PX } from "@/config/christmas"
import { festiveRun } from "@/helpers/festive"
import { useQuality } from "@/helpers/quality"
import { glowShare } from "@/helpers/stage"
import { openPortalId } from "@/helpers/StateProvider"

/** One six-armed crystal, drawn once to a small canvas: the reference video's
 *  snowflake sprite, made here rather than shipped as a PNG. Near flakes show
 *  the shape; far ones are a few pixels and read as dots, as in the video. */
function flakeTexture() {
  const size = 64
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = size
  const ctx = canvas.getContext("2d")!
  ctx.translate(size / 2, size / 2)
  ctx.strokeStyle = "#ffffff"
  ctx.lineCap = "round"
  ctx.shadowColor = "rgba(255,255,255,0.9)"
  ctx.shadowBlur = 4
  const arm = 24
  for (let i = 0; i < 6; i++) {
    ctx.save()
    ctx.rotate((i * Math.PI) / 3)
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, -arm)
    ctx.stroke()
    ctx.lineWidth = 2.2
    for (const [at, len] of [[0.45, 7], [0.72, 5]]) {
      const y = -arm * at
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(-len * 0.75, y - len * 0.75)
      ctx.moveTo(0, y)
      ctx.lineTo(len * 0.75, y - len * 0.75)
      ctx.stroke()
    }
    ctx.restore()
  }
  ctx.beginPath()
  ctx.arc(0, 0, 4, 0, Math.PI * 2)
  ctx.fillStyle = "#ffffff"
  ctx.fill()
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.NoColorSpace
  return t
}

const vertexShader = /* glsl */ `
  attribute vec4 aMotion;   // drift x, fall speed, drift z, phase
  attribute float aSize;
  uniform float uTime;
  uniform vec3 uCamera;
  uniform vec3 uBox;
  uniform float uPxPerUnit;
  uniform float uMaxPx;
  varying float vSpin;
  varying float vFade;
  void main() {
    // The reference moves each flake by a constant velocity and puts it back
    // at the top once it has fallen through the ground. Same here, on the
    // GPU: spawn plus velocity times time, folded into a box that travels
    // with the camera, so the camera is always inside the snowfall.
    vec3 p = position * uBox + vec3(aMotion.x, -aMotion.y, aMotion.z) * uTime;
    // A slow sway on top, so no flake falls in a dead straight line.
    p.x += sin(uTime * 0.7 + aMotion.w) * 0.35;
    p.z += cos(uTime * 0.55 + aMotion.w * 1.3) * 0.35;
    vec3 rel = mod(p - uCamera + uBox * 0.5, uBox) - uBox * 0.5;
    vec4 mv = viewMatrix * vec4(uCamera + rel, 1.0);
    gl_Position = projectionMatrix * mv;
    float depth = max(-mv.z, 0.01);
    gl_PointSize = min(aSize * uPxPerUnit / depth, uMaxPx);
    vSpin = aMotion.w * 3.0;
    // Out at the box's walls, where a flake wraps to the far side, and right
    // in front of the lens, where it would be a smear rather than a flake.
    vec3 edge = abs(rel) / (uBox * 0.5);
    vFade = (1.0 - smoothstep(0.8, 1.0, max(max(edge.x, edge.y), edge.z))) * smoothstep(0.5, 1.8, depth);
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying float vSpin;
  varying float vFade;
  void main() {
    // Each flake turned to its own angle, so the crystals don't all line up.
    vec2 c = gl_PointCoord - 0.5;
    float s = sin(vSpin);
    float k = cos(vSpin);
    c = mat2(k, -s, s, k) * c;
    float a = texture2D(uMap, c + 0.5).a * uOpacity * vFade;
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor, a);
  }
`

/** A small seeded generator, so the flakes are scattered the same way on
 *  every build of the geometry and building it is a pure function of the
 *  count. (mulberry32) */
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

/** Christmas snow falling over the island. */
export function Snow() {
  const { level } = useQuality()
  const count = SNOW_COUNT[level]
  const portal = useAtomValue(openPortalId)
  const points = useRef<THREE.Points>(null)
  const camera = useThree((s) => s.camera)

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const spawn = new Float32Array(count * 3)
    const motion = new Float32Array(count * 4)
    const size = new Float32Array(count)
    const random = seeded(1225)
    for (let i = 0; i < count; i++) {
      spawn[i * 3] = random()
      spawn[i * 3 + 1] = random()
      spawn[i * 3 + 2] = random()
      motion[i * 4] = (random() - 0.5) * 0.3
      motion[i * 4 + 1] = 0.45 + random() * 0.55
      motion[i * 4 + 2] = (random() - 0.5) * 0.3
      motion[i * 4 + 3] = random() * Math.PI * 2
      size[i] = SNOW_FLAKE_SIZE * (0.6 + random() * 0.8)
    }
    g.setAttribute("position", new THREE.BufferAttribute(spawn, 3))
    g.setAttribute("aMotion", new THREE.BufferAttribute(motion, 4))
    g.setAttribute("aSize", new THREE.BufferAttribute(size, 1))
    return g
  }, [count])
  useEffect(() => () => geometry.dispose(), [geometry])

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uCamera: { value: new THREE.Vector3() },
          uBox: { value: new THREE.Vector3(...SNOW_BOX) },
          uPxPerUnit: { value: 1 },
          uMaxPx: { value: SNOW_MAX_PX },
          uMap: { value: flakeTexture() },
          uOpacity: { value: 0 },
          // Under the bloom threshold (0.9) on purpose: white snow at 1.0
          // haloed like a field of tiny lights.
          uColor: { value: new THREE.Color(0.8, 0.82, 0.86) },
        },
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    [],
  )
  useEffect(
    () => () => {
      ;(material.uniforms.uMap.value as THREE.Texture).dispose()
      material.dispose()
    },
    [material],
  )

  useFrame((state, delta) => {
    const p = points.current
    if (!p) return
    const material = p.material as THREE.ShaderMaterial
    const opacity = 0.7 * festiveRun.amount * glowShare()
    p.visible = opacity > 0.002 && portal === null
    if (!p.visible) return
    const u = material.uniforms
    u.uTime.value += Math.min(delta, 0.1)
    u.uOpacity.value = opacity
    u.uCamera.value.copy(camera.position)
    // Pixels per world unit at depth 1: half the drawing buffer's height over
    // tan(fov / 2), so a flake's world size comes out right at any lens.
    const cam = camera as THREE.PerspectiveCamera
    const dpr = state.gl.getPixelRatio()
    u.uPxPerUnit.value = (state.size.height * dpr * 0.5) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    u.uMaxPx.value = SNOW_MAX_PX * dpr
  })

  // Never caught by a pointer ray: the snow must not get between a click and
  // the island.
  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} raycast={() => null} visible={false} />
}
