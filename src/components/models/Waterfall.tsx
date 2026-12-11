import { useMemo } from "react"
import type { ThreeElements } from "@react-three/fiber"

import { foamMaterial } from "@/components/canvas/OceanWater"
import { facet } from "@/helpers/facet"
import { useGLTF } from "@/helpers/useGLTF"

/** The foam at the foot of the waterfall. Cut out of waterfall.glb, which is
 *  1.8 MB of a texture this does not use. The fall itself is part of the
 *  island: see MergedScene. */
export function WaterfallFoam(props: ThreeElements["group"]) {
  const { nodes } = useGLTF("/models/foam.glb")
  const geometry = useMemo(() => facet(nodes.Foam.geometry), [nodes])
  return (
    <group {...props} dispose={null}>
      <mesh name="Foam" geometry={geometry} material={foamMaterial} receiveShadow />
    </group>
  )
}

useGLTF.preload("/models/foam.glb")
