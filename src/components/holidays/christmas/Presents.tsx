import type { ThreeElements } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useGLTF } from '@/helpers/useGLTF'

export function Presents(props: ThreeElements['group']) {
  const { nodes, materials } = useGLTF('/models/holidays/christmas/presents.glb')
  return (
    <group {...props} dispose={null}>
      <group position={[0, 1.869, 0]} scale={4.115}>
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.mesh116569604.geometry}
          material={materials.mat11}
        />
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.mesh116569604_1.geometry}
          material={materials.mat21}
        />
      </group>
      <group position={[0, 1.869, 0]} scale={4.115}>
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.mesh1852343849.geometry}
          material={materials.mat21}
        />
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.mesh1852343849_1.geometry}
          material={materials.mat11}
        />
      </group>
      <group position={[0, 1.869, 0]} scale={4.115}>
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.mesh558928348.geometry}
          material={materials.mat21}
        />
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.mesh558928348_1.geometry}
          material={materials.mat11}
        />
      </group>
      <group position={[0, 1.869, 0]} scale={4.115}>
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.mesh302406045.geometry}
          material={materials.mat21}
        />
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.mesh302406045_1.geometry}
          material={materials.mat11}
        />
      </group>
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1839540034.geometry}
        material={materials.mat20}
        position={[0, 1.869, 0]}
        scale={4.115}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group749557293.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1886123043.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1997243227.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1394401119.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group50202175.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1506610241.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1810399806.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1014801629.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group694093664.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group2127621422.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group252728289.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group2102715332.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1468561426.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group238339393.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group927125873.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group581160294.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1040276333.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1363499041.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1779486328.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1262929608.geometry}
        material={materials.mat10}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1199445894.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1540346602.geometry}
        material={materials.mat10}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1846254031.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group2013220817.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group743821925.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1999514590.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group892879711.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group93112025.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group724970721.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group486113820.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1319844093.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group2095040132.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1708232292.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1473319347.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1941880835.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1382114713.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1090543379.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group986804943.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1064034522.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group778707281.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group646554833.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group2017105452.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group427447622.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group2137110011.geometry}
        material={materials['mat21.001']}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group303559926.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1081129356.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1787484687.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group303251174.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group959369682.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1243407255.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group684442141.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group519854699.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1427677279.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1365439778.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group270527944.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group834327646.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1049143103.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group2004466250.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group212905253.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group501011458.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group965031985.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group2133792783.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group629864216.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group901926879.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group123061128.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group647235397.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group1421371305.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group158430352.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.group813740057.geometry}
        material={materials.mat8}
        position={[1.062, 0.355, 0]}
        scale={0.665}
      />
    </group>
  )
}

/** The ground under the model: its height at (x, z), all in the model's own
 *  space, or null where there is none. */
export type PresentsGround = (x: number, z: number) => number | null

/** The steepest a gift is tilted to lie flat on the sand, as a slope. */
const MOST_TILT = Math.tan(0.35)
/** Pressed this far into the ground, model units, so a corner on a bump in the
 *  sand never shows a sliver of daylight under it. */
const SINK = 0.02

const flat = new THREE.Vector3(0, 1, 0)

/** The same model as <Presents>, drawn in six meshes instead of 74.
 *
 *  presents.glb is the pine and its pile of gifts as 74 separate meshes over
 *  six materials, so drawn as exported it costs 74 draw calls (twice that
 *  with its shadow) for one decoration. Here every mesh's transform is baked
 *  into a copy of its geometry and the copies are merged per material, once.
 *  Unindexed throughout, because mergeGeometries needs every input alike and
 *  the export mixes indexed and unindexed.
 *
 *  Given `ground`, each part is first set down on it, because the model is
 *  flat underneath and the beach is not: the pile runs a couple of units
 *  across sand that slopes toward the sea, so one height for all of it
 *  leaves most of it in the air. The tree (every mesh standing over the
 *  model's origin: trunk, tiers, star) drops upright onto the lowest ground
 *  under its trunk. Each gift, with its lid, ribbons, bow and anything
 *  stacked on it, is a stack, found by footprint, and lies on the ground
 *  under it: tilted to the slope across its corners and lowered so none of
 *  them floats. */
export function PresentsMerged({ ground, ...props }: ThreeElements['group'] & { ground?: PresentsGround }) {
  const { scene } = useGLTF('/models/holidays/christmas/presents.glb')
  const parts = useMemo(() => {
    scene.updateMatrixWorld(true)
    const meshes: { mesh: THREE.Mesh; box: THREE.Box3 }[] = []
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) meshes.push({ mesh, box: new THREE.Box3().setFromObject(mesh) })
    })

    const placed = ground ? settle(meshes.map((m) => m.box), ground) : null

    const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>()
    meshes.forEach(({ mesh }, i) => {
      const g = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld)
      if (placed) g.applyMatrix4(placed[i])
      // Only what every material needs: no stray uv2 or colour sets to make
      // mergeGeometries refuse a pair.
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name)
      const m = mesh.material as THREE.Material
      const list = byMaterial.get(m) ?? []
      list.push(g)
      byMaterial.set(m, list)
    })
    return [...byMaterial].map(([material, list]) => {
      const hasUv = list.every((g) => g.attributes.uv)
      if (!hasUv) for (const g of list) g.deleteAttribute('uv')
      const merged = mergeGeometries(list) as THREE.BufferGeometry
      for (const g of list) g.dispose()
      return { material, geometry: merged }
    })
  }, [scene, ground])
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts])
  return (
    <group {...props} dispose={null}>
      {parts.map((p, i) => (
        <mesh key={i} castShadow receiveShadow geometry={p.geometry} material={p.material} raycast={() => null} />
      ))}
    </group>
  )
}

/** One transform per mesh that sets its part of the model down on `ground`. */
function settle(boxes: THREE.Box3[], ground: PresentsGround): THREE.Matrix4[] {
  const n = boxes.length
  const overOrigin = (b: THREE.Box3) => b.min.x <= 0 && b.max.x >= 0 && b.min.z <= 0 && b.max.z >= 0
  const tree = boxes.map(overOrigin)

  // Stacks: a mesh whose centre lies over another's footprint goes with it.
  const parent = boxes.map((_b, i) => i)
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  const centre = boxes.map((b) => b.getCenter(new THREE.Vector3()))
  for (let i = 0; i < n; i++) {
    if (tree[i]) continue
    for (let k = 0; k < n; k++) {
      if (k === i || tree[k]) continue
      const b = boxes[k]
      const c = centre[i]
      if (c.x >= b.min.x && c.x <= b.max.x && c.z >= b.min.z && c.z <= b.max.z) parent[find(i)] = find(k)
    }
  }
  const stacks = new Map<number, number[]>()
  for (let i = 0; i < n; i++) {
    const key = tree[i] ? -1 : find(i)
    stacks.set(key, [...(stacks.get(key) ?? []), i])
  }

  const out: THREE.Matrix4[] = boxes.map(() => new THREE.Matrix4())
  for (const [key, members] of stacks) {
    // Its footprint is what touches the ground: the tree's trunk, a gift's box.
    const foot = new THREE.Box3()
    for (const i of members) if (boxes[i].min.y < 0.05) foot.union(boxes[i])
    if (foot.isEmpty()) for (const i of members) foot.union(boxes[i])
    const x0 = foot.min.x, x1 = foot.max.x, z0 = foot.min.z, z1 = foot.max.z
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
    const h = [ground(x0, z0), ground(x1, z0), ground(x0, z1), ground(x1, z1)]
    const hc = ground(cx, cz)
    if (hc === null || h.some((v) => v === null)) {
      if (hc !== null) for (const i of members) out[i].makeTranslation(0, hc - SINK, 0)
      continue
    }
    const [a, b, c, d] = h as number[]
    const m = new THREE.Matrix4()
    if (key === -1) {
      // Upright, on the lowest of it.
      m.makeTranslation(0, Math.min(a, b, c, d, hc) - SINK, 0)
    } else {
      const clamp = (s: number) => Math.max(-MOST_TILT, Math.min(MOST_TILT, s))
      const sx = clamp((b + d - a - c) / (2 * Math.max(x1 - x0, 1e-3)))
      const sz = clamp((c + d - a - b) / (2 * Math.max(z1 - z0, 1e-3)))
      const mid = (a + b + c + d) / 4
      // How far below the plane the lowest corner (or the middle) is: the
      // stack comes down that much more, so it rests on it.
      const plane = (x: number, z: number) => mid + sx * (x - cx) + sz * (z - cz)
      const under = Math.max(
        0,
        plane(x0, z0) - a,
        plane(x1, z0) - b,
        plane(x0, z1) - c,
        plane(x1, z1) - d,
        mid - hc,
      )
      const tilt = new THREE.Quaternion().setFromUnitVectors(flat, new THREE.Vector3(-sx, 1, -sz).normalize())
      m.makeTranslation(cx, mid - under - SINK, cz)
        .multiply(new THREE.Matrix4().makeRotationFromQuaternion(tilt))
        .multiply(new THREE.Matrix4().makeTranslation(-cx, 0, -cz))
    }
    for (const i of members) out[i].copy(m)
  }
  return out
}

useGLTF.preload('/models/holidays/christmas/presents.glb')
