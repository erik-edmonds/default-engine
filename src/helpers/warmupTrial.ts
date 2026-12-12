"use client"

/** Whether SceneWarmup is timing frames to choose a quality level.
 *
 *  The loading screen draws its own canvas over the island the whole time,
 *  and the trial cannot tell that canvas's cost from the island's. So the
 *  loading screen draws more cheaply while this is set (boot/BootScene.tsx),
 *  and the trial measures roughly what it did when the loading screen was a
 *  2D overlay -- which is what its thresholds were tuned against. */
let running = false
const listeners = new Set<() => void>()

export function setWarmupTrial(next: boolean) {
  if (next === running) return
  running = next
  for (const listener of listeners) listener()
}

export const warmupTrial = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  snapshot: () => running,
  serverSnapshot: () => false,
}
