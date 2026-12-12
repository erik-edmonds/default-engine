"use client"

import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"

import { roomLight, usePortalLive } from "@/helpers/portalLive"

/** The room both portals open onto: black, a mirror for a floor, and a band of
 *  fog lying along the horizon. After pmndrs's Image Gallery example.
 *
 *  Drei's MeshReflectorMaterial, which that example uses, draws its reflection
 *  from a useFrame: every frame, for every portal, seen or not. This draws it
 *  when the floor itself is drawn, so a portal nobody is stood at costs
 *  nothing, and the warm-up behind the loading screen reaches it. */

const FLOOR_SIZE = 80
const SKY_RADIUS = 40

/** The reflection is drawn at the screen's own drawing size, up to this wide.
 *
 *  It was a fixed 1024 x 640, and that, not the blur, was the last of the
 *  softness: at 1710 x 1073 on a 2x screen the floor stretched it more than
 *  three times over. Multisampled, so its edges are smooth without a blur to
 *  smooth them. */
const MIRROR_MOST_WIDTH = 2048
const MIRROR_SAMPLES = 4
/** The blur, a round at a time: how many texels apart it looks, sideways and
 *  up and down. Wider sideways, as it is off a real floor at a low angle. A
 *  round under one texel apart cannot comb.
 *
 *  One light round, at the screen's own size: a polished floor rather than a
 *  pane of glass, and no more than that. */
const BLUR_ROUNDS = [{ across: 0.4, down: 0.3 }]
/** From how far off the rounds are that wide. Further than this and they
 *  narrow, or the same smear is a bigger share of a smaller object. */
const BLUR_FROM = 3.2

/** The fog, as a brightness in linear light, and how quickly it thins above
 *  the horizon and below it. The last two are sines of the angle, so it looks
 *  the same through the window as it does from inside. */
const FOG = { strength: 0.05, above: 0.1, below: 0.075 }

/** How much of the floor the reflection takes over at the foot of the object,
 *  and how far up the object it has faded to about a third.
 *
 *  A metal floor rather than a lit one: under a model the floor's own colour
 *  gives way to the reflection instead of the reflection being added on top
 *  of it, which read as milky. TINT is how much of the room's colour the
 *  reflection takes on, as polished metal does; SHEEN darkens the bare floor a
 *  little, so the reflection has something to stand out against. */
const REFLECTION = { strength: 0.95, fade: 1.6 }
const METAL = { tint: 0.3, sheen: 0.18 }

/** How much darker the painted floor is than the painted wall. */
const FLOOR_SHADE = 0.72

/** A mist in the room's own colour, lying on the horizon, so the darker floor
 *  comes up to meet the wall instead of stopping at a line. How quickly it
 *  thins above the horizon and below it (sines of the angle, as the fog's
 *  are), how much lighter than the room it is, and how much of the reflection
 *  it swallows where it is thickest. On a black room it is black, and only the
 *  last of these does anything. */
const MIST = { above: 0.1, below: 0.16, lift: 0.18, swallows: 0.6 }

const fog = /* glsl */ `
  // "up" is the sine of the angle above the horizon, "ahead" how far round
  // from straight ahead.
  float fogAt(float up, float ahead) {
    float thin = abs(up) / (up > 0.0 ? ${FOG.above.toFixed(3)} : ${FOG.below.toFixed(3)});
    return ${FOG.strength.toFixed(3)} * exp(-pow(thin, 1.35)) * mix(0.35, 1.0, smoothstep(0.55, 1.0, ahead));
  }
  float mistAt(float up) {
    float thin = abs(up) / (up > 0.0 ? ${MIST.above.toFixed(3)} : ${MIST.below.toFixed(3)});
    return exp(-pow(thin, 1.3));
  }
  vec3 misted(vec3 colour, float mist) {
    return colour * (1.0 + ${MIST.lift.toFixed(3)} * mist);
  }
  // Half a step of grain, or so slow a fade shows up as bands.
  vec3 grained(vec3 colour) {
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 s = sqrt(colour) + (n - 0.5) / 255.0;
    return s * s * step(0.0, s);
  }`

/** A colour laid under the room, and the wavy front that carries the next one
 *  across it. Measured on the screen, not in the room, so it sweeps the same
 *  way whether you are inside or looking in through the window.
 *
 *  `front` runs 0 to 1: at 0 everything is `from`, at 1 everything is `to`,
 *  and at 0.5 the front is in the middle of the screen. `side` is 1 for the
 *  new colour coming in from the right, -1 from the left. Left at black, the
 *  room is the black room it always was. */
export interface MirrorPaint {
  from: { value: THREE.Color }
  to: { value: THREE.Color }
  front: { value: number }
  side: { value: number }
  time: { value: number }
}

export const createMirrorPaint = (): MirrorPaint => ({
  from: { value: new THREE.Color(0, 0, 0) },
  to: { value: new THREE.Color(0, 0, 0) },
  front: { value: 1 },
  side: { value: 1 },
  time: { value: 0 },
})

const paint = /* glsl */ `
  uniform vec3 paintFrom;
  uniform vec3 paintTo;
  uniform float paintFront;
  uniform float paintSide;
  uniform float paintTime;
  varying vec4 vClip;
  vec3 painted() {
    vec2 screen = vClip.xy / vClip.w;
    // 0 at the edge the new colour comes in from, 1 at the far one.
    float across = (paintSide > 0.0 ? 1.0 - screen.x : screen.x + 1.0) * 0.5;
    // A liquid edge rather than a ruled one: three waves up the screen,
    // drifting, so it never looks the same twice.
    float wave = 0.05 * sin(screen.y * 3.1 + paintTime * 1.7)
               + 0.03 * sin(screen.y * 7.3 - paintTime * 2.6)
               + 0.015 * sin(screen.y * 13.0 + paintTime * 3.4);
    // From just off one edge to just off the other, through the middle at 0.5.
    float reach = paintFront * 1.3 - 0.15;
    float soft = fwidth(across) * 1.5;
    float covered = 1.0 - smoothstep(reach - soft, reach + soft, across - wave);
    return mix(paintFrom, paintTo, covered);
  }`

const paintUniforms = (p: MirrorPaint) => ({
  paintFrom: p.from,
  paintTo: p.to,
  paintFront: p.front,
  paintSide: p.side,
  paintTime: p.time,
})

const skyVertex = /* glsl */ `
  varying vec3 vPlace;
  varying vec3 vEye;
  varying vec4 vClip;
  void main() {
    vPlace = position;
    vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vClip = gl_Position;
  }`
const skyFragment = /* glsl */ `
  uniform float lit;
  varying vec3 vPlace;
  varying vec3 vEye;
  ${fog}
  ${paint}
  void main() {
    vec3 way = normalize(vPlace - vEye);
    vec3 wall = misted(painted(), mistAt(way.y));
    gl_FragColor = vec4(grained(wall + vec3(fogAt(way.y, -way.z))), lit);
    #include <colorspace_fragment>
  }`

const floorVertex = /* glsl */ `
  uniform mat4 mirror;
  varying vec4 vMirror;
  varying vec3 vPlace;
  varying vec3 vEye;
  varying vec4 vClip;
  void main() {
    vMirror = mirror * vec4(position, 1.0);
    vPlace = position;
    vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vClip = gl_Position;
  }`
const floorFragment = /* glsl */ `
  uniform sampler2D reflection;
  uniform float lit;
  uniform float stands;
  varying vec4 vMirror;
  varying vec3 vPlace;
  varying vec3 vEye;
  ${fog}
  ${paint}
  void main() {
    vec3 way = normalize(vPlace - vEye);
    // How far up the object this point of the floor is showing: the same
    // whether the camera is inside or still out at the window.
    float along = max(vEye.z - vPlace.z, 0.05);
    float upIt = vEye.y * max((vEye.z - stands) / along - 1.0, 0.0);
    // Alpha says where there is something to reflect at all: the target is
    // cleared to nothing, and the models are opaque.
    vec4 mirrored = texture2DProj(reflection, vMirror);
    float mist = mistAt(way.y);
    float take = ${REFLECTION.strength.toFixed(3)} * exp(-upIt / ${REFLECTION.fade.toFixed(3)});
    // Far off, the reflection goes into the mist rather than ending at it.
    take *= 1.0 - ${MIST.swallows.toFixed(3)} * mist;
    vec3 paint = painted();
    vec3 hue = paint / max(max(paint.r, paint.g), max(paint.b, 0.001));
    vec3 metal = mirrored.rgb / max(mirrored.a, 0.001) * mix(vec3(1.0), hue, ${METAL.tint.toFixed(3)});
    // The floor a shade under the wall, rising to the wall's own colour where
    // the mist lies, so the two meet without a step.
    vec3 ground = misted(paint * mix(${FLOOR_SHADE.toFixed(3)}, 1.0, mist), mist);
    ground *= 1.0 - ${METAL.sheen.toFixed(3)} * (1.0 - mist);
    vec3 floorColour = mix(ground, metal, clamp(mirrored.a * take, 0.0, 1.0));
    gl_FragColor = vec4(grained(floorColour + vec3(fogAt(way.y, -way.z))), lit);
    #include <colorspace_fragment>
  }`

const blurVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`
const blurFragment = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 stride;
  varying vec2 vUv;
  void main() {
    vec4 sum = texture2D(map, vUv) * 0.1270;
    for (int i = 1; i <= 8; i++) {
      float x = float(i);
      float weight = 0.1270 * exp(-x * x / 19.6);
      sum += (texture2D(map, vUv + stride * x) + texture2D(map, vUv - stride * x)) * weight;
    }
    gl_FragColor = sum;
  }`

const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

const floorAt = new THREE.Vector3()
const eyeAt = new THREE.Vector3()
const up = new THREE.Vector3()
const toEye = new THREE.Vector3()
const look = new THREE.Vector3()
const turn = new THREE.Matrix4()
const screenSize = new THREE.Vector2()

class Mirror {
  readonly group = new THREE.Group()
  private lit = { value: 0 }
  private matrix = { value: new THREE.Matrix4() }
  private sharp = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: MIRROR_SAMPLES })
  private across = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  private soft = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  private camera = new THREE.PerspectiveCamera()
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private floor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private blur: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>

  private stands: number
  /** Going in or out draws the room twice, from the one place. */
  private drawn = false

  constructor(floorY: number, stands: number, paint: MirrorPaint) {
    this.stands = stands
    const faded = { transparent: true, depthWrite: false, toneMapped: false }
    this.sky = new THREE.Mesh(
      // Down to just under the horizon. The floor has the rest, and the two
      // of them covering the same screen twice is most of what this costs.
      new THREE.SphereGeometry(SKY_RADIUS, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2 + 0.03),
      new THREE.ShaderMaterial({ ...faded, side: THREE.BackSide, uniforms: { lit: this.lit, ...paintUniforms(paint) }, vertexShader: skyVertex, fragmentShader: skyFragment }),
    )
    // Drawn after everything solid and before anything see-through.
    this.sky.renderOrder = -2

    const plane = new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE)
    // Laid down in the geometry, so the mesh's own y is up.
    plane.rotateX(-Math.PI / 2)
    this.floor = new THREE.Mesh(
      plane,
      new THREE.ShaderMaterial({
        ...faded,
        uniforms: {
          lit: this.lit,
          mirror: this.matrix,
          reflection: { value: this.soft.texture },
          stands: { value: stands },
          ...paintUniforms(paint),
        },
        vertexShader: floorVertex,
        fragmentShader: floorFragment,
      }),
    )
    this.floor.position.y = floorY
    this.floor.renderOrder = -1
    this.floor.onBeforeRender = (gl, scene, camera) => this.reflect(gl, scene as THREE.Scene, camera)

    this.blur = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { map: { value: null }, stride: { value: new THREE.Vector2() } },
        vertexShader: blurVertex,
        fragmentShader: blurFragment,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    this.blur.frustumCulled = false

    this.group.add(this.sky, this.floor)
  }

  /** Paint the room with a different set of uniforms. */
  repaint(paint: MirrorPaint) {
    for (const mesh of [this.sky, this.floor]) Object.assign(mesh.material.uniforms, paintUniforms(paint))
  }

  /** Once a frame. */
  begin(lit: number) {
    this.lit.value = lit
    this.drawn = false
  }

  dispose() {
    for (const target of [this.sharp, this.across, this.soft]) target.dispose()
    for (const mesh of [this.sky, this.floor, this.blur]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }

  /** Put the camera under the floor, looking up, and draw what it sees. */
  private reflect(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    if (this.drawn) return
    this.drawn = true
    const world = this.floor.matrixWorld
    floorAt.setFromMatrixPosition(world)
    eyeAt.setFromMatrixPosition(camera.matrixWorld)
    up.set(0, 1, 0).transformDirection(world)
    toEye.subVectors(eyeAt, floorAt)
    // Nothing to see from underneath.
    if (toEye.dot(up) <= 0) return

    const under = this.camera
    under.position.copy(toEye).reflect(up).add(floorAt)
    turn.extractRotation(camera.matrixWorld)
    look.set(0, 0, -1).applyMatrix4(turn).reflect(up).add(under.position)
    under.up.set(0, 1, 0).applyMatrix4(turn).reflect(up)
    under.lookAt(look)
    under.updateMatrixWorld()
    under.projectionMatrix.copy(camera.projectionMatrix)
    under.projectionMatrixInverse.copy(camera.projectionMatrixInverse)

    this.matrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(under.projectionMatrix)
      .multiply(under.matrixWorldInverse)
      .multiply(world)

    const previous = gl.getRenderTarget()
    const { autoClear, toneMapping } = gl
    const xr = gl.xr.enabled
    const shadows = gl.shadowMap.autoUpdate
    const alpha = gl.getClearAlpha()
    const { background } = scene
    const { sky, floor } = this

    sky.visible = floor.visible = false
    scene.background = null
    gl.autoClear = true
    gl.xr.enabled = false
    gl.shadowMap.autoUpdate = false
    gl.toneMapping = THREE.NoToneMapping
    gl.setClearAlpha(0)

    // The screen's own size, so the floor never has to stretch it.
    gl.getDrawingBufferSize(screenSize)
    const shrink = Math.min(1, MIRROR_MOST_WIDTH / Math.max(1, screenSize.x))
    const width = Math.max(1, Math.round(screenSize.x * shrink))
    const height = Math.max(1, Math.round(screenSize.y * shrink))
    if (this.sharp.width !== width || this.sharp.height !== height) {
      for (const target of [this.sharp, this.across, this.soft]) target.setSize(width, height)
    }

    gl.setRenderTarget(this.sharp)
    gl.render(scene, under)
    const near = Math.min(1, BLUR_FROM / (toEye.length() - this.stands))
    let from = this.sharp
    for (const { across, down } of BLUR_ROUNDS) {
      this.smear(gl, from, this.across, (across * near) / width, 0)
      this.smear(gl, this.across, this.soft, 0, (down * near) / height)
      from = this.soft
    }

    sky.visible = floor.visible = true
    scene.background = background
    gl.autoClear = autoClear
    gl.xr.enabled = xr
    gl.shadowMap.autoUpdate = shadows
    gl.toneMapping = toneMapping
    gl.setClearAlpha(alpha)
    gl.setRenderTarget(previous)
  }

  private smear(gl: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number) {
    const { uniforms } = this.blur.material
    uniforms.map.value = from.texture
    uniforms.stride.value.set(x, y)
    gl.setRenderTarget(to)
    gl.render(this.blur, quadCamera)
  }
}

const dim = (light: THREE.Light | null, full: number, lit: number) => {
  if (light) light.intensity = full * lit
}

export interface MirrorRoomProps {
  /** How far below the middle of the window the floor is. */
  floor: number
  /** How far in the object stands, as a z. */
  stands: number
  /** From in front, from everywhere, and from behind. */
  light: { key: number; fill: number; rim: number }
  /** A colour for the room and the front that changes it, driven by whoever
   *  passes it in. A different one is picked up as it arrives: a hot reload
   *  of whoever owns it makes a new one, and a room still bound to the old one
   *  stayed whatever colour that was last given. */
  paint?: MirrorPaint
}

export function MirrorRoom({ floor, stands, light, paint }: MirrorRoomProps) {
  const live = usePortalLive()
  const [mirror] = useState(() => new Mirror(floor, stands, paint ?? createMirrorPaint()))
  const key = useRef<THREE.DirectionalLight>(null)
  const fill = useRef<THREE.AmbientLight>(null)
  const rim = useRef<THREE.DirectionalLight>(null)

  useEffect(() => () => mirror.dispose(), [mirror])
  useEffect(() => {
    if (paint) mirror.repaint(paint)
  }, [mirror, paint])

  useFrame(() => {
    const lit = roomLight(live?.current.value ?? 1)
    mirror.begin(lit)
    dim(key.current, light.key, lit)
    dim(fill.current, light.fill, lit)
    dim(rim.current, light.rim, lit)
  })

  return (
    <>
      <primitive object={mirror.group} />
      <ambientLight ref={fill} intensity={0} />
      <directionalLight ref={key} position={[2.6, 3.4, 2.2]} intensity={0} />
      <directionalLight ref={rim} position={[-3, 1.6, -6]} intensity={0} />
    </>
  )
}
