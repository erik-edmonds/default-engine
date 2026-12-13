import React, { useRef } from 'react'
import { useGLTF } from '@react-three/drei'

export function Sleigh(props) {
  const { nodes, materials } = useGLTF('/models/holidays/christmas/sleigh.glb')
  return (
    <group {...props} dispose={null}>
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Object_2.geometry}
        material={materials['Scene_-_Root']}
        rotation={[-Math.PI / 2, 0, 0]}
      />
    </group>
  )
}

useGLTF.preload('/models/holidays/christmas/sleigh.glb')