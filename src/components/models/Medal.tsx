import type { ThreeElements } from '@react-three/fiber'
import { useGLTF } from '@/helpers/useGLTF'

export function Medal(props: ThreeElements['group']) {
  const { nodes, materials } = useGLTF('/models/medal.glb')
  return (
    <group {...props} dispose={null}>
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.mesh856096890.geometry}
        material={materials.mat12}
      />
      <mesh
        castShadow
        receiveShadow
        geometry={nodes.mesh856096890_1.geometry}
        material={materials.mat20}
      />
    </group>
  )
}

// No module-scope preload: the menu is the only thing that draws this, and it
// asks for it when it opens.
