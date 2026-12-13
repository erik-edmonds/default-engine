import React, { useRef } from 'react'
import { useGLTF } from '@react-three/drei'

export function Beard(props) {
  const { nodes, materials } = useGLTF('/models/holidays/christmas/beard.glb')
  return (
    <group {...props} dispose={null}>
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Object_5.geometry}
        material={materials.material_0}
        rotation={[-Math.PI / 2, 0, 2.687]}
      />
    </group>
  )
}

useGLTF.preload('/models/holidays/christmas/beard.glb')