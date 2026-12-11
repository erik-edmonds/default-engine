"use client"

import { Suspense, useLayoutEffect, useRef, type ComponentType } from "react"
import * as THREE from "three"
import { Canvas, useFrame } from "@react-three/fiber"

import { Gear } from "@/components/models/Gear"
import { Medal } from "@/components/models/Medal"
import { QuestionBox } from "@/components/models/Question"
import { prefersReducedMotion } from "@/helpers/motion"

export type MenuObjectId = "gear" | "medal" | "question"

/** How each is held, and what it turns about. A gear goes round like a gear:
 *  turned like the others it spends a third of its time as a thin line. */
const OBJECTS: Record<MenuObjectId, { Model: ComponentType; held: [number, number, number]; axis: "y" | "z" }> = {
  gear: { Model: Gear, held: [0.3, -0.6, 0], axis: "z" },
  medal: { Model: Medal, held: [0.18, 0, 0], axis: "y" },
  question: { Model: QuestionBox, held: [0.18, 0, 0], axis: "y" },
}

/** Radians a second. A full turn takes about twelve. */
const TURN = 0.52
/** Where it starts, and where it stays for anyone who has asked for less
 *  movement: just far enough round to see that it is solid. */
const START = -0.45
/** Radius the models are brought to. They arrive anywhere from a quarter of a
 *  unit across to two hundred. */
const RADIUS = 1

function Turning({ held, axis, children }: { held: [number, number, number]; axis: "y" | "z"; children: React.ReactNode }) {
  const turn = useRef<THREE.Group>(null)
  const fit = useRef<THREE.Group>(null)

  // Centred and sized from what actually loaded, so a model can be swapped for
  // another without a number to go and find.
  useLayoutEffect(() => {
    const group = fit.current
    if (!group) return
    group.scale.setScalar(1)
    group.position.set(0, 0, 0)
    group.updateWorldMatrix(true, true)
    // Measured where it would stand with nothing turning it.
    const parent = group.parent!
    parent.updateWorldMatrix(true, false)
    const upright = parent.matrixWorld.clone().invert()
    const box = new THREE.Box3()
    const part = new THREE.Box3()
    group.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      box.union(part.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld.clone().premultiply(upright)))
    })
    const sphere = box.getBoundingSphere(new THREE.Sphere())
    const scale = RADIUS / sphere.radius
    group.scale.setScalar(scale)
    group.position.copy(sphere.center).multiplyScalar(-scale)
  }, [])

  useFrame((_, delta) => {
    // A tab coming back from the background would otherwise jump it round.
    if (turn.current && !prefersReducedMotion()) turn.current.rotation[axis] += Math.min(delta, 0.1) * TURN
  })

  return (
    <group rotation={held}>
      <group ref={turn} rotation={[0, axis === "y" ? START : 0, 0]}>
        <group ref={fit}>{children}</group>
      </group>
    </group>
  )
}

/** The object standing beside a tab.
 *
 *  Its own canvas, because the menu is drawn over the page and the island's
 *  canvas is underneath it. Loaded with the menu rather than with the page. */
export default function MenuObject({ id, hidden }: { id: MenuObjectId; hidden: boolean }) {
  const { Model, held, axis } = OBJECTS[id]
  return (
    <div className="menu-object" hidden={hidden} aria-hidden="true">
      <Canvas
        // Kept, not unmounted, while the About tab is up: a browser only gives
        // a page so many of these, and tabbing back and forth would spend them.
        frameloop={hidden ? "never" : "always"}
        // No filmic curve. These are flat colours and they should stay them.
        flat
        dpr={[1, 2]}
        camera={{ fov: 30, position: [0, 0, 5.4] }}
      >
        {/* Warm, and short of full: past it the red in a yellow stops climbing
            and the green does not, and a gold cup turns lemon. */}
        <hemisphereLight args={["#fff1e0", "#4a3c30", 1.1]} />
        <directionalLight position={[-3, 4, 5]} intensity={1.7} color="#ffe6c8" />
        <directionalLight position={[4, 1, -3]} intensity={1} color="#ffe9d6" />
        <Suspense fallback={null}>
          <Turning key={id} held={held} axis={axis}>
            <Model />
          </Turning>
        </Suspense>
      </Canvas>
    </div>
  )
}
