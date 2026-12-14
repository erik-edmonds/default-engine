"use client"

import { useFrame } from "@react-three/fiber"
import { useAtomValue } from "jotai"
import { festiveOn } from "@/helpers/StateProvider"
import { FESTIVE_FADE_SECONDS, festiveRun } from "@/helpers/festive"
import { stageRun } from "@/helpers/stage"
import { scanUniforms } from "@/lib/optics/scanMaterial"

/** Eases festiveRun.amount toward the tree switch, at a constant rate so in
 *  and out take the same time, and hands it to the snow on the ground.
 *  Renders nothing. The one writer of festiveRun.
 *
 *  The ground snow also steps aside as the house lights go down at Contact:
 *  white snow stays bright while everything around it darkens, and the
 *  hologram and its links need that stage dark. It settles back as the
 *  lights come up. */
export function FestiveDriver() {
  const on = useAtomValue(festiveOn)
  useFrame((_state, delta) => {
    const target = on ? 1 : 0
    const step = Math.min(delta, 0.1) / FESTIVE_FADE_SECONDS
    const a = festiveRun.amount
    festiveRun.amount = a < target ? Math.min(target, a + step) : Math.max(target, a - step)
    scanUniforms.uSnow.value = festiveRun.amount * (1 - stageRun.dim)
  })
  return null
}
