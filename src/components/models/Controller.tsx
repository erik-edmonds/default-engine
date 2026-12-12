import type { ThreeElements } from '@react-three/fiber'
import { useGLTF } from '@/helpers/useGLTF'

export function Controller(props: ThreeElements['group']) {
  const { nodes, materials } = useGLTF('/models/controller.glb')
  return (
    <group {...props} dispose={null}>
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group position={[0.269, -0.098, 0.04]} scale={16.713}>
          <mesh
            castShadow
            receiveShadow
            geometry={nodes['25_surf0000_1_0_0_root_root_ground003_1'].geometry}
            material={materials['Material.002']}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes['25_surf0000_1_0_0_root_root_ground003_2'].geometry}
            material={materials['Material.004']}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes['25_surf0000_1_0_0_root_root_ground003_3'].geometry}
            material={materials['Material.006']}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes['25_surf0000_1_0_0_root_root_ground003_4'].geometry}
            material={materials['Material.005']}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes['25_surf0000_1_0_0_root_root_ground003_5'].geometry}
            material={materials['Material.003']}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes['25_surf0000_1_0_0_root_root_ground003_6'].geometry}
            material={materials['Material.001']}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes['25_surf0000_1_0_0_root_root_ground003_7'].geometry}
            material={materials['Material.007']}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes['25_surf0000_1_0_0_root_root_ground003_8'].geometry}
            material={materials['Material.008']}
          />
          <mesh
            castShadow
            receiveShadow
            geometry={nodes['25_surf0000_1_0_0_root_root_ground003_9'].geometry}
            material={materials['Material.009']}
          />
        </group>
      </group>
    </group>
  )
}

useGLTF.preload('/models/controller.glb')
