"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { useAtomValue } from "jotai"
import * as THREE from "three"
import { RUDOLPH_NOSE_GLOW, useReindeerTeam, type ReindeerRig } from "@/components/holidays/christmas/Reindeer"
import { useSleigh, type SleighRig } from "@/components/holidays/christmas/Sleigh"
import { SparkleBurst } from "@/components/canvas/SparkleBurst"
import { SleighTrail, type TrailHandle } from "@/components/canvas/SleighTrail"
import { SLEIGH_FLIGHT as F, SWAP } from "@/config/christmas"
import { festiveRun, festiveWindow } from "@/helpers/festive"
import { openPortalId } from "@/helpers/StateProvider"

/** Rudolph is the ninth: four pairs behind him, 0 and 1 nearest the sleigh. */
const TEAM = 9
const RUDOLPH = 8

/** The loop: a closed curve through points on the ellipse, low at the front
 *  (theta 0, the camera's side) and high at the back. */
function loopCurve() {
  const pts: THREE.Vector3[] = []
  const n = 16
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2
    const back = (1 - Math.cos(th)) / 2
    pts.push(
      new THREE.Vector3(
        F.center.x + F.radius.x * Math.sin(th),
        F.altitude.front + (F.altitude.back - F.altitude.front) * back + 0.35 * Math.sin(2 * th),
        F.center.z + F.radius.z * Math.cos(th),
      ),
    )
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, "centripetal")
  curve.arcLengthDivisions = 1200
  curve.updateArcLengths()
  return curve
}

/** Reins: thin four-sided tubes, each span a little slack (a quadratic
 *  dipping `sag` of its length at the middle). All of them one geometry,
 *  rewritten in place every frame, so they follow the gallop and the turns. */
const SEGMENTS = 8
const SIDES = 4
function reinGeometry(spans: number) {
  const ring = (SEGMENTS + 1) * SIDES
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(spans * ring * 3), 3).setUsage(THREE.DynamicDrawUsage))
  const index: number[] = []
  for (let s = 0; s < spans; s++) {
    for (let k = 0; k < SEGMENTS; k++) {
      for (let j = 0; j < SIDES; j++) {
        const a = s * ring + k * SIDES + j
        const b = s * ring + k * SIDES + ((j + 1) % SIDES)
        index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES)
      }
    }
  }
  g.setIndex(index)
  return g
}

const UP = new THREE.Vector3(0, 1, 0)
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _p = new THREE.Vector3()
const _d = new THREE.Vector3()
const _s1 = new THREE.Vector3()
const _s2 = new THREE.Vector3()

function writeSpan(pos: THREE.BufferAttribute, span: number, a: THREE.Vector3, b: THREE.Vector3, radius: number) {
  const len = a.distanceTo(b)
  _c.addVectors(a, b).multiplyScalar(0.5).addScaledVector(UP, -2 * F.rein.sag * len)
  const base = span * (SEGMENTS + 1) * SIDES
  for (let k = 0; k <= SEGMENTS; k++) {
    const t = k / SEGMENTS
    const u = 1 - t
    _p.set(0, 0, 0).addScaledVector(a, u * u).addScaledVector(_c, 2 * u * t).addScaledVector(b, t * t)
    _d.subVectors(_c, a).multiplyScalar(2 * u).addScaledVector(_s2.subVectors(b, _c), 2 * t)
    _s1.crossVectors(_d, UP)
    if (_s1.lengthSq() < 1e-10) _s1.set(1, 0, 0)
    _s1.normalize()
    _s2.crossVectors(_s1, _d).normalize()
    for (let j = 0; j < SIDES; j++) {
      const th = (j / SIDES) * Math.PI * 2 + Math.PI / 4
      const cx = Math.cos(th) * radius
      const cy = Math.sin(th) * radius
      pos.setXYZ(base + k * SIDES + j, _p.x + _s1.x * cx + _s2.x * cy, _p.y + _s1.y * cx + _s2.y * cy, _p.z + _s1.z * cx + _s2.z * cy)
    }
  }
}

type Span = [THREE.Object3D, THREE.Object3D, number]

type Member = { obj: THREE.Object3D; ahead: number; side: number; order: number }
type Flight = {
  team: ReindeerRig[]
  sleigh: SleighRig
  members: Member[]
  spans: Span[]
  curve: THREE.CatmullRomCurve3
  length: number
}

/** The frame at one point of the loop, written by frameAt: position, the
 *  axes (forward along the curve, up tipped into the turn, x to the left)
 *  and the rotation they make. */
const AT = {
  p: new THREE.Vector3(),
  t: new THREE.Vector3(),
  t2: new THREE.Vector3(),
  up: new THREE.Vector3(),
  x: new THREE.Vector3(),
  y: new THREE.Vector3(),
  m: new THREE.Matrix4(),
}

/** Fills AT for `u` of the way round the loop (any number; it wraps). */
function frameAt(curve: THREE.CatmullRomCurve3, length: number, u: number) {
  const w = ((u % 1) + 1) % 1
  curve.getPointAt(w, AT.p)
  curve.getTangentAt(w, AT.t)
  curve.getTangentAt((w + 0.6 / length) % 1, AT.t2)
  // dT/ds, flattened: it points at the centre of the turn, as long as one
  // over the turn's radius, so the lean is strongest where the turn is
  // tightest.
  AT.t2.sub(AT.t).divideScalar(0.6)
  AT.t2.y = 0
  AT.up.copy(UP).addScaledVector(AT.t2, F.bank).normalize()
  AT.x.crossVectors(AT.up, AT.t).normalize()
  AT.y.crossVectors(AT.t, AT.x)
  AT.m.makeBasis(AT.x, AT.y, AT.t)
}

/** easeOutBack: a pop with a little overshoot. */
function pop(q: number) {
  const c = 1.7
  return q <= 0 ? 0 : 1 + (c + 1) * Math.pow(q - 1, 3) + c * Math.pow(q - 1, 2)
}

/** Santa's sleigh and his nine reindeer, flying a loop round the island
 *  while Christmas mode is on (SLEIGH_FLIGHT). They come out of a burst of
 *  gold sparkles, Rudolph first and the sleigh last, a gold trail streams
 *  off the runners, and they go back into the sparkles when the mode goes
 *  off. All nine gallop from one clock, so every stride lands together. */
export function SantaFlight() {
  const portal = useAtomValue(openPortalId)
  const team = useReindeerTeam(TEAM, RUDOLPH)
  const sleigh = useSleigh()
  const group = useRef<THREE.Group>(null)
  const burst = useRef<THREE.Group>(null)
  const trail = useRef<TrailHandle | null>(null)
  const warm = useRef(2)
  const travelled = useRef(0)
  const clock = useRef(0)
  const reinMesh = useRef<THREE.Mesh>(null)

  const curve = useMemo(() => loopCurve(), [])

  // Who flies where: model units ahead of the sleigh's centre, and to the
  // side (+x is the team's left). `order` is when each pops in: Rudolph
  // first, the sleigh last.
  const members = useMemo(() => {
    const list: Member[] = []
    F.rows.forEach((ahead, row) => {
      list.push({ obj: team[row * 2].root, ahead, side: F.pairSpread, order: 4 - row })
      list.push({ obj: team[row * 2 + 1].root, ahead, side: -F.pairSpread, order: 4 - row })
    })
    list.push({ obj: team[RUDOLPH].root, ahead: F.rudolph, side: 0, order: 0 })
    list.push({ obj: sleigh.root, ahead: 0, side: 0, order: 5 })
    return list
  }, [team, sleigh])

  // The reins. Two traces run from the sleigh's runners up the outside of
  // each column, through the outer ring of every pair, to Rudolph; a short
  // strap joins the two of each pair; and Santa's own pair runs from his
  // hands to the pair nearest him.
  const spans = useMemo(() => {
    const list: Span[] = []
    const left = (row: number) => team[row * 2]
    const right = (row: number) => team[row * 2 + 1]
    for (const [hitch, ring, deer] of [
      [sleigh.hitchL, (r: ReindeerRig) => r.ringL, left],
      [sleigh.hitchR, (r: ReindeerRig) => r.ringR, right],
    ] as const) {
      let from: THREE.Object3D = hitch
      for (let row = 0; row < F.rows.length; row++) {
        const to = ring(deer(row))
        list.push([from, to, 1])
        from = to
      }
      list.push([from, ring(team[RUDOLPH]), 1])
    }
    for (let row = 0; row < F.rows.length; row++) list.push([left(row).ringR, right(row).ringL, 0.8])
    list.push([sleigh.handL, left(0).collar, 0.7])
    list.push([sleigh.handR, right(0).collar, 0.7])
    return list
  }, [team, sleigh])

  const reins = useMemo(() => reinGeometry(spans.length), [spans])
  useEffect(() => () => reins.dispose(), [reins])
  const reinMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: "#5e1216", roughness: 0.55, flatShading: true }), [])
  useEffect(() => () => reinMaterial.dispose(), [reinMaterial])

  // Everything the frame loop moves, handed over through a ref: it writes to
  // these every frame, which is what it is for.
  const flight = useRef<Flight | null>(null)
  useEffect(() => {
    flight.current = { team, sleigh, members, spans, curve, length: curve.getLength() }
    trail.current = { sources: [sleigh.trailL, sleigh.trailR], strength: 0 }
  }, [team, sleigh, members, spans, curve])

  // Posing the team every frame is this loop's whole job: the rule cannot
  // tell that these Object3Ds are scene objects rather than React state, even
  // reached through a ref, the way Snow.tsx and SparkleBurst.tsx reach their
  // materials.
  /* eslint-disable react-hooks/immutability */
  useFrame((_state, delta) => {
    const g = group.current
    const f = flight.current
    if (!g || !f) return
    const dt = Math.min(delta, 0.1)
    const show = festiveWindow(festiveRun.amount, SWAP.team[0], SWAP.team[1])
    const warming = warm.current > 0
    if (warming) warm.current--
    g.visible = warming || (show > 0 && portal === null)
    if (trail.current) trail.current.strength = 0
    if (!g.visible) return

    travelled.current += F.speed * dt
    clock.current += dt
    const lead = travelled.current / f.length
    const s = F.scale

    for (const m of f.members) {
      const grow = warming ? 1e-4 : pop(Math.min(1, Math.max(0, (show - m.order * 0.08) / 0.56)))
      m.obj.visible = grow > 0
      frameAt(f.curve, f.length, lead + (m.ahead * s) / f.length)
      m.obj.position.copy(AT.p).addScaledVector(AT.x, m.side * s).addScaledVector(AT.y, -F.body * s)
      m.obj.quaternion.setFromRotationMatrix(AT.m)
      m.obj.scale.setScalar(s * Math.max(grow, 1e-4))
    }
    // The sleigh rides a little behind the team's stride.
    f.sleigh.root.position.addScaledVector(AT.y, 0.03 * Math.sin(clock.current * 7.5 - 1.2))

    for (const r of f.team) r.mixer.setTime(clock.current)
    const nose = f.team[RUDOLPH].nose
    if (nose) nose.emissiveIntensity = RUDOLPH_NOSE_GLOW * (0.85 + 0.2 * Math.sin(clock.current * 3.2))

    for (const m of f.members) m.obj.updateMatrixWorld(true)
    const mesh = reinMesh.current
    if (mesh) {
      const pos = mesh.geometry.attributes.position as THREE.BufferAttribute
      f.spans.forEach(([from, to, thick], i) => {
        from.getWorldPosition(_a)
        to.getWorldPosition(_b)
        writeSpan(pos, i, _a, _b, F.rein.radius * thick)
      })
      pos.needsUpdate = true
    }

    // The burst rides along with the middle of the team.
    const b = burst.current
    if (b) {
      frameAt(f.curve, f.length, lead + (F.rudolph * 0.5 * s) / f.length)
      b.position.copy(AT.p).addScaledVector(UP, -0.7)
    }
    if (trail.current && !warming) trail.current.strength = Math.min(1, Math.max(0, (show - 5 * 0.08) / 0.56))
  })
  /* eslint-enable react-hooks/immutability */

  return (
    <>
      <group ref={group} name="sleigh-team" visible={false}>
        {team.map((r, i) => (
          <primitive key={i} object={r.root} />
        ))}
        <primitive object={sleigh.root} />
        <mesh ref={reinMesh} geometry={reins} material={reinMaterial} frustumCulled={false} raycast={() => null} />
      </group>
      <group ref={burst}>
        <SparkleBurst from={SWAP.team[0] - 0.04} to={SWAP.team[1] - 0.02} radius={2.4} height={1.6} size={1.3} seed={53} />
      </group>
      <SleighTrail handle={trail} />
    </>
  )
}
