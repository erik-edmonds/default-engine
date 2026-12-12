import type { ThreeElements } from '@react-three/fiber'
import { useGLTF } from '@/helpers/useGLTF'

export function Headset(props: ThreeElements['group']) {
  const { nodes, materials } = useGLTF('/models/vr_poly.glb')
  return (
    <group {...props} dispose={null}>
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Object_4.geometry}
        material={materials['1A1A1A']}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Object_5.geometry}
        material={materials['039BE5']}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Object_6.geometry}
        material={materials['455A64']}
      />
    </group>
  )
}

useGLTF.preload('/models/vr_poly.glb')
