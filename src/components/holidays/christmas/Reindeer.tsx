import type { ThreeElements } from '@react-three/fiber'
import type * as THREE from 'three'
import { useRef, useEffect } from 'react'
import { useAnimations } from '@react-three/drei'
import { useGLTF } from '@/helpers/useGLTF'

export function Reindeer(props: ThreeElements['group']) {
  const group = useRef<THREE.Group>(null)
  const { nodes, materials, animations } = useGLTF('/models/holidays/christmas/reindeer.glb')
  const { actions, names } = useAnimations(animations, group)
  useEffect(() => {
    actions[names[0]]?.reset().play()
  }, [actions, names])
  return (
    <group ref={group} {...props} dispose={null}>
      <group name="Sketchfab_Scene">
        <group name="Sketchfab_model" rotation={[-Math.PI / 2, 0, -Math.PI / 2]}>
          <group name="root">
            <group name="GLTF_SceneRootNode" rotation={[Math.PI / 2, 0, 0]}>
              <group name="metarig_46" position={[0, 0.1, -0.3]}>
                <group name="GLTF_created_0">
                  <primitive object={nodes.GLTF_created_0_rootJoint} />
                  <skinnedMesh
                    name="Object_7"
                    geometry={nodes.Object_7.geometry}
                    material={materials.material}
                    skeleton={nodes.Object_7.skeleton}
                  />
                  <skinnedMesh
                    name="Object_8"
                    geometry={nodes.Object_8.geometry}
                    material={materials['.001']}
                    skeleton={nodes.Object_8.skeleton}
                  />
                  <skinnedMesh
                    name="Object_9"
                    geometry={nodes.Object_9.geometry}
                    material={materials['.002']}
                    skeleton={nodes.Object_9.skeleton}
                  />
                  <skinnedMesh
                    name="Object_10"
                    geometry={nodes.Object_10.geometry}
                    material={materials['.003']}
                    skeleton={nodes.Object_10.skeleton}
                  />
                  <group name="������������������_45" />
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  )
}

useGLTF.preload('/models/holidays/christmas/reindeer.glb')