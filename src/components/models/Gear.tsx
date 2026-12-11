import type { ThreeElements } from '@react-three/fiber'
import { useGLTF } from '@/helpers/useGLTF'

export function Gear(props: ThreeElements['group']) {
  const { nodes, materials } = useGLTF('/models/gear.glb')
  return (
    <group {...props} dispose={null}>
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Extrude.geometry}
        material={materials['Mat.1']}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Rounding_1.geometry}
        material={materials['Mat.1']}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Cap_1.geometry}
        material={materials['Mat.1']}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Rounding_2.geometry}
        material={materials['Mat.1']}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Cap_2.geometry}
        material={materials['Mat.1']}
      />
    </group>
  )
}

// No module-scope preload: the menu is the only thing that draws this, and it
// asks for it when it opens.
