import { useEffect, useMemo, useRef } from 'react'
import type * as THREE from 'three'
import type { ThreeElements } from '@react-three/fiber'
import { useAnimations } from '@react-three/drei'
import { useGLTF } from '@/helpers/useGLTF'

export function Plane(props: ThreeElements['group']) {
  const group = useRef<THREE.Group>(null)
  const { nodes, materials, animations } = useGLTF('/models/plane.glb')
  // A renamed copy of the clip: the loader's result is cached and shared, so
  // renaming the original would rename it for every other user of the model.
  const clips = useMemo(() => {
    const clip = animations[0].clone()
    clip.name = "Plane"
    return [clip]
  }, [animations])
  const { actions } = useAnimations(clips, group)

  useEffect(() => {
    actions["Plane"]?.reset().play()
  }, [actions])
  return (
    <group ref={group} {...props} dispose={null}>
      <group name="Sketchfab_Scene">
        <group name="Sketchfab_model" rotation={[-Math.PI / 2, 0, 0]}>
          <group name="root">
            <group name="GLTF_SceneRootNode" rotation={[Math.PI / 2, 0, 0]}>
              <group
                name="Cylinder_0"
                position={[0, 3.997, 0]}
                rotation={[-Math.PI / 2, -0.001, 0]}>
                <mesh
                  name="Object_4"
                  castShadow
                  receiveShadow
                  geometry={nodes.Object_4.geometry}
                  material={materials.material}
                />
                <mesh
                  name="Object_5"
                  castShadow
                  receiveShadow
                  geometry={nodes.Object_5.geometry}
                  material={materials.Yellow}
                />
                <mesh
                  name="Object_6"
                  castShadow
                  receiveShadow
                  geometry={nodes.Object_6.geometry}
                  material={materials.Blue}
                />
                <mesh
                  name="Object_7"
                  castShadow
                  receiveShadow
                  geometry={nodes.Object_7.geometry}
                  material={materials.Grey}
                />
              </group>
              <group
                name="Cylinder001_1"
                position={[0, 3.997, 1.683]}
                rotation={[Math.PI / 2, 0, 0]}>
                <mesh
                  name="Object_9"
                  castShadow
                  receiveShadow
                  geometry={nodes.Object_9.geometry}
                  material={materials.Yellow}
                />
                <mesh
                  name="Object_10"
                  castShadow
                  receiveShadow
                  geometry={nodes.Object_10.geometry}
                  material={materials.Grey}
                />
                <mesh
                  name="Object_11"
                  castShadow
                  receiveShadow
                  geometry={nodes.Object_11.geometry}
                  material={materials.material}
                />
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  )
}

useGLTF.preload('/models/plane.glb')