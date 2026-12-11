import type { ThreeElements } from '@react-three/fiber'
import * as THREE from 'three'
import { useRef, useEffect, useMemo } from 'react'
import { useAnimations } from '@react-three/drei'
import { SkeletonUtils } from 'three-stdlib'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@/helpers/useGLTF'

/** Scratch for the arm reflection below.
 *
 *  Module scope because the frame loop runs this sixty times a second and must
 *  not allocate, and because a value built during render and then mutated in a
 *  callback is what `react-hooks/immutability` exists to catch. Shared between
 *  mounts safely: every one of these is written and consumed inside a single
 *  iteration. */
const FLIP = new THREE.Matrix4().makeScale(-1, 1, 1)
const INV_AVATAR = new THREE.Matrix4()
const INV_PARENT = new THREE.Matrix4()
const LOCALISED = new THREE.Matrix4()
const REFLECTED = new THREE.Matrix4()
const TARGET = new THREE.Matrix4()

export function Avatar(props: ThreeElements['group']) {
  const group = useRef<THREE.Group>(null)
  const { scene, animations } = useGLTF('/models/Avatars/base.glb')

  // Cloned, and this is a correctness fix rather than a tidy-up.
  //
  // This used to render `<primitive object={nodes.root} />`, and a <primitive>
  // MOVES the object it is given -- so the one and only bone hierarchy was
  // re-parented out of useGLTF's shared cache and into this component. Any
  // later consumer of base.glb then cloned a `gltf.scene` with no bones left
  // in it: SkeletonUtils had nothing to remap, the clone came back with all 28
  // skeleton slots undefined, and three dereferenced `bone.matrixWorld` while
  // computing that mesh's bounding sphere during frustum culling. That was the
  // "Cannot read properties of undefined (reading 'matrixWorld')" crash, and
  // the portal avatar was the consumer that found it.
  //
  // Cloning here means the cache stays pristine for everyone, so the next
  // reuse of this asset cannot hit the same thing. SkeletonUtils.clone (not
  // Object3D.clone) is required: a plain clone copies the mesh without
  // remapping its skeleton to the copied bones, which reproduces the bug.
  //
  // Names survive the clone, so useAnimations still binds its clips and
  // anything looking up a bone by name still finds it.
  const model = useMemo(() => SkeletonUtils.clone(scene), [scene])

  // UNDO THE EXPORTER'S EMISSIVE, which is why he glowed and took no shadow.
  //
  // base.glb's only material carries `metallicFactor: 1`, `emissiveFactor:
  // [1,1,1]` and an `emissiveTexture` whose image index is THE SAME as
  // `baseColorTexture` -- a three.js re-export wrote the albedo back out a
  // second time as an emissive map. Metalness 1 zeroes the diffuse lobe, and
  // this project's <Environment> is a hand-rolled light rig rather than drei's
  // HDRI loader so there is no scene.environment to stand in for it. What
  // rendered was a flat, unlit copy of his own texture, added AFTER lighting
  // and therefore unshadowed, then haloed by <Bloom luminanceThreshold={0.9}>.
  // Reported as "doesn't take shadows", "isn't involved in the scene",
  // "glows", and "looks low resolution" -- which was never resolution at all
  // (the map is a genuine 4096 square), but the total absence of any shading
  // gradient across him.
  //
  // The castShadow/receiveShadow flags were already correct at
  // AvatarController.tsx:863-866; it was the material that declined to use
  // them.
  //
  // SkeletonUtils.clone SHARES material instances rather than copying them, so
  // this one pass also reaches the avatar inside the portal
  // (PortalInteriors.tsx). That is wanted -- he had the same problem there --
  // and is stated here because it is the kind of thing that is otherwise
  // discovered rather than decided.
  useEffect(() => {
    model.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const material of materials) {
        const std = material as THREE.MeshStandardMaterial
        if (std.isMeshStandardMaterial !== true) continue
        std.emissiveIntensity = 0
        std.metalness = 0
        // Roughness left where the export put it (1): he is cloth and skin,
        // and a specular lobe on either would read as wet.
        if (std.map) std.map.anisotropy = 8
        std.needsUpdate = true
      }
    })
  }, [model])

  animations[0].name = "Idle"
  const { actions } = useAnimations(animations, group)
  useEffect(() => {
    actions["Idle"]?.reset().play()
  }, [actions])

  // REFLECT THE RIGHT ARM ONTO THE LEFT, IN WORLD SPACE, AFTER THE MIXER.
  //
  // base.glb's left arm is wrong in three ways at once, which is why two
  // earlier attempts at this each fixed a third of it and looked worse:
  //
  //   upperarm_l sits 31.2 degrees off the mirror of upperarm_r
  //   the left upper arm is 1.38x the right's length, the forearm 1.43x
  //   the left shoulder joint sits 13cm forward of where the right one mirrors
  //
  // THE MESH IS NOT THE PROBLEM, and that is what makes this fixable here.
  // Measured off the asset: the skinned vertices are modelled in a T-pose and
  // are very nearly symmetric -- the per-limb centroids of the vertices
  // weighted to each arm differ from each other's mirror by 0.04 to 0.08,
  // against bones that differ by up to 0.29. The geometry and the inverse bind
  // matrices are fine. All of the asymmetry is in the node transforms and the
  // clip, both of which this can overwrite.
  //
  // WHY WORLD SPACE AND NOT A LOCAL QUATERNION TRICK. Mirroring the right
  // bone's local transform onto the left needs a convention -- negate x of the
  // translation, negate y and z of the quaternion, and so on -- and four
  // plausible conventions were tried against the real rig. The best of them
  // still left 8 to 17cm between a joint and its mirror, because the spine the
  // clavicles hang from is itself a little off the midline, so no purely local
  // rule can produce a symmetric result. Reflecting the finished world matrix
  // has no convention to get wrong:
  //
  //     target = A . S . A⁻¹ . worldOf(right) . (the same, as a basis change)
  //     local  = worldOf(left's parent)⁻¹ . target
  //
  // where S negates x in the AVATAR's own space, not the scene's -- hence the
  // round trip through `model.matrixWorld`. Whatever the clip does to the
  // right arm, the left arm is its reflection, exactly, including bone
  // lengths; and because the bones are driven rather than the skin, the
  // weights are never fought.
  //
  // TOP-DOWN, and each bone's world matrix is refreshed by hand as it is
  // written, because the next bone in the chain reads it as its parent.
  //
  // AFTER THE MIXER: drei's useAnimations registers its frame callback inside
  // the hook above, so this one -- registered later, at the same priority --
  // runs after it and has the last word.
  const arms = useMemo(() => {
    const pairs: { l: THREE.Object3D; r: THREE.Object3D }[] = []
    for (const bone of ["clavicle", "upperarm", "lowerarm", "hand"]) {
      const l = model.getObjectByName(`${bone}_l`)
      const r = model.getObjectByName(`${bone}_r`)
      if (l && r) pairs.push({ l, r })
    }
    return pairs
  }, [model])

  useFrame(() => {
    if (arms.length === 0) return
    // The mixer wrote local rotations; nothing has propagated them yet.
    model.updateMatrixWorld(true)
    INV_AVATAR.copy(model.matrixWorld).invert()

    for (const { l, r } of arms) {
      // Right bone, expressed in avatar space.
      LOCALISED.multiplyMatrices(INV_AVATAR, r.matrixWorld)
      // Reflected there, then carried back out to the scene.
      REFLECTED.multiplyMatrices(FLIP, LOCALISED).multiply(FLIP)
      TARGET.multiplyMatrices(model.matrixWorld, REFLECTED)
      // And finally expressed in the left bone's own parent's space.
      INV_PARENT.copy((l.parent as THREE.Object3D).matrixWorld).invert()
      TARGET.premultiply(INV_PARENT)
      TARGET.decompose(l.position, l.quaternion, l.scale)
      // Not updateMatrixWorld(true): that walks the whole arm below this bone
      // using locals this loop is about to overwrite anyway. One multiply is
      // all the next iteration needs.
      l.updateMatrix()
      l.matrixWorld.multiplyMatrices((l.parent as THREE.Object3D).matrixWorld, l.matrix)
    }
  })

  return (
    <group ref={group} {...props} dispose={null}>
      <primitive object={model} />
    </group>
  )
}

useGLTF.preload('/models/Avatars/base.glb')