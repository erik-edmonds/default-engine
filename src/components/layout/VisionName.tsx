"use client"

import { visionNameNode } from "@/helpers/vision"

const holdNode = (node: HTMLElement | null) => {
  visionNameNode.current = node
}

/** The name, and what the Lens makes of it.
 *
 *  Two of them in the same place, and a circle cut out of the top one that the
 *  bottom one is cut down to. The frame loop says where the circle is; see
 *  VisionLens.tsx.
 *
 *  One line instead of three on a landscape phone, which has no height. */
export function VisionName({ hidden, stamped, short }: { hidden: boolean; stamped: boolean; short: boolean }) {
  const gap = short ? " " : <br />
  const cursor = hidden ? undefined : "text"
  return (
    <div ref={holdNode} className={`vision-name ${short ? "is-short" : ""}`}>
      <div className="vision-name-face is-seen">
        {/* The name and the line under it stamp down together, as one. The
            line used to wait for the stamp to finish and then pop in. */}
        <div className="vision-name-stamp animate-stamp">
          <h1 data-cursor={cursor}>Erik{gap}Edmonds</h1>
          <p data-cursor={cursor}>Data Scientist</p>
        </div>
      </div>
      {/* Nothing in it that is not said elsewhere, and it would read as a
          second heading. */}
      <div className="vision-name-face is-sensed" aria-hidden="true">
        <div className="vision-name-title">Data{gap}Scientist</div>
        {stamped && <p>Available for freelance</p>}
      </div>
    </div>
  )
}
