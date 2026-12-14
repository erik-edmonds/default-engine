"use client"

import { Suspense, useRef, useState } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { PresentsMerged, type PresentsGround } from "@/components/holidays/christmas/Presents"
import { BLANKET_GROUND, SWAP, TREE_SPOT } from "@/config/christmas"
import { festiveRun, festiveWindow } from "@/helpers/festive"
import { islandTop, useSettledIsland } from "@/helpers/settledIsland"

type Placed = { y: number; ground: PresentsGround }

/** The pine with presents, standing where the near palm stands (the palms
 *  step aside for it in Christmas mode). Set down once the island has
 *  settled: its height from the beach under the trunk, and every gift onto
 *  the sand under it (see PresentsMerged), measured against the beach's own
 *  ground mesh so nothing ends up perched on the chair. Spins up from its
 *  base out of the near palm's burst (SWAP), and is not drawn at all when
 *  off. */
export function ChristmasTree({ island }: { island: React.RefObject<THREE.Group | null> }) {
  const [placed, setPlaced] = useState<Placed | null>(null)
  useSettledIsland(island, (root) => {
    const beach = root.getObjectByName(BLANKET_GROUND) ?? root
    const trunk = islandTop(beach, TREE_SPOT.x, TREE_SPOT.z)
    if (!trunk) return
    const y = trunk.point.y
    // Model space to the world, at the size it settles at: where each gift
    // stands is measured there, then handed back in the model's own units.
    const toWorld = new THREE.Matrix4().compose(
      new THREE.Vector3(TREE_SPOT.x, y, TREE_SPOT.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), TREE_SPOT.yaw),
      new THREE.Vector3().setScalar(TREE_SPOT.scale),
    )
    const p = new THREE.Vector3()
    const ground: PresentsGround = (x, z) => {
      p.set(x, 0, z).applyMatrix4(toWorld)
      const hit = islandTop(beach, p.x, p.z)
      return hit ? (hit.point.y - y) / TREE_SPOT.scale : null
    }
    setPlaced({ y, ground })
  })
  const group = useRef<THREE.Group>(null)
  // Drawn at a speck for a couple of frames once the merged meshes are in,
  // so their shaders compile before the swap rather than stalling it.
  const warm = useRef(2)
  useFrame(() => {
    const g = group.current
    if (!g) return
    if (warm.current > 0) {
      let loaded = false
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) loaded = true
      })
      if (loaded) {
        warm.current--
        g.visible = true
        g.scale.setScalar(1e-4)
        return
      }
    }
    const q = festiveWindow(festiveRun.amount, SWAP.tree[0], SWAP.tree[1])
    g.visible = q > 0.001
    // Up out of the near palm's burst with a little overshoot (easeOutBack),
    // unwinding the last of a turn and a half as it lands, so it has mostly
    // stopped turning before the gifts are big enough to sweep anything.
    const c = 1.7
    const k = 1 + (c + 1) * Math.pow(q - 1, 3) + c * Math.pow(q - 1, 2)
    g.scale.setScalar(TREE_SPOT.scale * Math.max(k, 0))
    g.rotation.y = TREE_SPOT.yaw - Math.pow(1 - q, 3) * 3 * Math.PI
  })
  if (!placed) return null
  return (
    <group ref={group} name="christmas-tree" position={[TREE_SPOT.x, placed.y, TREE_SPOT.z]} rotation={[0, TREE_SPOT.yaw, 0]} visible={false}>
      <Suspense fallback={null}>
        <PresentsMerged ground={placed.ground} />
      </Suspense>
    </group>
  )
}
