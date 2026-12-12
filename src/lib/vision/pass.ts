import * as THREE from "three"
import { Pass } from "postprocessing"
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js"

import { VISION_POINTS, VISION_POINTS_FEW, VISION_RIM_COLOR } from "@/config/vision"
import { vision, visionAlso, visionCovers, visionOnly, visionShows } from "@/helpers/vision"
import { visionCloud } from "@/lib/vision/points"

/** Portals the circle can be behind at once. There are two on the island. */
const MAX_COVERS = 2
const CORNER = new THREE.Vector3()

/** Near is the site's orange, far is the beacon's blue, and what is between
 *  them is neither: a straight mix of the two is gray. */
const RAMP = /* glsl */ `
vec3 ramp(float z) {
  vec3 warm = vec3(1.0, 0.34, 0.07);
  vec3 pale = vec3(0.95, 0.86, 0.68);
  vec3 cool = vec3(0.03, 0.42, 0.9);
  return z < 23.0 ? mix(warm, pale, smoothstep(8.0, 23.0, z)) : mix(pale, cool, smoothstep(23.0, 40.0, z));
}
`

/** What anything drawn into the view needs in order to know what is in front of
 *  it, since the view has no depth of its own. */
export const visionDepth = {
  uDepth: { value: null as THREE.Texture | null },
  uNear: { value: 0.5 },
  uFar: { value: 1000 },
}

export const VISION_DEPTH_GLSL = /* glsl */ `
uniform highp sampler2D uDepth;
uniform float uNear;
uniform float uFar;
/** One over the distance. Straight across any flat thing, which is what lets a
 *  bend in it be told from a slope. */
float inverseZ(ivec2 p) {
  float d = texelFetch(uDepth, clamp(p, ivec2(0), textureSize(uDepth, 0) - 1), 0).r;
  return (1.0 - d * (uFar - uNear) / uFar) / uNear;
}
`

const FLAT_VERTEX = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`

const EDGES = /* glsl */ `
${VISION_DEPTH_GLSL}
${RAMP}
/** How much of the world one pixel is, at arm's length. */
uniform float uPixel;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float w = inverseZ(p);
  float l = inverseZ(p + ivec2(-1, 0));
  float r = inverseZ(p + ivec2(1, 0));
  float u = inverseZ(p + ivec2(0, 1));
  float d = inverseZ(p + ivec2(0, -1));
  float most = max(w, max(max(l, r), max(u, d)));
  float bend = max(abs(l + r - 2.0 * w), abs(u + d - 2.0 * w)) / (most * uPixel);
  float z = 1.0 / most;
  float outline = smoothstep(14.0, 60.0, bend);
  // The folds between one facet and the next. Let go of with distance, where
  // the sea is nothing but.
  float fold = smoothstep(0.25, 1.0, bend) * (1.0 - smoothstep(12.0, 46.0, z));
  vec3 color = vec3(0.0035, 0.008, 0.013);
  // Just enough on the solid things for them to be in front of each other.
  color += ramp(1.0 / w) * 0.012 * (1.0 - smoothstep(50.0, 120.0, 1.0 / w));
  color += ramp(z) * max(outline * 0.8, fold * 0.2);
  gl_FragColor = vec4(color, 1.0);
}
`

const POINTS_VERTEX = /* glsl */ `
uniform float uScale;
uniform float uRatio;
varying float vZ;
void main() {
  vec4 eye = modelViewMatrix * vec4(position, 1.0);
  vZ = -eye.z;
  gl_Position = projectionMatrix * eye;
  gl_PointSize = clamp(uScale / vZ, 0.9, 2.8) * uRatio;
}
`

const POINTS_FRAGMENT = /* glsl */ `
${VISION_DEPTH_GLSL}
${RAMP}
varying float vZ;
void main() {
  // Behind something. The slack is for the sea and the palms, which have moved
  // since they were measured.
  if (vZ * inverseZ(ivec2(gl_FragCoord.xy)) > 1.02) discard;
  vec2 off = gl_PointCoord - 0.5;
  if (dot(off, off) > 0.25) discard;
  gl_FragColor = vec4(ramp(vZ) * (0.9 - 0.45 * smoothstep(14.0, 60.0, vZ)), 1.0);
}
`

const LENS = /* glsl */ `
${VISION_DEPTH_GLSL}
uniform sampler2D uView;
uniform vec2 uSize;
uniform vec3 uLens;
uniform float uAll;
uniform float uRatio;
uniform vec3 uRim;
uniform vec2 uCover[${MAX_COVERS * 4}];
uniform vec3 uCoverZ[${MAX_COVERS}];
uniform int uCovers;
float side(vec2 a, vec2 b, vec2 p) { return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }
/** 1 where a portal is the nearest thing: inside its outline on the screen,
 *  and at its depth, so that a tree in front of one is still the tree. */
float covered(vec2 p) {
  if (uCovers == 0) return 0.0;
  float w = inverseZ(ivec2(p));
  for (int i = 0; i < ${MAX_COVERS}; i++) {
    if (i >= uCovers) break;
    vec4 s = vec4(
      side(uCover[i * 4], uCover[i * 4 + 1], p),
      side(uCover[i * 4 + 1], uCover[i * 4 + 2], p),
      side(uCover[i * 4 + 2], uCover[i * 4 + 3], p),
      side(uCover[i * 4 + 3], uCover[i * 4], p));
    if (any(lessThan(s, vec4(0.0))) && any(greaterThan(s, vec4(0.0)))) continue;
    // One over the distance is straight across a flat face on the screen.
    float face = dot(uCoverZ[i], vec3(p, 1.0));
    if (abs(w - face) < face * 0.03) return 1.0;
  }
  return 0.0;
}
void main() {
  float d = distance(gl_FragCoord.xy, uLens.xy) - uLens.z;
  float open = 1.0 - covered(gl_FragCoord.xy);
  float inside = max(1.0 - smoothstep(-1.0, 1.0, d), uAll) * open;
  float rim = (1.0 - smoothstep(0.7 * uRatio, 1.6 * uRatio, abs(d))) * open;
  // A little shade outside it, or it has no edge against a pale sky.
  float shade = 0.4 * exp(-max(d, 0.0) / (9.0 * uRatio)) * (1.0 - inside) * open;
  // Past one, so that the bright parts glow.
  vec3 view = texture2D(uView, gl_FragCoord.xy / uSize).rgb * 1.5;
  // The glass, darkening toward its edge.
  view *= mix(1.0, smoothstep(0.0, -60.0 * uRatio, d) * 0.5 + 0.5, 1.0 - uAll);
  float alpha = max(inside, shade);
  gl_FragColor = vec4(mix(view * inside / max(alpha, 0.001), uRim * 1.3, rim * (1.0 - uAll)), max(alpha, rim * (1.0 - uAll)));
}
`

/** How far past the circle its shade reaches, in CSS pixels. */
const SKIRT = 34

/** The machine view, and the circle it is seen through.
 *
 *  A PASS AND NOT AN EFFECT. An effect is folded in with its neighbours and
 *  the glow is worked out before any of them, so the sun would shine through
 *  the lens; and an effect is there every frame, where a pass that is switched
 *  off is not drawn at all.
 *
 *  ONLY THE SQUARE THE CIRCLE IS IN IS EVER TOUCHED. This page's frame rate is
 *  a matter of how many pixels get drawn, so the view is made and laid down
 *  inside that square, straight onto the picture, with no copy of the screen
 *  anywhere. */
export class VisionPass extends Pass {
  // Four bytes a pixel, and dark colours spaced the way eyes are.
  private view = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.SRGBColorSpace, depthBuffer: false })
  private depth = visionDepth.uDepth
  private near = visionDepth.uNear
  private far = visionDepth.uFar
  private ratio = { value: 1 }

  private edges = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { uDepth: this.depth, uNear: this.near, uFar: this.far, uPixel: { value: 0.001 } },
    vertexShader: FLAT_VERTEX,
    fragmentShader: EDGES,
    depthTest: false,
    depthWrite: false,
  }))
  private cloud = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: { uDepth: this.depth, uNear: this.near, uFar: this.far, uRatio: this.ratio, uScale: { value: 1 } },
    vertexShader: POINTS_VERTEX,
    fragmentShader: POINTS_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  }))
  private lens = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: {
      uView: { value: this.view.texture },
      uSize: { value: new THREE.Vector2() },
      uLens: { value: new THREE.Vector3() },
      uAll: { value: 0 },
      uRatio: this.ratio,
      uRim: { value: new THREE.Color(VISION_RIM_COLOR) },
      uDepth: this.depth,
      uNear: this.near,
      uFar: this.far,
      uCover: { value: Array.from({ length: MAX_COVERS * 4 }, () => new THREE.Vector2()) },
      uCoverZ: { value: Array.from({ length: MAX_COVERS }, () => new THREE.Vector3()) },
      uCovers: { value: 0 },
    },
    vertexShader: FLAT_VERTEX,
    fragmentShader: LENS,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  }))
  private camera3d: THREE.PerspectiveCamera
  /** One over each portal corner's distance, kept between frames. */
  private inverse = [0, 0, 0, 0]

  constructor(camera: THREE.PerspectiveCamera) {
    super("VisionPass")
    this.camera3d = camera
    this.needsSwap = false
    this.needsDepthTexture = true
    this.enabled = false
    this.cloud.frustumCulled = false
  }

  override setDepthTexture(texture: THREE.Texture | null) {
    this.depth.value = texture
  }

  override setSize(width: number, height: number) {
    this.view.setSize(width, height)
    ;(this.lens.material as THREE.ShaderMaterial).uniforms.uSize.value.set(width, height)
  }

  /** Where the circle is, before every frame. Off means not drawn. */
  aim(size: { width: number; height: number }, few: boolean) {
    this.enabled = visionShows() && this.depth.value !== null
    if (!this.enabled) return
    const { uLens, uAll } = (this.lens.material as THREE.ShaderMaterial).uniforms
    this.cloud.geometry.setDrawRange(0, few ? VISION_POINTS_FEW : VISION_POINTS)
    const ratio = this.view.width / size.width
    ;(this.cloud.material as THREE.ShaderMaterial).uniforms.uScale.value = size.height * 0.028
    this.ratio.value = ratio
    uLens.value.set(vision.x * ratio, this.view.height - vision.y * ratio, vision.r * ratio)
    uAll.value = vision.all
  }

  override render(renderer: THREE.WebGLRenderer, inputBuffer: THREE.WebGLRenderTarget) {
    const { view, camera3d, cloud } = this
    const { width, height } = view
    const at = (this.lens.material as THREE.ShaderMaterial).uniforms.uLens.value as THREE.Vector3

    const reach = at.z + SKIRT * this.ratio.value
    const whole = vision.all > 0
    const x0 = whole ? 0 : Math.max(0, Math.floor(at.x - reach))
    const y0 = whole ? 0 : Math.max(0, Math.floor(at.y - reach))
    const x1 = whole ? width : Math.min(width, Math.ceil(at.x + reach))
    const y1 = whole ? height : Math.min(height, Math.ceil(at.y + reach))
    if (x1 <= x0 || y1 <= y0) return

    this.near.value = camera3d.near
    this.far.value = camera3d.far
    ;(this.edges.material as THREE.ShaderMaterial).uniforms.uPixel.value =
      (2 * Math.tan((camera3d.fov * Math.PI) / 360)) / height
    if (visionCloud.current && cloud.geometry !== visionCloud.current) {
      cloud.geometry.dispose()
      cloud.geometry = visionCloud.current
    }

    const { autoClear } = renderer
    renderer.autoClear = false

    view.scissor.set(x0, y0, x1 - x0, y1 - y0)
    view.scissorTest = true
    renderer.setRenderTarget(view)
    this.edges.render(renderer)
    renderer.render(cloud, camera3d)
    for (const object of visionAlso) renderer.render(object, camera3d)
    for (const object of visionOnly) {
      object.visible = true
      renderer.render(object, camera3d)
      object.visible = false
    }

    this.findCovers(x0, y0, x1, y1)

    inputBuffer.scissor.copy(view.scissor)
    inputBuffer.scissorTest = true
    renderer.setRenderTarget(inputBuffer)
    this.lens.render(renderer)
    inputBuffer.scissorTest = false
    inputBuffer.scissor.set(0, 0, inputBuffer.width, inputBuffer.height)

    renderer.autoClear = autoClear
  }

  /** The portals in the square being drawn: each one's outline in this
   *  target's pixels, and its depth across them. */
  private findCovers(x0: number, y0: number, x1: number, y1: number) {
    const { uCover, uCoverZ, uCovers } = (this.lens.material as THREE.ShaderMaterial).uniforms
    const corners = uCover.value as THREE.Vector2[]
    const planes = uCoverZ.value as THREE.Vector3[]
    const camera = this.camera3d
    const { width, height } = this.view
    let found = 0
    for (const cover of visionCovers) {
      if (found === MAX_COVERS) break
      if (!cover.object.visible) continue
      const base = found * 4
      let behind = false
      let left = Infinity
      let right = -Infinity
      let bottom = Infinity
      let top = -Infinity
      const inverse = this.inverse
      for (let i = 0; i < 4; i++) {
        // Round the face in order, so the outline is a loop.
        const sx = i === 0 || i === 3 ? -1 : 1
        const sy = i < 2 ? -1 : 1
        CORNER.set((sx * cover.width) / 2, (sy * cover.height) / 2, 0)
          .applyMatrix4(cover.object.matrixWorld)
          .applyMatrix4(camera.matrixWorldInverse)
        if (CORNER.z > -camera.near) {
          behind = true
          break
        }
        inverse[i] = -1 / CORNER.z
        CORNER.applyMatrix4(camera.projectionMatrix)
        const px = (CORNER.x * 0.5 + 0.5) * width
        const py = (CORNER.y * 0.5 + 0.5) * height
        corners[base + i].set(px, py)
        left = Math.min(left, px)
        right = Math.max(right, px)
        bottom = Math.min(bottom, py)
        top = Math.max(top, py)
      }
      if (behind || right < x0 || left > x1 || top < y0 || bottom > y1) continue
      // One over the distance as a*x + b*y + c, from three of the corners.
      const p0 = corners[base]
      const p1 = corners[base + 1]
      const p3 = corners[base + 3]
      const det = (p1.x - p0.x) * (p3.y - p0.y) - (p3.x - p0.x) * (p1.y - p0.y)
      if (Math.abs(det) < 1e-6) continue
      const d1 = inverse[1] - inverse[0]
      const d3 = inverse[3] - inverse[0]
      const a = (d1 * (p3.y - p0.y) - d3 * (p1.y - p0.y)) / det
      const b = ((p1.x - p0.x) * d3 - (p3.x - p0.x) * d1) / det
      planes[found].set(a, b, inverse[0] - a * p0.x - b * p0.y)
      found++
    }
    uCovers.value = found
  }

  override dispose() {
    super.dispose()
    this.view.dispose()
    for (const quad of [this.edges, this.lens]) {
      quad.material.dispose()
      quad.dispose()
    }
    ;(this.cloud.material as THREE.ShaderMaterial).dispose()
  }
}
