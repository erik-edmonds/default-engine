"use client"

import { useFrame } from "@react-three/fiber"
import { useRef, useState } from "react"
import * as THREE from "three"

import { LOWER } from "@/components/models/RuneStone"

/** The container the contact icon turns inside: a cylinder of fine triangular
 *  net standing in the stone's carved groove.
 *
 *  It is not there most of the time. A patch of it lights up somewhere, drifts,
 *  and goes out while another is starting; every few seconds an orange ring
 *  climbs the whole of it. Nothing of it is ever drawn over the icon: the half
 *  nearer the viewer stops short of it. Its sides stay straight: nothing moves
 *  a joint off the cylinder.
 *
 *  Triangles with barycentric corners rather than line segments, because a GL
 *  line is one device pixel wide whatever you ask for. */

const RADIUS = LOWER.r - 0.055
const FOOT = LOWER.top
const HEIGHT = 3.3
const COLS = 54
const ROWS = 34
/** How far a joint is nudged off the regular grid, in cells. At 0 it is graph
 *  paper; at 0.5 neighbours can cross. */
const JITTER = 0.36
/** Seconds between rings climbing the net. The stone breathes at the same
 *  rate (CONTACT_SEAM). */
const RING_SECONDS = 10
/** How fast the net lives against the clock. At 1 the patches came and went
 *  and the wires shivered at a pace that read as agitated. */
const NET_SPEED = 0.5
/** Patches. Each lives for about two of its own seconds out of every four or
 *  five; see LIT_SHARE. */
const PATCHES = 7
/** How much of its life a patch is lit for, against the first version. Below 1
 *  leaves more of the net dark at any moment without dimming what is lit. */
const LIT_SHARE = 0.65
/** How wide a patch spreads, against the first version. Together with
 *  LIT_SHARE this halves the lit net from what 0.8 and 1 showed: sampled over
 *  200 s of the clock, 0.65 and 0.75 light 0.49x as much of the surface, and a
 *  patch's centre still reaches full strength. */
const PATCH_SIZE = 0.75
/** Above the stone, where the near half of the net starts to go and where it
 *  has gone. The icon's lower edge, seen from above, is a little past this. */
const NEAR_TOP = [0.9, 1.4]

function hash(a: number, b: number) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s) - 0.5
}

/** `up` is the way the stone faces. Woven upright, with a hem that follows the
 *  slope, or one side would float; the shader then leans the rest. */
function weave(up: THREE.Vector3) {
  const joint = (col: number, row: number) => {
    const c = ((col % COLS) + COLS) % COLS
    const loose = row > 0 && row < ROWS ? JITTER : 0
    const beat = (hash(c + 17, row) + 0.5) * Math.PI * 2
    const angle = ((c + (row % 2) * 0.5 + hash(c, row) * 2 * loose) / COLS) * Math.PI * 2
    const rise = (row + hash(row + 91, c) * 2 * loose) / ROWS
    const x = Math.cos(angle) * RADIUS
    const z = Math.sin(angle) * RADIUS
    const hem = (-(up.x * x + up.z * z) / up.y) * (1 - rise)
    return [x, FOOT + rise * HEIGHT + hem, z, rise, loose ? beat : -1]
  }

  const count = COLS * ROWS * 6
  const position = new Float32Array(count * 3)
  const corner = new Float32Array(count * 3)
  const rise = new Float32Array(count)
  /** The same for every triangle that meets at a joint, so that they move as
   *  one. -1 holds it still: the hem stays in its groove. */
  const beat = new Float32Array(count)
  let v = 0
  const triangle = (...joints: number[][]) => {
    joints.forEach(([x, y, z, r, b], k) => {
      position.set([x, y, z], v * 3)
      corner[v * 3 + k] = 1
      rise[v] = r
      beat[v] = b
      v++
    })
  }
  for (let row = 0; row < ROWS; row++) {
    for (let c = 0; c < COLS; c++) {
      // Odd rows sit half a cell over, so the diagonal has to alternate.
      const a = joint(c, row)
      const b = joint(c + 1, row)
      const d = joint(c, row + 1)
      const e = joint(c + 1, row + 1)
      if (row % 2) {
        triangle(a, b, e)
        triangle(a, e, d)
      } else {
        triangle(a, b, d)
        triangle(b, e, d)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3))
  geometry.setAttribute("aCorner", new THREE.BufferAttribute(corner, 3))
  geometry.setAttribute("aRise", new THREE.BufferAttribute(rise, 1))
  geometry.setAttribute("aBeat", new THREE.BufferAttribute(beat, 1))
  return geometry
}

/** NOT additive, for the reason given in RuneStone: the day sky is pale. */
function netMaterial(up: THREE.Vector3, lean: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uRing: { value: 0 },
      uStrength: { value: 0 },
      uLean: { value: new THREE.Vector2(up.x / up.y, up.z / up.y).multiplyScalar(lean) },
      // Where each patch is, and how far it reaches; and how bright.
      uPatch: { value: Array.from({ length: PATCHES }, () => new THREE.Vector4()) },
      uLit: { value: new Float32Array(PATCHES) },
    },
    vertexShader: `
      attribute vec3 aCorner;
      attribute float aRise;
      attribute float aBeat;
      uniform float uTime;
      uniform float uRing;
      uniform vec2 uLean;
      uniform vec4 uPatch[${PATCHES}];
      uniform float uLit[${PATCHES}];
      varying vec3 vCorner;
      varying float vRise;
      varying float vPatch;
      varying vec3 vNormalView;
      varying vec3 vView;
      void main() {
        vec3 at = position;
        // Every joint wanders about its own spot.
        if (aBeat >= 0.0) {
          float a = ${((0.22 * Math.PI * 2) / COLS).toFixed(5)} * sin(uTime * 1.1 + aBeat);
          at.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * at.xz;
          at.y += ${((0.22 * HEIGHT) / ROWS).toFixed(5)} * sin(uTime * 0.9 + aBeat * 3.0);
        }
        vec3 outward = vec3(normalize(at.xz), 0.0).xzy;

        // Ragged, so a patch is not a circle.
        float ragged = 0.13 * sin(at.y * 6.0 + at.x * 4.0 + uTime) + 0.1 * sin(at.z * 8.0 - at.y * 3.0 - uTime * 1.3);
        float lit = 0.0;
        for (int i = 0; i < ${PATCHES}; i++) {
          float d = distance(at, uPatch[i].xyz) + ragged;
          lit = max(lit, uLit[i] * (1.0 - smoothstep(uPatch[i].w * 0.25, uPatch[i].w, d)));
        }
        // NOTHING PUSHES IT OUTWARD. A lit patch and the passing ring both used
        // to swell the net where they were, and the cylinder read as bulging.
        // The joints wander only round and up its surface, so it stays a
        // straight-sided cylinder; the light and the ring are colour alone.

        at.xz += uLean * at.y;
        vec4 mv = modelViewMatrix * vec4(at, 1.0);
        vCorner = aCorner;
        vRise = aRise;
        vPatch = lit;
        vNormalView = normalMatrix * outward;
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uRing;
      uniform float uStrength;
      varying vec3 vCorner;
      varying float vRise;
      varying float vPatch;
      varying vec3 vNormalView;
      varying vec3 vView;
      void main() {
        // Toward the viewer, or away.
        float turned = dot(normalize(vNormalView + 1e-5), normalize(vView));
        float height = vRise * ${HEIGHT.toFixed(2)};
        float clear = 1.0 - smoothstep(0.0, 0.06, turned) * smoothstep(${NEAR_TOP[0].toFixed(2)}, ${NEAR_TOP[1].toFixed(2)}, height);

        // Distance to the nearest edge, in pixels.
        vec3 px = fwidth(vCorner) + 1e-5;
        vec3 edge = smoothstep(vec3(0.0), px, vCorner);
        float wire = 1.0 - min(edge.x, min(edge.y, edge.z));
        // Where the mesh is seen end-on a cell is smaller than a pixel and the
        // wires merge into a solid bar.
        wire *= 1.0 - 0.75 * smoothstep(0.2, 0.7, max(px.x, max(px.y, px.z)));
        float knot = smoothstep(0.84, 0.97, max(vCorner.x, max(vCorner.y, vCorner.z)));

        float ring = (vRise - uRing) * 8.0;
        float pulse = exp(-min(ring * ring, 40.0));
        float rim = pow(clamp(1.0 - abs(turned), 0.0, 1.0), 4.0);

        float lit = clamp(vPatch, 0.0, 1.0);
        float fade = (1.0 - smoothstep(0.7, 1.0, vRise)) * smoothstep(-0.02, 0.04, vRise);
        float alpha = lit * (wire * 0.62 + knot * 0.5 + rim * 0.35 + 0.07)
                    + pulse * (wire * 0.34 + knot * 0.3 + rim * 0.2 + 0.05);
        vec3 colour = mix(vec3(1.2, 0.9, 0.76), vec3(1.6, 0.42, 0.08), clamp(pulse * 0.9, 0.0, 1.0));
        gl_FragColor = vec4(colour, clamp(alpha * fade * clear * uStrength, 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
  })
}

/** Where patch `i` is at `time`, and how bright. A function of the clock and
 *  nothing else, so there is nothing to keep. */
function placePatch(i: number, time: number, out: THREE.Vector4) {
  const cycle = 4 + i * 0.43
  const clock = time + i * 1.9
  const turn = Math.floor(clock / cycle)
  const life = (1.7 + (hash(turn, i + 40) + 0.5) * 0.8) * LIT_SHARE
  const age = (clock - turn * cycle) / life
  if (age >= 1) return 0
  // Either side of the icon, where it can be seen: straight behind, it would
  // be hidden, and in front the net is cut short. Alternating, so that one
  // side is never dark for long.
  const side = (turn + i) % 2 ? 1 : -1
  const angle = -Math.PI / 2 + side * (1 + hash(turn, i + 3) * 1.1) + (age - 0.5) * -0.8 * side
  const rise = 0.2 + (hash(turn + 5, i + 11) + 0.5) * 0.55 + (age - 0.5) * 0.28 * Math.sign(hash(turn, i + 23))
  out.set(Math.cos(angle) * RADIUS, FOOT + rise * HEIGHT, Math.sin(angle) * RADIUS, (0.7 + age * 0.6) * PATCH_SIZE)
  // Quick to come, slower to go.
  return Math.sin(Math.PI * Math.sqrt(age))
}

/** `light.veil` is how much of the net to show, 0 to 1, read every frame.
 *  `lean` is how much of the stone's tilt to take. */
export function BeaconNet({
  light,
  up,
  lean,
  still = false,
}: {
  light: { veil: number }
  up: THREE.Vector3
  lean: number
  still?: boolean
}) {
  const [geometry] = useState(() => weave(up))
  const [material] = useState(() => netMaterial(up, lean))
  const mesh = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>(null)

  useFrame((state) => {
    const node = mesh.current
    if (!node) return
    node.visible = light.veil > 0
    if (!node.visible) return
    // Held, one patch lit, for anyone who has asked for less motion.
    const time = still ? 0.6 : state.clock.elapsedTime * NET_SPEED
    const { uniforms } = node.material
    uniforms.uTime.value = time
    // Past the top before it starts again, so it is never seen to jump. On the
    // wall clock, so RING_SECONDS means seconds.
    const ringTime = still ? 0 : state.clock.elapsedTime
    uniforms.uRing.value = still ? -1 : ((ringTime / RING_SECONDS) % 1) * 1.4 - 0.2
    uniforms.uStrength.value = light.veil
    for (let i = 0; i < PATCHES; i++) uniforms.uLit.value[i] = placePatch(i, time, uniforms.uPatch.value[i])
  })

  return <mesh ref={mesh} geometry={geometry} material={material} renderOrder={2} frustumCulled={false} />
}
