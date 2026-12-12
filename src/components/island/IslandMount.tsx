"use client"

import dynamic from "next/dynamic"
import { preload } from "react-dom"
const IslandExperience = dynamic(() => import("@/components/island/IslandExperience"), {
  ssr: false,
  // Server-rendered, and up until the island's script runs: the page's own
  // dark, the same as the loading screen's before its sky fades in.
  loading: () => <div className="fixed inset-0" style={{ background: "#0a0a0a" }} />,
})

/** What the loading screen draws (boot/BootScene.tsx): the island's cloud and
 *  its sun and moon discs. All small. Asked for here, in the server-rendered
 *  HTML, so they are on their way before the island's script has even
 *  arrived; the loader's own requests then find them in the cache. */
const BOOT_MODELS = ["/models/cloud.glb", "/models/sun.glb", "/models/moon.glb"]
/** The plane or the UFO crossing its sky: wanted soon, not first. */
const BOOT_EXTRAS = ["/models/plane.glb", "/models/ufo.glb"]

export function IslandMount() {
  for (const href of BOOT_MODELS) preload(href, { as: "fetch", crossOrigin: "anonymous", fetchPriority: "high" })
  for (const href of BOOT_EXTRAS) preload(href, { as: "fetch", crossOrigin: "anonymous" })
  return <IslandExperience />
}
