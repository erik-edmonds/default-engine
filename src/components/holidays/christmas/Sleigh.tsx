import { useMemo } from 'react'
import type * as THREE from 'three'
import { useGLTF } from '@/helpers/useGLTF'

/** The sleigh with Santa in it, one painted mesh: scripts/blender/santa_team.py,
 *  packed by scripts/blender/pack-glb.mjs. Its origin is under the middle of
 *  the runners, and it faces +z. */
export const SLEIGH_URL = '/models/holidays/christmas/sleigh.glb'

export type SleighRig = {
  root: THREE.Object3D
  /** Front of the runners, where the traces to the team start. */
  hitchL: THREE.Object3D
  hitchR: THREE.Object3D
  /** Santa's gloves, where his reins start. */
  handL: THREE.Object3D
  handR: THREE.Object3D
  /** Rear tips of the runners, where the sparkle trail streams from. */
  trailL: THREE.Object3D
  trailR: THREE.Object3D
}

export function useSleigh(): SleighRig {
  const { scene } = useGLTF(SLEIGH_URL)
  return useMemo(() => {
    const root = scene.clone(true)
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.raycast = () => {}
    })
    const find = (name: string) => {
      const o = root.getObjectByName(name)
      if (!o) throw new Error(`sleigh.glb has no ${name}`)
      return o
    }
    return {
      root,
      hitchL: find('hitch_L'),
      hitchR: find('hitch_R'),
      handL: find('hand_L'),
      handR: find('hand_R'),
      trailL: find('trail_L'),
      trailR: find('trail_R'),
    }
  }, [scene])
}

useGLTF.preload(SLEIGH_URL)
