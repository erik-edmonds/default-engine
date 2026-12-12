import type { ThreeElements } from '@react-three/fiber'
import { useGLTF } from '@/helpers/useGLTF'

export function Chart(props: ThreeElements['group']) {
  const { nodes, materials } = useGLTF('/models/chart.glb')
  return (
    <group {...props} dispose={null}>
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.Cube_0.geometry}
          material={materials['Material.002']}
          position={[-0.248, 0, 0]}
          scale={[0.324, 0.324, 0.279]}
        />
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.Cube001_0.geometry}
          material={materials['Material.003']}
          position={[0.607, 0, 0]}
          scale={[0.324, 0.324, 0.529]}
        />
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.Cube002_0.geometry}
          material={materials['Material.004']}
          position={[1.443, 0, 0]}
          scale={[0.324, 0.324, 0.779]}
        />
        <mesh
          castShadow
          receiveShadow
          geometry={nodes.Cube003_0.geometry}
          material={materials['Material.001']}
          position={[-1.476, -0.053, 0.211]}
          rotation={[0, 0.57, 0]}
          scale={[0.089, 0.075, 0.576]}
        />
      </group>
    </group>
  )
}

useGLTF.preload('/models/chart.glb')
