"use client"

import { useFrame } from "@react-three/fiber"
import { useRef } from "react"
import type * as THREE from "three"

/** Hysteresis, or a camera settling on the boundary flickers the name. */
const ARRIVED = 1.5
const LEFT = 3

/** Says when the camera gets to Home, and when it leaves.
 *
 *  Silent until it has been there once: the arrival flies in from a long way
 *  off, and the name lands partway through it. */
export function HomeWatch({ position, onChange }: { position: THREE.Vector3; onChange: (home: boolean) => void }) {
  const home = useRef<boolean | null>(null)
  useFrame(({ camera }) => {
    const distance = camera.position.distanceTo(position)
    const now = distance < ARRIVED ? true : distance > LEFT ? false : home.current
    if (now === null || now === home.current || (home.current === null && !now)) return
    home.current = now
    onChange(now)
  })
  return null
}
