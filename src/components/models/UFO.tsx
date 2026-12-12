import { useEffect, useMemo, useRef } from 'react'
import type * as THREE from 'three'
import type { ThreeElements } from '@react-three/fiber'
import { useAnimations } from '@react-three/drei'
import { useGLTF } from '@/helpers/useGLTF'

export function UFO(props: ThreeElements['group']) {
  const group = useRef<THREE.Group>(null)
  const { nodes, materials, animations } = useGLTF('/models/ufo.glb')
  // A renamed copy of the clip: the loader's result is cached and shared, so
  // renaming the original would rename it for every other user of the model.
  const clips = useMemo(() => {
    const clip = animations[0].clone()
    clip.name = "UFO"
    return [clip]
  }, [animations])
  const { actions } = useAnimations(clips, group)
  useEffect(() => {
    actions["UFO"]?.reset().play()
  }, [actions])
  
  return (
    <group ref={group} {...props} dispose={null}>
      <group name="Sketchfab_Scene">
        <group name="Sketchfab_model" rotation={[-Math.PI / 2, 0, 0]}>
          <group name="root">
            <group name="GLTF_SceneRootNode" rotation={[Math.PI / 2, 0, 0]}>
              <group name="_4">
                <group name="bone_3">
                  <group name="sphere_0">
                    <mesh
                      name="Object_6"
                      castShadow
                      receiveShadow
                      geometry={nodes.Object_6.geometry}
                      material={materials.material_0}
                    />
                  </group>
                  <group name="sphere_1">
                    <mesh
                      name="Object_8"
                      castShadow
                      receiveShadow
                      geometry={nodes.Object_8.geometry}
                      material={materials.material_1}
                    />
                  </group>
                  <group name="sphere_2">
                    <mesh
                      name="Object_10"
                      castShadow
                      receiveShadow
                      geometry={nodes.Object_10.geometry}
                      material={materials.material_1}
                    />
                  </group>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  )
}

useGLTF.preload('/models/ufo.glb')