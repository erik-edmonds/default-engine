import { useMemo } from "react"
import type { ThreeElements } from "@react-three/fiber"
import { foamMaterial } from "@/components/canvas/OceanWater"
import { facet } from "@/helpers/facet"
import { useGLTF } from "@/helpers/useGLTF"
import { SplashParticles } from '@/components/models/Particles'

                
export function WaterfallFoam(props: ThreeElements["group"]) {
  const { nodes } = useGLTF("/models/foam.glb")
  const geometry = useMemo(() => facet(nodes.Foam.geometry), [nodes])
  return (
    <group {...props} dispose={null}>
      <mesh name="Foam" geometry={geometry} material={foamMaterial} receiveShadow />
      <SplashParticles count={40} />
    </group>
  )
}

useGLTF.preload("/models/foam.glb")
