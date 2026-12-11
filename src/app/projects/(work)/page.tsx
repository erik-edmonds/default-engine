import type { Metadata } from "next"
import Link from "next/link"

import { DEMOS, PROJECTS } from "@/config/projects"
import { listScans } from "@/lib/scans"

/** Everything, in one column. Where the Projects portal goes.
 *
 *  THINGS THAT RUN COME FIRST. Somebody who has just stepped out of a 3D island
 *  is in the mood to poke at something, and a lidar scan says more in five
 *  seconds than a page about one does.
 *
 *  Scans are read through lib/scans.ts, so one added to the database appears
 *  here the next time this is built, and the page still renders with no
 *  database at all. */
export const metadata: Metadata = {
  title: "Projects",
  description: "Lidar annotation, computer vision, gaussian splatting, driving policies and data visualisation by Erik Edmonds.",
}

type Row = { key: string; title: string; blurb: string; href: string; accent?: string }

export default async function ProjectsPage() {
  const scans = await listScans()
  const running: Row[] = [
    ...scans.map((scan) => ({
      key: scan.id,
      title: scan.label,
      blurb: `${(scan.approxPoints / 1e6).toFixed(1)} million lidar points to fly through, on a screen or in a headset. ${scan.credit}`,
      href: `/projects/scan/${scan.id}`,
    })),
    ...DEMOS.map((demo) => ({ key: demo.id, ...demo })),
  ]
  const written: Row[] = PROJECTS.map((p) => ({ key: p.id, title: p.title, blurb: p.blurb, href: p.href, accent: p.accent }))

  return (
    <main>
      <h1 className="pf-title">Projects</h1>
      <Rows heading="Try it" rows={running} />
      <Rows heading="Read about it" rows={written} />
    </main>
  )
}

function Rows({ heading, rows }: { heading: string; rows: Row[] }) {
  return (
    <section className="pf-group">
      <h2 className="pf-h2">{heading}</h2>
      <ul className="pf-list">
        {rows.map((row, i) => (
          <li key={row.key}>
            <Link
              href={row.href}
              className="pf-row"
              style={row.accent ? { ["--pf-accent" as string]: row.accent } : undefined}
            >
              <span className="pf-row-num" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <span className="pf-row-title">{row.title}</span>
              <span className="pf-row-blurb">{row.blurb}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
