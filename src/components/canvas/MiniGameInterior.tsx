"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame, useLoader } from "@react-three/fiber"
import { GLTFLoader } from "three-stdlib"

import { MirrorRoom } from "@/components/canvas/MirrorRoom"

/** What is behind the Mini-Game portal: the racing game's own track and car,
 *  turning slowly.
 *
 *  THE GAME'S MODELS, AND DELIBERATELY NOT THE GAME.
 *
 *  The portal used to hold the island's avatar, which said nothing about a
 *  racing game -- a window should show what is through it. Running the
 *  actual game in here was the other option and is the wrong one twice
 *  over: it would stand up a second cannon physics world, stepping every
 *  frame inside another scene's render target, behind a window nobody has
 *  driven in; and the game owns the camera in three of its four views, which
 *  this scene cannot give it. A slow turntable reads as "a racing game is
 *  through here" at a fraction of the cost.
 *
 *  COPIES OF THE GAME'S MODELS, WITH SMALLER PICTURES ON THEM. The game's own
 *  come to 5.9MB and four 4096-pixel textures, which is a third of a second
 *  of the page standing still while the card takes them. These come to 0.7MB
 *  and load behind the loading screen with everything else.
 */

/** The track is modelled at racing scale -- tens of units across -- and the
 *  portal's camera sits about three away.
 *
 *  Set by eye: it fits the window at any point of its turn, and its near
 *  edge clears the floor. */
const TRACK_SCALE = 0.044
const TRACK_AT: [number, number, number] = [0, 0.22, -3.1]
const TILT = 0.42
const FLOOR_Y = -0.46
const LIGHT = { key: 3, fill: 1.4, rim: 1 }
const TURN_RATE = 0.085

export function MiniGameInterior() {
  const group = useRef<THREE.Group>(null)
  const track = useLoader(GLTFLoader, "/models/window_track.glb")
  const car = useLoader(GLTFLoader, "/models/window_car.glb")

  // Cloned, because useLoader hands back one cached scene per URL.
  const trackModel = useMemo(() => {
    const model = track.scene.clone()
    // The road has no underside, and the underside is what the floor shows.
    model.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) (mesh.material as THREE.Material).side = THREE.DoubleSide
    })
    return model
  }, [track])
  const carModel = useMemo(() => car.scene.clone(), [car])

  useFrame((state) => {
    if (!group.current) return
    group.current.rotation.y = state.clock.elapsedTime * TURN_RATE
  })

  return (
    <>
      <MirrorRoom floor={FLOOR_Y} stands={TRACK_AT[2] + 0.9} light={LIGHT} />
      <group position={TRACK_AT} scale={TRACK_SCALE}>
        {/* Tipped forward so the window looks down ONTO the circuit. Flat on,
            a track is a dark line; from above it reads as a course. */}
        <group rotation={[TILT, 0, 0]}>
          <group ref={group}>
            <primitive object={trackModel} />
            {/* Parked on the start line rather than driving: nothing here is
                simulated, and a car sliding along a path without physics
                reads worse than one standing still. */}
            <primitive object={carModel} position={[-10, 0.4, -3]} rotation={[0, Math.PI / 2, 0]} />
          </group>
        </group>
      </group>
    </>
  )
}
