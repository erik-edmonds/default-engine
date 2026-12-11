"use client"

import dynamic from "next/dynamic"
const IslandExperience = dynamic(() => import("@/components/island/IslandExperience"), {
  ssr: false,
})

export function IslandMount() {
  return <IslandExperience />
}
