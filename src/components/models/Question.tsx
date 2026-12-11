import type { ThreeElements } from '@react-three/fiber'
import { useGLTF } from '@/helpers/useGLTF'

export function QuestionBox(props: ThreeElements['group']) {
  const { nodes, materials } = useGLTF('/models/questionbox.glb')
  return (
    <group {...props} dispose={null}>
      <group rotation={[-Math.PI / 2, 0, 0]} scale={0.082}>
        <group rotation={[Math.PI / 2, 0, 0]} scale={0.01}>
          <mesh
            castShadow
            receiveShadow
            geometry={nodes.Cube002_Material002_0.geometry}
            material={materials['Material.002']}
            rotation={[-Math.PI / 2, 0, 0.556]}
            scale={412.961}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes.Cube001_Material003_0.geometry}
            material={materials['Material.003']}
            rotation={[-Math.PI / 2, 0, 0.556]}
            scale={412.961}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes.Cube003_Material002_0.geometry}
            material={materials['Material.002']}
            rotation={[-Math.PI / 2, 0, 0.556]}
            scale={412.961}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes.Cube005_Material002_0.geometry}
            material={materials['Material.002']}
            rotation={[-Math.PI / 2, 0, 0.556]}
            scale={412.961}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes.Cube006_Material002_0.geometry}
            material={materials['Material.002']}
            rotation={[-Math.PI / 2, 0, 0.556]}
            scale={412.961}
          />
        </group>
      </group>
    </group>
  )
}

// No module-scope preload: the menu is the only thing that draws this, and it
// asks for it when it opens.
