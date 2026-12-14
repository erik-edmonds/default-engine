import { useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"

/** Calls `onSettled` once, with the island group, as soon as the island has
 *  loaded AND stopped moving.
 *
 *  The island sits behind <Suspense> and animates in (see the note on clouds
 *  in Scene.tsx), so a raycast on mount finds nothing, and one on the first
 *  frame with meshes measures it mid-flight. Watching one of its meshes'
 *  world matrices until it has held still for half a second catches both. */
export function useSettledIsland(island: React.RefObject<THREE.Group | null>, onSettled: (root: THREE.Group) => void) {
  const state = useRef({ done: false, still: 0, last: new THREE.Matrix4(), probe: null as THREE.Object3D | null })
  useFrame((_s, delta) => {
    const s = state.current
    if (s.done) return
    const root = island.current
    if (!root) return
    if (!s.probe) {
      let found: THREE.Object3D | null = null
      root.traverse((o) => {
        if (!found && (o as THREE.Mesh).isMesh) found = o
      })
      if (!found) return
      s.probe = found
      s.last.copy((found as THREE.Object3D).matrixWorld)
      return
    }
    if (s.probe.matrixWorld.equals(s.last)) s.still += delta
    else {
      s.still = 0
      s.last.copy(s.probe.matrixWorld)
    }
    if (s.still < 0.5) return
    s.done = true
    onSettled(root)
  })
}

const down = new THREE.Vector3(0, -1, 0)
const caster = new THREE.Raycaster()
// three-mesh-bvh, installed on the island by drei's <Bvh>, stops at the first
// hit when this is set, which is all a height lookup needs.
;(caster as THREE.Raycaster & { firstHitOnly?: boolean }).firstHitOnly = true

/** The top of the island at (x, z), or null where there is none. */
export function islandTop(root: THREE.Object3D, x: number, z: number): THREE.Intersection | null {
  caster.set(new THREE.Vector3(x, 60, z), down)
  caster.far = 120
  const hits = caster.intersectObject(root, true)
  return hits[0] ?? null
}
