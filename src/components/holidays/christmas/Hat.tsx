import type { ThreeElements } from '@react-three/fiber'
import { useGLTF } from '@/helpers/useGLTF'

export function Hat(props: ThreeElements['group']) {
  const { nodes, materials } = useGLTF('/models/holidays/christmas/hat.glb')
  return (
    <group {...props} dispose={null}>
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.Crimmer.geometry}
        material={materials.Material}
        position={[0, 0.426, 0]}
        scale={[0.291, 0.417, 0.3]}>
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.ball.geometry}
          material={materials['Material.001']}
          position={[0.017, -0.4, -1.501]}
          rotation={[0.332, 0.005, -0.002]}
          scale={[-0.305, -0.2, -0.269]}
        />
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.rim.geometry}
          material={materials['Material.001']}
          position={[0, -0.114, 0]}
          scale={[0.97, 0.737, 0.988]}
        />
      </mesh>
    </group>
  )
}

useGLTF.preload('/models/holidays/christmas/hat.glb')