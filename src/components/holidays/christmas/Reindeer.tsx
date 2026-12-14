import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { SkeletonUtils } from 'three-stdlib'
import { useGLTF } from '@/helpers/useGLTF'

/** Painted, harnessed and rigged by scripts/blender/santa_team.py, packed by
 *  scripts/blender/pack-glb.mjs. One reindeer with a looping "Fly" clip; the
 *  team is made of copies of it. */
export const REINDEER_URL = '/models/holidays/christmas/reindeer.glb'

/** Rudolph's nose: red, and lit from within, well over the bloom threshold
 *  (0.9) so it haloes in the dark. SantaFlight pulses `emissiveIntensity`. */
export const RUDOLPH_NOSE_GLOW = 3.2

export type ReindeerRig = {
  /** The copy itself, placed by whoever flies it. */
  root: THREE.Object3D
  mixer: THREE.AnimationMixer
  /** The Fly cycle. */
  clip: THREE.AnimationClip
  /** Where the reins attach: the gold rings either side of the girth band,
   *  and the collar's bell. They ride on the chest and neck bones, so they
   *  move with the gallop. */
  ringL: THREE.Object3D
  ringR: THREE.Object3D
  collar: THREE.Object3D
  /** Rudolph's own nose material; the others share the model's. */
  nose: THREE.MeshStandardMaterial | null
}

function build(scene: THREE.Object3D, clip: THREE.AnimationClip, rudolph: boolean): ReindeerRig {
  // Per copy, bones included: the cached scene's skeleton can only be posed
  // one way at a time (see Seagull.tsx).
  const root = SkeletonUtils.clone(scene)
  let nose: THREE.MeshStandardMaterial | null = null
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh
    if (!mesh.isMesh) return
    // The legs swing well outside the bind pose's bounds, and the sky is
    // where they fly: never culled, never hit by the cursor's rays.
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    const mat = mesh.material as THREE.MeshStandardMaterial
    if (rudolph && mat.name === 'Nose') {
      nose = new THREE.MeshStandardMaterial({
        name: 'RudolphNose',
        color: '#ff2a1c',
        emissive: '#ff1a0c',
        emissiveIntensity: RUDOLPH_NOSE_GLOW,
        roughness: 0.35,
        flatShading: true,
      })
      mesh.material = nose
    }
  })
  const find = (name: string) => {
    const o = root.getObjectByName(name)
    if (!o) throw new Error(`reindeer.glb has no ${name}`)
    return o
  }
  const mixer = new THREE.AnimationMixer(root)
  return { root, mixer, clip, ringL: find('ring_L'), ringR: find('ring_R'), collar: find('collar'), nose }
}

/** `count` reindeer, the one at `rudolph` with the glowing nose. */
export function useReindeerTeam(count: number, rudolph: number): ReindeerRig[] {
  const { scene, animations } = useGLTF(REINDEER_URL)
  const team = useMemo(() => {
    const clip = animations.find((a) => a.name === 'Fly') ?? animations[0]
    return Array.from({ length: count }, (_, i) => build(scene, clip, i === rudolph))
  }, [scene, animations, count, rudolph])
  // Started and stopped here rather than where the team is built: React's
  // development double mount runs this cleanup once before the real mount,
  // and a mixer stopped then would never have been started again.
  useEffect(() => {
    for (const r of team) r.mixer.clipAction(r.clip).play()
    return () => {
      for (const r of team) r.mixer.stopAllAction()
    }
  }, [team])
  useEffect(() => () => team.forEach((r) => r.nose?.dispose()), [team])
  return team
}

useGLTF.preload(REINDEER_URL)
