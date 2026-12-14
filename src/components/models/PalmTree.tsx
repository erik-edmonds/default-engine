import React, { useRef, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useAnimations } from '@react-three/drei'
import { useGLTF } from '@/helpers/useGLTF'
import { useFrame, useGraph, useThree, type ThreeElements } from '@react-three/fiber'
import { SkeletonUtils } from 'three-stdlib'

import { SparkleBurst } from '@/components/canvas/SparkleBurst'
import { BLANKET_GROUND, SWAP } from '@/config/christmas'
import { islandTop } from '@/helpers/settledIsland'
import { festiveRun, festiveWindow } from '@/helpers/festive'
import { useShadows } from '@/helpers/useShadows'

type PalmProps = Omit<ThreeElements['group'], 'position' | 'rotation' | 'scale'> & {
  position: [number, number, number]
  rotation: [number, number, number]
  scale: number
  windOffset?: number
}

const UP = new THREE.Vector3(0, 1, 0)
const spin = new THREE.Quaternion()
const held = new THREE.Vector3()
const moved = new THREE.Vector3()
const MOUNTED = ['Object_56', 'Object_58', 'Object_60', 'Object_62', 'Object_64', 'Object_66', 'Object_68', 'Object_70', 'Object_72', 'Object_74']

/** Where the trunk meets the ground, in the palm group's own space: the
 *  middle of the lowest few centimetres of the mounted meshes as they are
 *  drawn (skinned, in the world), carried back into the group. */
function trunkFoot(group: THREE.Group, nodes: Record<string, THREE.SkinnedMesh>) {
  const v = new THREE.Vector3()
  const points: THREE.Vector3[] = []
  for (const name of MOUNTED) {
    const mesh = group.getObjectByName(name) as THREE.SkinnedMesh | undefined
    if (!mesh?.isSkinnedMesh || !nodes[name]) continue
    const count = mesh.geometry.attributes.position.count
    for (let i = 0; i < count; i++) points.push(mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).clone())
  }
  if (points.length === 0) return null
  const low = Math.min(...points.map((p) => p.y))
  const base = points.filter((p) => p.y < low + 0.12)
  const at = new THREE.Vector3()
  for (const p of base) at.add(p)
  at.divideScalar(base.length).setY(low)
  return group.worldToLocal(at)
}

export function PalmTree({ windOffset = 0, position, rotation, scale, ...props }: PalmProps) {
  const group = useRef<THREE.Group>(null)
  const { scene, materials, animations } = useGLTF('/models/palmtree.glb')
  // Cloned per instance, for exactly the reason spelled out in Seagull.tsx:
  // useGLTF caches `nodes` globally per URL, so three <PalmTree>s would each
  // mount the SAME GLTF_created_2_rootJoint below -- and three.js detaches an
  // Object3D from its old parent when it is re-added, so only the last palm
  // mounted would be posed and the other two would collapse. Cloning
  // (bone-remapping included) and rebuilding `nodes` from the clone gives each
  // copy its own skeleton. Materials and geometry stay shared by reference,
  // which is what keeps three palms cheap.
  const clone = useMemo(() => SkeletonUtils.clone(scene), [scene])
  // useGraph types every node as a bare Object3D, which drops the geometry and
  // skeleton fields the JSX below reads. Narrowed here rather than left to
  // spray twenty errors across this file the way MergedScene.tsx does.
  const { nodes } = useGraph(clone) as unknown as { nodes: Record<string, THREE.SkinnedMesh> }
  // palmtree.glb holds eight separate armatures but a single 78-channel clip
  // covering all of them; the JSX below mounts only GLTF_created_2's, so 45 of
  // those channels have no node to bind to and each one warns
  // "THREE.PropertyBinding: No target node found for track: Bone#..." the
  // moment the action first plays. Rebuilding the clip from just the tracks
  // that actually resolve inside the mounted armature keeps the identical wind
  // motion and drops the noise -- same fix, same reasoning, as the retargeted
  // shark clip in MergedScene.tsx.
  //
  // Resolving each track against the live subtree (rather than hard-coding the
  // 33 surviving names) means this stays correct if the JSX is ever re-exported
  // with a different slice of the file mounted.
  //
  // Also note what this replaced: `animations[0].name = "Wind"` mutated the
  // clip object *inside useGLTF's global cache*, shared by every consumer of
  // this URL.
  const windAnimations = useMemo(() => {
    const source = animations[0]
    const root = nodes.GLTF_created_2_rootJoint
    const tracks = source.tracks.filter((t) =>
      THREE.PropertyBinding.findNode(root, THREE.PropertyBinding.parseTrackName(t.name).nodeName),
    )
    return [new THREE.AnimationClip('Wind', source.duration, tracks)]
  }, [animations, nodes])
  const { actions } = useAnimations(windAnimations, group)
  useShadows(group)

  // CHRISTMAS: the palms step aside for the tree (see SWAP in
  // config/christmas.ts). Each winds up, then whirls down into the sand at
  // the foot of its trunk and goes out in a burst of sparkles; going out of
  // the mode it all runs backward. Its own scale is what goes to zero, so
  // machine view's detection box (which ducks below a scale, see
  // DetectionBrackets) goes with it.
  //
  // About the foot of the trunk as drawn, measured from the posed meshes:
  // NOT from the raw vertex data, whose coordinates the skinning cancels out
  // (see the note on Armature001_61 below). Pivoting on those raw numbers is
  // what made the palms slide off across the beach as they shrank, each its
  // own way. Measured once, on the first frame, in this group's own space.
  const leaveAt = SWAP.palms[props.name ?? ''] ?? 0
  const foot = useRef<THREE.Vector3 | null>(null)
  const burst = useRef<THREE.Group>(null)
  const turn = useMemo(() => new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)), [rotation])
  const shown = useRef(0)
  const grounded = useRef(false)
  const world = useThree((s) => s.scene)
  useFrame(() => {
    const g = group.current
    if (!g) return
    if (!foot.current) {
      g.updateMatrixWorld(true)
      foot.current = trunkFoot(g, nodes)
      if (!foot.current) return
    }
    const p = festiveWindow(festiveRun.amount, leaveAt, leaveAt + SWAP.palmSpan)
    if (p === shown.current) return
    // The burst goes off on the sand over the trunk: the foot itself is
    // buried, the mesh running most of a unit down into the island. Looked up
    // the first time the palm moves, by when the island has long settled.
    if (!grounded.current && burst.current) {
      const at = foot.current.clone().applyMatrix4(g.matrixWorld)
      const island = world.getObjectByName('island-terrain')
      const beach = island?.getObjectByName(BLANKET_GROUND) ?? island
      const hit = beach ? islandTop(beach, at.x, at.z) : null
      burst.current.position.set(at.x, hit ? hit.point.y : position[1], at.z)
      grounded.current = true
    }
    shown.current = p
    // Wind-up: a quarter of the way, a stretch up and a twist back.
    // Then the whirl: shrinking slowly at first and then all at once, while
    // the spin picks up to about a turn and a half.
    let k = 1, stretch: number, twist: number
    if (p < 0.25) {
      const u = p / 0.25
      const e = u * u * (3 - 2 * u)
      stretch = e
      twist = -0.35 * e
    } else {
      const q = (p - 0.25) / 0.75
      k = 1 - q * q * q
      stretch = 1 - q
      twist = -0.35 + q * q * 3 * Math.PI
    }
    g.visible = k > 0.001
    const across = scale * k * (1 - 0.06 * stretch)
    const up = scale * k * (1 + 0.1 * stretch)
    g.scale.set(across, up, across)
    spin.setFromAxisAngle(UP, twist)
    g.quaternion.copy(turn).multiply(spin)
    // The foot stays put: position + turn * (scale * foot) - q * (S * foot).
    const f = foot.current
    held.copy(f).multiplyScalar(scale).applyQuaternion(turn)
    moved.set(f.x * across, f.y * up, f.z * across).applyQuaternion(g.quaternion)
    g.position.set(position[0], position[1], position[2]).add(held).sub(moved)
  })

  useEffect(() => {
    const wind = actions["Wind"]
    if (!wind) return
    wind.reset()
    // Started part-way into the clip, so several palms in shot don't sway in
    // lockstep -- which is the thing that gives away one asset placed three
    // times. Cheaper and less fragile than varying timeScale, which would let
    // them drift into and out of sync instead of just staying apart.
    wind.time = windOffset % (wind.getClip().duration || 1)
    wind.play()
  }, [actions, windOffset])
  return (
    <>
    <SparkleBurst
      ref={burst}
      from={leaveAt + SWAP.burstLead}
      to={leaveAt + SWAP.burstLead + SWAP.burstSpan}
      radius={1.9 * scale}
      height={5 * scale}
      seed={Math.round(leaveAt * 100) + 3}
    />
    <group ref={group} position={position} rotation={rotation} scale={scale} {...props} dispose={null}>
        <group name="Sketchfab_model" rotation={[-Math.PI / 2, 0, 0]}>
            <group name="GLTF_SceneRootNode" rotation={[Math.PI / 2, 0, 0]}>
              {/* NO POSITION HERE, AND PUTTING ONE BACK IS A BUG.
                  gltfjsx writes `position={[7.086, 5.299, -8.15]}` on this
                  node, faithfully copying the glTF, and it is wrong in
                  combination with the asset.

                  palmtree.glb's vertices are stored in FINAL SCENE
                  COORDINATES -- not one of the 843 is near the origin, x runs
                  4.67 to 9.16 -- and its inverseBindMatrices carry the exact
                  inverse, so `boneWorld * IBM` collapses to the identity and
                  the raw accessor values ARE the drawn values. Writing the
                  armature's translation again therefore adds a surviving copy
                  of it: 13.9 units, which is why the three palms rendered
                  clustered near the middle of the island at drawn x -3.6,
                  -1.1 and +0.7 while Scene.tsx asked for -2, -7 and +7.

                  Measured: deleting it moves the drawn geometry by exactly
                  [7.086, 5.299, -8.15] and changes nothing else -- shape,
                  pose, skinning and the wind sway are bit-identical, because
                  this is a pure translation above the whole bone chain and no
                  animation channel targets this node.

                  models/Seagull.tsx does the same thing for the same reason:
                  seagull.glb bakes its placement onto Sketchfab_model and the
                  JSX there writes rotation and scale but NOT position. If a
                  future re-export puts this attribute back, the palms will
                  bunch up again. */}
              <group name="Armature001_61">
                <group name="GLTF_created_2">
                  <primitive object={nodes.GLTF_created_2_rootJoint} />
                  <skinnedMesh
                    name="Object_56"
                    geometry={nodes.Object_56.geometry}
                    material={materials.Palme}
                    skeleton={nodes.Object_56.skeleton}
                  />
                  <skinnedMesh
                    name="Object_58"
                    geometry={nodes.Object_58.geometry}
                    material={materials.Palme}
                    skeleton={nodes.Object_58.skeleton}
                  />
                  <skinnedMesh
                    name="Object_60"
                    geometry={nodes.Object_60.geometry}
                    material={materials.Palme}
                    skeleton={nodes.Object_60.skeleton}
                  />
                  <skinnedMesh
                    name="Object_62"
                    geometry={nodes.Object_62.geometry}
                    material={materials.Palme}
                    skeleton={nodes.Object_62.skeleton}
                  />
                  <skinnedMesh
                    name="Object_64"
                    geometry={nodes.Object_64.geometry}
                    material={materials.Palme}
                    skeleton={nodes.Object_64.skeleton}
                  />
                  <skinnedMesh
                    name="Object_66"
                    geometry={nodes.Object_66.geometry}
                    material={materials.Palme}
                    skeleton={nodes.Object_66.skeleton}
                  />
                  <skinnedMesh
                    name="Object_68"
                    geometry={nodes.Object_68.geometry}
                    material={materials.Palme}
                    skeleton={nodes.Object_68.skeleton}
                  />
                  <skinnedMesh
                    name="Object_70"
                    geometry={nodes.Object_70.geometry}
                    material={materials.Palme}
                    skeleton={nodes.Object_70.skeleton}
                  />
                  <skinnedMesh
                    name="Object_72"
                    geometry={nodes.Object_72.geometry}
                    material={materials.Palme}
                    skeleton={nodes.Object_72.skeleton}
                  />
                  <skinnedMesh
                    name="Object_74"
                    geometry={nodes.Object_74.geometry}
                    material={materials.Palme}
                    skeleton={nodes.Object_74.skeleton}
                  />
                  <group name="Cylinder008_51" />
                  <group name="Cylinder009_52" />
                  <group name="Cylinder010_53" />
                  <group name="Cylinder011_54" />
                  <group name="Cylinder012_55" />
                  <group name="Cylinder013_56" />
                  <group name="Cylinder014_57" />
                  <group name="Cylinder015_58" />
                  <group name="Cylinder016_59" />
                  <group name="Cylinder017_60" />
                </group>
              </group>
            </group>
          </group>
        </group>
    </>
  )
}

useGLTF.preload('/models/palmtree.glb')
