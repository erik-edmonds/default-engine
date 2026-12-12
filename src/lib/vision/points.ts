import * as THREE from "three"

import { VISION_POINTS } from "@/config/vision"

/** The island as a cloud of points, for the machine view.
 *
 *  Measured once, behind the loading screen, off whatever is standing there.
 *  Things that move are left to the outlines, which come from the depth of the
 *  finished picture and so are never out of date. */

const STANDING = ["island-terrain", "palm-near", "palm-left", "palm-right"]

/** The beach is the view everybody sees first and is a small part of what there
 *  is, so a point spent there counts for more. */
const NEAR_HOME = 13
const NEAR_HOME_WEIGHT = 3
/** The sea is a third of everything, and it is flat. */
const SEA = "New_Water"
const SEA_WEIGHT = 0.3

const a = new THREE.Vector3()
const b = new THREE.Vector3()
const c = new THREE.Vector3()
const ab = new THREE.Vector3()
const ac = new THREE.Vector3()

export function measureVisionPoints(scene: THREE.Scene): THREE.BufferGeometry {
  /** Nine numbers a triangle: its corners, in the world. */
  const corners: number[] = []
  /** The area of every triangle up to and including each one. */
  const upTo: number[] = []
  let total = 0

  // Batching has just put new meshes in, and nothing has placed them yet.
  scene.updateMatrixWorld(true)

  for (const name of STANDING) {
    scene.getObjectByName(name)?.traverseVisible((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return
      if (Array.isArray(mesh.material) || mesh.material.transparent) return
      const { index, attributes } = mesh.geometry
      const count = index ? index.count : attributes.position.count
      const place = (corner: THREE.Vector3, i: number) =>
        mesh.getVertexPosition(index ? index.getX(i) : i, corner).applyMatrix4(mesh.matrixWorld)

      for (let i = 0; i + 2 < count; i += 3) {
        place(a, i)
        place(b, i + 1)
        place(c, i + 2)
        let area = ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2
        if (!(area > 0)) continue
        if (mesh.name === SEA) area *= SEA_WEIGHT
        else if (Math.hypot(a.x, a.z) < NEAR_HOME) area *= NEAR_HOME_WEIGHT
        total += area
        upTo.push(total)
        corners.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
      }
    })
  }

  const n = upTo.length ? VISION_POINTS : 0
  // Dealt out in a random order, so that drawing fewer draws all of it thinner.
  const order = new Uint32Array(n)
  for (let i = 0; i < n; i++) {
    const j = Math.floor(Math.random() * (i + 1))
    order[i] = order[j]
    order[j] = i
  }

  const at = new Float32Array(n * 3)
  let t = 0
  for (let i = 0; i < n; i++) {
    const target = ((i + Math.random()) / n) * total
    while (t < upTo.length - 1 && upTo[t] < target) t++
    let u = Math.random()
    let v = Math.random()
    if (u + v > 1) {
      u = 1 - u
      v = 1 - v
    }
    for (let k = 0; k < 3; k++) {
      const p = corners[t * 9 + k]
      at[order[i] * 3 + k] = p + u * (corners[t * 9 + 3 + k] - p) + v * (corners[t * 9 + 6 + k] - p)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.BufferAttribute(at, 3))
  return geometry
}

/** Filled in by the warm-up, read by the pass. */
export const visionCloud: { current: THREE.BufferGeometry | null } = { current: null }
