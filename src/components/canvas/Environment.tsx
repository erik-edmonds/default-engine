"use client"

import { useEffect, useMemo, useRef } from "react"
import * as THREE from "three"
import { useAtomValue } from "jotai"
import {
  PAPER_SKY,
  PAPER_FADE_IN,
  PAPER_FADE_OUT,
  PAPER_FADE_MAX_DELTA,
  skyAltitudeShare,
} from "@/config/paperSky"
import { inSkyJourney } from "@/helpers/StateProvider"
import { useFrame } from "@react-three/fiber"
// NOT drei's <Sky> -- the sky here is the custom two-colour smoothstep dome
// below. (That import was dead and has been removed.)
import { Stars, Sparkles } from "@react-three/drei"
import gsap from "gsap"

import { PRESETS, TRANSITION_SECONDS, type TimeOfDay, type EnvironmentBlend } from "./environmentPresets"
import { ISLAND_CAMERA_POSITION } from "@/config/positions"
import { glowShare, litShare, skyShare, stageRun } from "@/helpers/stage"
import { Sun } from "@/components/models/Sun"
import { Moon } from "@/components/models/Moon"
import { Campfire } from "@/components/models/Campfire"
import { DeadCampfire } from "@/components/models/DeadCampfire"
import { Aurora } from "./Aurora"
import { tweenDuration } from "@/helpers/motion"
import { sunState } from "@/helpers/sunTracker"
import { useQuality } from "@/helpers/quality"
import { TorchRing } from "@/components/canvas/TorchRing"

// dirX/dirY/dirZ describe a DIRECTION, but a directionalLight takes a
// position, and the presets' own vectors range from 31 to 49 units long. That
// spread used to travel straight into the shadow camera's depth range, so the
// depth precision -- and therefore the bias needed to avoid acne -- changed
// with the time of day. Renormalising to one fixed distance every frame makes
// the shadow frustum's near/far bracket identical in all four phases, which is
// what lets near/far be pinned tight below. Nothing downstream can tell:
// shading depends only on direction, and OceanWater.ts normalises the same
// three fields itself for uSunDirection.
const KEY_DISTANCE = 75
// Half-width of the key's orthographic shadow frustum -- the bounding radius
// of everything that actually casts (the main island, the dock, the upper
// island, the left tree, the moon island). The old +/-60 spent most of a
// 1024 map on empty ocean.
const SHADOW_EXTENT = 26
// The shadow frustum is centred on the light's target, and a directionalLight
// targets the world origin by default -- but the island group sits at y = -5.5
// (see Scene.tsx's <Merged>), so the box used to be aimed well above the
// geometry it was meant to bracket.
const SHADOW_TARGET_POSITION: [number, number, number] = [0, -4, 0]
// Sun and moon both move along this same shared arc (a circle in the X-Y
// plane) -- see environmentPresets.ts's sunAngle/moonAngle. Center/radius
// were fit so each preset's angle lands close to where the sun/moon used
// to sit as fixed positions, while any point in between traces a curved
// path instead of cutting straight through 3D space.
// ARC_CENTER_X shifted from -2 to 6 -- raising day/night's angle (see
// sunAngle/moonAngle in environmentPresets.ts) to fix "too low in the
// sky" moved the sun/moon higher (Y = center + radius*sin(angle)) but,
// as a direct side effect of moving along a shared circular arc, also
// pulled them noticeably toward screen-left (X = center + radius*cos
// (angle), and cos falls as angle rises) -- confirmed against reference
// screenshots showing both sun and moon sitting up near the top-right
// corner, not center-top. This shift compensates on the X axis for both
// bodies at once without touching the angle (height) that was just fixed.
const ARC_CENTER_X = 6
const ARC_CENTER_Y = -8
// 80, not 34. At 34 the arc ran straight THROUGH the floating-island cluster
// -- it spans z -34..-5 and stands to y 17.8, and the discs orbit at a fixed
// z of -70 (was -20), so at dawn the moon sat inside Icosphere_27 and visibly
// sliced into the rock. Terrain reaches 34 at the very most, so an 80-unit arc
// cannot intersect anything at any angle.
//
// The discs are scaled up by the same distance ratio (see the scale props on
// sunGroupRef/moonGroupRef) so they subtend what they always did: the moon
// and sun each cover, on average over a full orbit, what they covered before.
// Moving them further away must not quietly become shrinking them.
//
// One thing does change, and it is the point: at 34 units the apparent size
// swung by nearly 4 degrees over an orbit, because the discs were close enough
// for distance to vary a lot. At 80 it swings by about 1.5. A body that barely
// changes size as it crosses the sky is what reads as far away.
const ARC_RADIUS = 80
// Sun.tsx/Moon.tsx's own meshes are each rotated [PI/2, 0, 0] internally,
// which doesn't line up with lookAt()'s -Z-faces-target convention (see the
// sunGroupRef/moonGroupRef lookAt calls below) -- applied directly, the
// disc reads edge-on ("Saturn's rings") instead of face-on. These are the
// additional fixed local twists (applied on a wrapper *inside* the
// lookAt-oriented group, composing after it) that correct for that.
// Solved numerically rather than derived by hand: computed so that, at
// each model's original reference angle (day's sunAngle=35, night's
// moonAngle=39 -- the angle each used to be tuned to look right at with a
// fixed rotation), lookAt(home camera) * this twist reproduces that same
// known-good orientation exactly. Because only this twist is fixed and the
// aim-at-camera part now tracks the target every frame, unlike the old
// fixed rotation this stays correct at every *other* angle along the arc
// too, not just the one it was tuned for.
const SUN_FACE_CORRECTION: [number, number, number] = [1.2717276582045292, 0, -0.17026315366537004]
const MOON_FACE_CORRECTION: [number, number, number] = [1.2273400901573113, 0, -0.6689379884559306]
const CAMPFIRE_POSITION: [number, number, number] = [1.5, -2, 1.5]
const CAMPFIRE_LIGHT_POSITION: [number, number, number] = [1.5, -1, 1.5]
// Below this campfire-light intensity the fire reads as "out" -- swap to
// the log-only model instead of a lit flame with no light contribution.
// (The flame mesh itself isn't cross-faded -- Campfire/DeadCampfire share
// the same underlying campfire.glb but there's no clean per-mesh opacity
// hook without invasive changes to those files, so this one decorative
// detail is a threshold swap rather than a smooth fade like everything
// else here.)
const CAMPFIRE_LIT_THRESHOLD = 0.5
// The campfire uses a Schmitt trigger (two thresholds), not one, because a
// single threshold on a linearly-tweened value can only ever fire at a fixed
// FRACTION of a transition -- and the fraction that's right in one direction
// is wrong in the other. Day's campfireIntensity is 0 and evening's is 3, so
// one threshold at 0.5 lit the fire 17% into the day->evening blend: barely
// past noon, with the sun still high. Raising that single number to fix it
// would have put the fire out almost immediately during dawn->day instead,
// where 0.5 is currently right.
//
// So: it takes a real dusk to CATCH (2.6, ~87% of the way into evening), but
// once lit it keeps burning down to embers (CAMPFIRE_LIT_THRESHOLD above)
// before going out. That leaves dawn lit and the dawn->day burn-out timing
// exactly as they were, and only delays the evening ignition.
const CAMPFIRE_IGNITE_THRESHOLD = 2.6
// How fast the campfire's light eases toward its lit/unlit target, in
// THREE.MathUtils.damp lambda terms (~1s to close most of the gap). Without
// this the light would snap on at ignition, since by then the tweened value
// is already most of the way to full.
const CAMPFIRE_GLOW_DAMP = 2.5

// Aurora visibility now tracks the sun's own live position (sunOpacity,
// already tweened every frame below) instead of the preset-level
// auroraOpacity field. auroraOpacity only differs between "night" (1) and
// every other preset (0), tweened over the FULL segment duration -- during
// an evening -> night transition that fades it in gradually across the
// entire ~60s segment, so it was visibly appearing well before the sun had
// actually gone down (and, symmetrically, lingering into dawn after the sun
// was already rising). Gating on sunOpacity instead ties the aurora to the
// sun's actual height in the sky: full aurora only once the sun is
// essentially at the horizon/below (<= FLOOR), fully gone by the time the
// sun is noticeably up again (>= CEIL).
const AURORA_SUN_OPACITY_FLOOR = 0.05
const AURORA_SUN_OPACITY_CEIL = 0.2

/** How far the island's four-role rig is dimmed once the paper world is fully
 *  up. Not to zero: the avatar is still a 3D character in the middle of the
 *  frame and losing all of its modelling makes it read as a sticker. */
const ISLAND_RIG_DIM = 0.75

/** The paper world's own light. Neutral, nearly frontal, and flat -- the
 *  cutouts carry their colour in their own textures and want to be lit evenly,
 *  not modelled. Placed in front and slightly above the corridor so the cloud
 *  normals read without any one edge catching a hot highlight. */
const PAPER_LIGHT = {
  ambient: "#e8f1fb",
  ambientIntensity: 1.5,
  key: "#ffffff",
  keyIntensity: 1.6,
  keyPosition: [6, 14, 26] as [number, number, number],
} as const

const skyVertexShader = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const skyFragmentShader = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  /** 0 = the island's sky, 1 = the paper backdrop. Crossfaded, never switched:
   *  a cut here is exactly the abrupt hand-over the journey used to have. */
  uniform float uPaper;
  uniform vec3 uPaperBase;
  uniform vec3 uPaperStripe;
  uniform float uStripeFreq;
  varying vec3 vPos;
  void main() {
    // Single monotonic curve, horizon (lightest) to zenith (darkest) -- no
    // branch at y=0. A mirrored two-branch curve (mix outward from the
    // same horizon color on both sides) reads as a reflection, and a power
    // curve with exponent<1 has infinite slope exactly at y=0, which shows
    // up as a hard seam right where a level camera looks most. smoothstep
    // is monotonic non-decreasing (so it's always "gradually darker the
    // higher it gets," never darkening back down) and C1-continuous
    // everywhere (no seam); the window below is tuned to where the camera
    // actually looks, so most of the visible sky (not just a thin sliver
    // right at the horizon) shows real gradient contrast.
    vec3 dir = normalize(vPos);
    float y = dir.y;
    float t = smoothstep(-0.2, 0.55, y);
    vec3 sky = mix(uHorizon, uTop, t);

    // ---------------------------------------------------------- construction paper
    //
    // The sky journey's destination is a flat paper world, so the dome turns
    // into the sheet it is pinned to rather than a second dome being mounted
    // over the first: one mesh, one material, one writer, and a uniform to
    // cross between them.
    //
    // Stripes run with the AZIMUTH, not with world x. A plane of constant x
    // cuts a sphere in a circle that closes over the top, so world-x stripes
    // converge to a point at the zenith and read as a beach ball; by azimuth
    // they stay parallel all the way up, which is what a sheet of striped
    // paper behind the scene looks like.
    float az = atan(dir.x, dir.z);
    // uStripeFreq is stripes per FULL TURN, and it must be an even integer --
    // that is the whole seam fix. atan returns (-PI, PI], so the two sides of
    // the wrap are the same direction in space but +PI and -PI in the formula.
    // The old value was stripes per RADIAN (16), which is 100.53 per turn, so
    // the two sides evaluated to fract(+50.27) = 0.265 and fract(-50.27) =
    // 0.735 -- a hard vertical discontinuity from zenith to nadir, which is the
    // "two uneven pieces of texture" in the backdrop. With an even integer
    // count both sides land on fract(+/-N/2) = 0 and the seam cannot exist.
    float s = fract(az * uStripeFreq / 6.283185307179586);
    // Soft-edged bands. The reference paper has a slight sheen rather than a
    // hard print edge, so this is a smoothstep pair, not a step().
    float band = smoothstep(0.0, 0.22, s) * (1.0 - smoothstep(0.5, 0.72, s));
    vec3 paper = mix(uPaperBase, uPaperStripe, band * 0.55);

    // Paper is lit by the room it is in: a little brighter toward the middle,
    // falling off at the top and the edges. Without this it reads as a flat
    // fill and the cutouts in front of it have nothing to sit against.
    paper *= 1.0 - 0.28 * smoothstep(0.1, 0.95, abs(y));
    // No horizontal vignette. It used to key off abs(dir.x), a WORLD axis --
    // harmless when the camera never turned, but the flight banks now, so it
    // would slide across the backdrop as the heading changes. A vignette that
    // moves relative to the paper it is printed on reads as a lighting bug.


    gl_FragColor = vec4(mix(sky, paper, uPaper), 1.0);
  }
`

// Picks the smallest angle >= `current` that's congruent to `targetBase`
// (mod 360) -- i.e. always sweep the arc *forward*, never backward. Without
// this, cycling night -> day would tween the raw angle straight from 195deg
// down to 35deg, rewinding back through evening's position (the sun
// "un-setting"). This instead keeps carrying the angle up past 360 so every
// transition, including wrapping around the cycle, continues in the same
// rising/setting direction a real sun (or moon) would.
function nextAngle(current: number, targetBase: number) {
  const base = ((targetBase % 360) + 360) % 360
  const lap = Math.floor(current / 360) * 360
  let target = base + lap
  while (target < current) target += 360
  return target
}

/** three sizes a shadow map once, when it first draws into it, so a new size
 *  needs the old map thrown away. */
function dropStaleShadowMap(light: THREE.DirectionalLight, size: number) {
  const { map } = light.shadow
  if (!map || map.width === size) return
  map.dispose()
  light.shadow.map = null
}

export function Environment({
  from,
  target,
  transitionSeconds = TRANSITION_SECONDS,
}: {
  /** The phase this component should start FROM if it's mounting into an
   *  already-in-progress transition (the common case -- see
   *  useTimeOfDayCycle.ts). Equals `target` for a no-op/instant snap. */
  from: TimeOfDay
  target: TimeOfDay
  /** Seconds for the blend into `target`. ~3 for a click, ~90 for the
   *  ambient auto-cycle. Must match whatever OceanWater.ts and PhaseCube
   *  were handed for this same change, or they visibly desync. */
  transitionSeconds?: number
}) {
  // Read through a ref: this component's work is one useFrame writing uniforms
  // every frame, and re-rendering it on a state change would be the expensive
  // way to learn one boolean.
  const inSkyJourneyValue = useAtomValue(inSkyJourney)
  const inSkyJourneyRef = useRef(inSkyJourneyValue)
  // The sequence flag is GONE from this file. It used to gate the paper
  // backdrop, and gating on it is what made the trip home snap: see the
  // note on paperTarget below. Altitude carries the whole hand-over now, in
  // both directions.
  /** 0 on the island, 1 in the paper world, and every value between during the
   *  hand-over. One number drives the backdrop, the celestials and the fog, so
   *  they cannot get out of step with each other. */
  const paperBlendRef = useRef(inSkyJourneyValue ? 1 : 0)
  // Scratch colours, reused rather than allocated each frame -- same reason as
  // keyDir below.
  const paperAmbientRef = useRef<THREE.AmbientLight>(null)
  const paperKeyRef = useRef<THREE.DirectionalLight>(null)
  const fogScratch = useRef(new THREE.Color())
  const paperFogColor = useRef(new THREE.Color(PAPER_SKY.base))
  useEffect(() => { inSkyJourneyRef.current = inSkyJourneyValue }, [inSkyJourneyValue])

  // The single continuously-tweened source of truth. A ref (not state) --
  // this is read imperatively every frame in useFrame below, same pattern
  // as EarthIntro's shader-uniform updates, so a 60fps gsap tween doesn't
  // mean 60 React re-renders/sec. Starts at `from`, NOT `target` -- see the
  // currentTarget initializer below.
  const blendRef = useRef<EnvironmentBlend>({ ...PRESETS[from] })
  // Starts `null` (never a real TimeOfDay) rather than `target`, so the
  // effect below always runs at least once on mount instead of treating
  // whatever `target` happens to already be as "already arrived, nothing to
  // animate" -- see the comment on TimeOfDayTransition in
  // useTimeOfDayCycle.ts for why that assumption is wrong here.
  const currentTarget = useRef<TimeOfDay | null>(null)
  // Tracked alongside currentTarget, not folded into one check -- a click
  // landing mid an in-flight, not-yet-settled transition (see
  // useTimeOfDayCycle.ts's skipAhead) can retarget ONLY the pace (same
  // `target`, shorter `transitionSeconds`) without `target` itself ever
  // changing value. Guarding on `target` alone would silently ignore that:
  // the sky/sun/moon blend would just keep tweening at its original slow
  // pace as if the click never happened, while PhaseCube (fixed
  // separately) visibly sped up -- the two would desync.
  const currentTransitionSeconds = useRef<number | null>(null)

  useEffect(() => {
    if (target === currentTarget.current && transitionSeconds === currentTransitionSeconds.current) return
    currentTarget.current = target
    currentTransitionSeconds.current = transitionSeconds
    // The ambient auto-cycle (transitionSeconds === AUTO_TRANSITION_SECONDS)
    // needs to read as continuous, constant-speed motion -- the sun and moon
    // "always moving, like in the real world," never stalling. power2.inOut
    // (slow-fast-slow) is right for a single, standalone ~3s click-triggered
    // skip, which is over almost as soon as you notice it, but chained
    // back-to-back across an unattended cycle its slow ends mean velocity
    // drops toward zero right at *every* phase boundary, which reads as the
    // whole scene visibly pausing every minute -- the opposite of constant.
    // Linear keeps speed uniform through and across every boundary; only a
    // manual click (the short, fast case) still gets the eased feel.
    const auto = transitionSeconds !== TRANSITION_SECONDS
    gsap.to(blendRef.current, {
      ...PRESETS[target],
      // Overridden below: the raw preset angles are always in [0, 360), but
      // the live blend keeps growing past that (see nextAngle) so the arc
      // never sweeps backward -- tweening straight to the preset's raw
      // value would undo that and snap backward on every other cycle.
      sunAngle: nextAngle(blendRef.current.sunAngle, PRESETS[target].sunAngle),
      moonAngle: nextAngle(blendRef.current.moonAngle, PRESETS[target].moonAngle),
      duration: tweenDuration(transitionSeconds),
      // gsap's power2 = cubic (power1 is quad, power3 is quart, etc.), so
      // "power2.inOut" is exactly "easeInOutCubic" -- slow start, committed
      // middle, soft settle. See TRANSITION_EASE_CSS in environmentPresets.ts
      // for the CSS-side equivalent (still used for the click case).
      ease: auto ? "none" : "power2.inOut",
      // GSAP 3 defaults to overwrite:false. Without this, a fast (~3s)
      // click-triggered tween that finishes while a still-alive ambient
      // auto-progression tween has time left hands control back to that
      // slow tween on its next frame, visibly dragging the scene back
      // toward the phase the user just skipped past.
      overwrite: true,
    })
    // Killed on unmount. Without this the tween lives on gsap's global ticker
    // and keeps writing into blendRef after the component is gone -- and on the
    // ambient auto-cycle that is a tween with MINUTES left to run, not
    // milliseconds.
    return () => { gsap.killTweensOf(blendRef.current) }
  }, [target, transitionSeconds])

  useEffect(() => {
    const key = dirRef.current
    if (!key) return

    // Aim the key's shadow frustum at the island rather than the world origin
    // (the default). Done here rather than as a prop because both objects have
    // to exist first, and it only needs doing once.
    if (shadowTargetRef.current) key.target = shadowTargetRef.current

    // REQUIRED, and the reason the shadow-camera-* props above did nothing
    // before this. r3f's applyProps happily writes light.shadow.camera.left,
    // .near and so on, but it only ever calls updateProjectionMatrix() for the
    // Canvas's own default camera -- never for a nested prop path like
    // shadow-camera-far. three doesn't rescue that either: LightShadow
    // .updateMatrices reads shadowCamera.projectionMatrix as-is every frame
    // and never rebuilds it.
    //
    // So the fields were being set and then ignored, and every shadow in this
    // scene was still being rendered through DirectionalLightShadow's
    // constructor default -- a +/-5 orthographic box at the world origin. With
    // the island group sitting at y = -5.5 and spanning ~20 units, that box
    // covered a small patch of the middle of the scene and nothing else, which
    // is why so much of the island had no cast shadow at all regardless of
    // what the props said.
    key.shadow.camera.updateProjectionMatrix()
  }, [])

  const shadowMap = useQuality().preset.shadowMap
  useEffect(() => {
    if (dirRef.current) dropStaleShadowMap(dirRef.current, shadowMap)
  }, [shadowMap])

  const skyMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVertexShader,
        fragmentShader: skyFragmentShader,
        side: THREE.BackSide,
        // NO DEPTH, so the corner shading leaves the sky alone. It skips any
        // pixel nothing has been drawn at, and a dome that writes depth is
        // something drawn at every one of them: it was working out how dark
        // the corners of an empty sky are, over most of the screen. Drawn
        // first instead -- see the mesh.
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color(PRESETS[target].skyTop) },
          uHorizon: { value: new THREE.Color(PRESETS[target].skyHorizon) },
          uPaper: { value: 0 },
          uPaperBase: { value: new THREE.Color(PAPER_SKY.base) },
          uPaperStripe: { value: new THREE.Color(PAPER_SKY.stripe) },
          uStripeFreq: { value: PAPER_SKY.stripeFreq },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const fog = useMemo(() => new THREE.Fog(PRESETS[target].fogColor, PRESETS[target].fogNear, PRESETS[target].fogFar), []) // eslint-disable-line react-hooks/exhaustive-deps

  const ambientRef = useRef<THREE.AmbientLight>(null)
  const hemiRef = useRef<THREE.HemisphereLight>(null)
  const dirRef = useRef<THREE.DirectionalLight>(null)
  const rimRef = useRef<THREE.DirectionalLight>(null)
  const fillRef = useRef<THREE.DirectionalLight>(null)
  const kickRef = useRef<THREE.DirectionalLight>(null)
  const shadowTargetRef = useRef<THREE.Object3D>(null)
  const campfireLightRef = useRef<THREE.PointLight>(null)
  // Seeded from the phase we're mounting into, using the LOW threshold: the
  // delayed ignition is about transitions, so landing directly on a phase
  // where the fire belongs lit (dawn's embers, evening, night) should just
  // start lit rather than wait for a rise that already happened.
  const campfireLitRef = useRef(PRESETS[from].campfireIntensity > CAMPFIRE_LIT_THRESHOLD)
  const campfireGlowRef = useRef(campfireLitRef.current ? PRESETS[from].campfireIntensity : 0)
  // Scratch vector, reused every frame rather than allocated -- same pattern
  // as OceanWater.ts.
  const keyDir = useRef(new THREE.Vector3())
  const sunGroupRef = useRef<THREE.Group>(null)
  const moonGroupRef = useRef<THREE.Group>(null)
  const sunMaterialRef = useRef<THREE.MeshBasicMaterial>(null)
  const moonMaterialRef = useRef<THREE.MeshBasicMaterial>(null)
  const starsGroupRef = useRef<THREE.Group>(null)
  const auroraMaterialRef = useRef<THREE.ShaderMaterial>(null)
  const litCampfireRef = useRef<THREE.Group>(null)
  const deadCampfireRef = useRef<THREE.Group>(null)

  useFrame((state, delta) => {
    const b = blendRef.current

    // How much of the paper world is showing. Damped toward the journey's
    // state so the two worlds pass through each other rather than cutting --
    // ONE number, read by the backdrop, the light rig, the celestials and the
    // fog, so none of them can get out of step with the others.
    //
    // Computed here, at the top of the frame, because the light rig below
    // reads it. It used to sit further down, next to the celestials.
    // Driven by ALTITUDE ALONE, so the backdrop arrives with the climb rather
    // than switching on when the camera stops -- and, just as importantly,
    // LEAVES with the descent. See PAPER_FADE_START_Y.
    //
    // The sequence flag used to gate this, and that is what made coming home
    // awkward: handleGoHome drops the flag on the frame the button is
    // pressed, so the paper sky dissolved back to the island's while the
    // camera was still a hundred and fifty units up, and you then flew down
    // through a world that had already gone. The lens next door had the
    // identical bug and the identical fix -- its comment is worth reading,
    // and its argument applies unchanged here: height is the honest input,
    // and the island's own camera never goes above 16 units against this
    // ramp's 22-unit floor, so off-sequence this is zero on its own.
    const paperTarget = skyAltitudeShare(state.camera.position.y)
    paperBlendRef.current = THREE.MathUtils.damp(
      paperBlendRef.current,
      paperTarget,
      // Leaving is quicker than arriving: coming home you have already decided
      // to go, and a slow dissolve there reads as lag rather than as grace.
      paperTarget > paperBlendRef.current ? 1 / PAPER_FADE_IN : 1 / PAPER_FADE_OUT,
      // Clamped: an unclamped damp takes a visible bite out of the fade on a
      // long frame, and the hand-over is where the long frames are.
      Math.min(delta, PAPER_FADE_MAX_DELTA),
    )
    const paperShare = paperBlendRef.current
    skyMaterial.uniforms.uPaper.value = paperShare

    // The island's cinematic rig, dimmed as the paper world arrives.
    //
    // It is a FOUR-ROLE rig aimed at the island: key, fill, rim, kick, with a
    // shadow target at y -4. Directional lights are position-independent, so
    // every one of those angles and intensities hits a prop 160 units up
    // exactly as it hits the island -- and at evening the key is #ff9d5c at
    // 2.6 and the rim #ff7a6b at 1.9, which is a strong orange raking light
    // across what is meant to read aswhite paper. It is dimmed rather than cut so
    // the avatar keeps some of its own modelling on the way up.
    // THE SURVEY DIMMER, folded into the rig's existing multiplier.
    //
    // While the beacon is scanning, the world is taken down to OPTICS_DIM so
    // the wave and the detection boxes are the picture. Dimming the LIGHTS is
    // what makes that work, and the two obvious alternatives were measured and
    // both break it:
    //
    //   - A black quad in the scene dims the BLOOM INPUT. The composer
    //     rasterises every mesh into the buffer the passes read, so an 85%
    //     scrim drops the scan edge from linear luminance 1.32 to 0.20 --
    //     under Bloom's 0.9 threshold, and the glow disappears entirely. The
    //     wave cannot be drawn over a scrim either: it lives in the terrain's
    //     own fragment shader, in the opaque pass.
    //   - toneMappingExposure (written below) is applied AFTER Bloom, inside
    //     the <ToneMapping> effect, so it dims the finished image -- halo,
    //     boxes and all -- without changing what Bloom selects.
    //
    // The light rig has neither problem. The scan edge is added to
    // outgoingLight after totalDiffuse + totalSpecular + totalEmissiveRadiance
    // and contains no light term, so it survives bit-identical and GAINS
    // headroom as the terrain falls away beneath it.
    //
    // The stage at Contact folds in here too: see helpers/stage.ts.
    const opticsDim = litShare()
    const islandLight = (1 - paperShare * ISLAND_RIG_DIM) * opticsDim

    if (paperAmbientRef.current) paperAmbientRef.current.intensity = PAPER_LIGHT.ambientIntensity * paperShare
    if (paperKeyRef.current) paperKeyRef.current.intensity = PAPER_LIGHT.keyIntensity * paperShare

    // The sky is unlit -- its fragment shader writes gl_FragColor from these
    // two colours and nothing else -- so the rig above does not reach it, and
    // a bright sky behind a dark island would read as the effect only half
    // happening. Scaled rather than given a brightness uniform, because there
    // is no third place these are read from.
    skyMaterial.uniforms.uTop.value.set(b.skyTop).multiplyScalar(skyShare())
    skyMaterial.uniforms.uHorizon.value.set(b.skyHorizon).multiplyScalar(skyShare())

    // THESE THREE ARE DEAD and have been since the paper world arrived. The
    // block near the end of this callback (search for paperFogColor) writes
    // colour, near and far again, unconditionally, so whatever is set here is
    // overwritten before the frame renders. Left in place rather than deleted
    // because the ordering is the point: the survey dimmer was first applied
    // HERE, measured as having literally no effect, and the reason was this.
    fog.color.set(b.fogColor)
    fog.near = b.fogNear
    fog.far = b.fogFar

    if (ambientRef.current) {
      ambientRef.current.color.set(b.ambientColor)
      ambientRef.current.intensity = b.ambientIntensity * islandLight
    }
    if (hemiRef.current) {
      hemiRef.current.color.set(b.hemiSky)
      hemiRef.current.groundColor.set(b.hemiGround)
      hemiRef.current.intensity = b.hemiIntensity * islandLight
    }
    // KEY -- the sun/moon, and the only shadow caster in the scene.
    if (dirRef.current) {
      dirRef.current.color.set(b.dirColor)
      dirRef.current.intensity = b.dirIntensity * islandLight
      keyDir.current.set(b.dirX, b.dirY, b.dirZ).normalize().multiplyScalar(KEY_DISTANCE)
      dirRef.current.position.copy(keyDir.current)
    }
    // FILL -- camera side, opposite the key. No shadow: a fill that casts one
    // isn't a fill any more, it's a second key.
    if (fillRef.current) {
      fillRef.current.color.set(b.fillColor)
      fillRef.current.intensity = b.fillIntensity * islandLight
      fillRef.current.position.set(b.fillX, b.fillY, b.fillZ)
    }
    // RIM -- behind, and now on the opposite side of frame from the key.
    if (rimRef.current) {
      rimRef.current.color.set(b.rimColor)
      rimRef.current.intensity = b.rimIntensity * islandLight
      rimRef.current.position.set(b.rimX, b.rimY, b.rimZ)
    }
    // KICK -- low front quarter on the key's side; sand/water bounce.
    if (kickRef.current) {
      kickRef.current.color.set(b.kickColor)
      kickRef.current.intensity = b.kickIntensity * islandLight
      kickRef.current.position.set(b.kickX, b.kickY, b.kickZ)
    }
    // Apparent exposure. This still reaches the image even though
    // <EffectComposer> pins renderer.toneMapping to NoToneMapping, because the
    // two are independent: the <ToneMapping> effect in page.tsx compiles
    // three's own tonemapping_pars_fragment chunk, which declares
    // `uniform float toneMappingExposure`, and WebGLRenderer.setProgram pushes
    // this value into it. Environment's useFrame runs at the default priority
    // 0 and the composer subscribes at 1, so this lands before the render.
    state.gl.toneMappingExposure = b.exposure
    // Two thresholds, picked by which state we're currently in -- see
    // CAMPFIRE_IGNITE_THRESHOLD. Evaluated before the light below so the glow
    // can follow it.
    campfireLitRef.current = campfireLitRef.current
      ? b.campfireIntensity > CAMPFIRE_LIT_THRESHOLD
      : b.campfireIntensity > CAMPFIRE_IGNITE_THRESHOLD

    if (campfireLightRef.current) {
      campfireLightRef.current.color.set(b.campfireColor)
      // Driven off the lit state, not the raw blend: otherwise the fire pit
      // would cast a growing orange glow through the whole back half of the
      // afternoon with no flame in it to explain the light.
      campfireGlowRef.current = THREE.MathUtils.damp(
        campfireGlowRef.current,
        campfireLitRef.current ? b.campfireIntensity : 0,
        CAMPFIRE_GLOW_DAMP,
        delta,
      )
      campfireLightRef.current.intensity = campfireGlowRef.current * (1 - stageRun.dim)
    }
    if (sunGroupRef.current) {
      const rad = (b.sunAngle * Math.PI) / 180
      sunGroupRef.current.position.set(ARC_CENTER_X + ARC_RADIUS * Math.cos(rad), ARC_CENTER_Y + ARC_RADIUS * Math.sin(rad), b.sunZ)
      // Sun/moon geometry is a flat disc, not a sphere -- with a rotation
      // fixed in world space, moving the disc along the arc constantly
      // changes the angle between its fixed face-normal and the camera,
      // so the flat shape (and especially the sun's spiky rays) reads as
      // skewing/rotating as it travels, only looking right at the one
      // point the fixed rotation happened to be tuned for. Re-aiming it at
      // the (fixed) home camera position every frame instead keeps it
      // face-on from that vantage point for the whole arc.
      sunGroupRef.current.lookAt(ISLAND_CAMERA_POSITION)
      // Hand the sun's live position to SunFlare.tsx, which is mounted in
      // page.tsx's <EffectComposer> -- outside the <Suspense> this component
      // lives in, so a module-level singleton is the cheapest bridge. See
      // helpers/sunTracker.ts.
      //
      // How much glare it throws is written further down, with the rest of the
      // sky furniture, because it has to fade out with the body casting it.
      sunState.position.copy(sunGroupRef.current.position)
    }
    if (moonGroupRef.current) {
      const rad = (b.moonAngle * Math.PI) / 180
      moonGroupRef.current.position.set(ARC_CENTER_X + ARC_RADIUS * Math.cos(rad), ARC_CENTER_Y + ARC_RADIUS * Math.sin(rad), b.moonZ)
      moonGroupRef.current.lookAt(ISLAND_CAMERA_POSITION)
    }
    // The sky FURNITURE leaves early; the backdrop keeps blending after it has
    // gone. Two curves, not one, because they are solving different problems.
    //
    // The backdrop wants a long dissolve -- that is the whole point of the
    // crossfade. The sun and moon do not: from the journey camera they sit
    // about 23 degrees BELOW the viewer (they ride a world-fixed arc the
    // journey rises past), so a slow fade means several seconds of a sunset
    // glowing underneath your feet. Gone by the time the dissolve is half done
    // reads as the island's sky being drawn away first.
    const furnitureShare = Math.max(0, 1 - paperShare / 0.45)

    // SKY FURNITURE GOES OUT ENTIRELY DURING A SURVEY, not down to OPTICS_DIM
    // with the lit world. The discs are unlit meshBasicMaterials carrying HDR
    // colour (Sun.tsx multiplies #ff8c1a by 2.6) and the aurora is an additive
    // pass, so a fortieth of either is still several times whatever the island
    // reads at when its lights are cut to 0.025 -- and AgX lifts the remainder
    // back into a solid shape rather than letting it fall away.
    //
    // Measured, not assumed: on the survey frame the sun sat blazing at frame
    // centre, directly under the detection boxes, with the island behind it
    // black. The same `(1 - dim)` the lens flare already takes, and for the
    // reason written out at that line.
    //
    // THE STARS ARE DELIBERATELY NOT IN THIS. They are points rather than
    // areas, so they wash nothing out, and a dark sky with stars still in it
    // is what gives the survey somewhere to happen.
    const surveyShare = furnitureShare * glowShare()

    // Hidden outright when faded out, not merely transparent. Both materials
    // are `transparent` with depthWrite left on, so an opacity-0 disc was
    // still submitted and still wrote depth -- an invisible solid object
    // parked in the sky. Three of the four phases have the moon at 0.
    // Both discs are meshBasicMaterial, so they are unlit too and would hang
    // in a dark sky at full brightness. The moon is the one that shows: three
    // of the four phases have the sun at zero anyway.
    if (sunMaterialRef.current) sunMaterialRef.current.opacity = b.sunOpacity * surveyShare
    if (moonMaterialRef.current) moonMaterialRef.current.opacity = b.moonOpacity * surveyShare
    // Everything celestial is world-fixed at ground level, so the sky journey
    // rises PAST it rather than toward it.
    //
    // The sun and moon ride an arc centred at (6, -8) of radius 80; from the
    // journey camera the day sun sits about 23 degrees BELOW the horizon and
    // 28 across -- inside a 25/40-degree half-frustum, i.e. in the lower right
    // of frame, underneath the viewer. Night puts the moon in the same spot,
    // and evening is worst because it is the one phase with a lens flare, so
    // SunFlare throws one from a sun beneath your feet.
    //
    // Stars is a shell of radius 100-150 centred on the origin and the camera
    // climbs to roughly that radius, so half the field ends up behind it with
    // the nearest stars a few units away. Sparkles is a 50-unit cube at the
    // origin, which becomes a glitter slab far below.
    //
    // Hiding them is deterministic; flying higher only pushes the sun further
    // down until it happens to clear the frustum edge.
    // (blend computed above, before the opacities that read it)
    // Crossfaded, not switched. As a boolean this was the abrupt hand-over:
    // the island's whole sky -- moon, stars, aurora -- vanished on one frame
    // while the camera was still climbing, and what it vanished INTO was an
    // empty gradient, because the paper world did not exist yet. Now the two
    // worlds pass through each other over PAPER_FADE seconds.
    // The glare leaves with the sun that casts it.
    //
    // This was the "weird evening glare on the avatar". SunFlare is inside the
    // composer with no journey gate at all, and the celestial fade above only
    // hid the DISC. Evening is the one phase with flareOpacity 1, and from the
    // journey camera the sun sits ~119 units below -- so an invisible sun went
    // on throwing a full-strength flare, and the library mirrors its ghosts
    // through frame centre (-lensPosition * 0.25 and * 1.25), which lands them
    // squarely on the avatar. FLARE_GAIN is (22, 12, 6), added before Bloom and
    // before AgX, so it is not subtle.
    // THE GLARE GOES OUT ENTIRELY DURING A SURVEY, not just down with
    // everything else -- `surveyShare`, not `opticsDim`. A lens flare is a
    // full-screen additive pass, so even a fortieth of it is a wash across the
    // picture the scan is trying to be read against. At evening -- the one
    // phase with a real flare -- it was bleaching the detection boxes.
    sunState.flare = b.flareOpacity * surveyShare

    if (sunGroupRef.current) sunGroupRef.current.visible = b.sunOpacity * surveyShare > 0.01
    if (moonGroupRef.current) moonGroupRef.current.visible = b.moonOpacity * surveyShare > 0.01
    if (starsGroupRef.current) starsGroupRef.current.visible = b.starsOpacity * furnitureShare > 0.5
    if (auroraMaterialRef.current) {
      auroraMaterialRef.current.uniforms.uTime.value = state.clock.elapsedTime
      const auroraVisibility = 1 - THREE.MathUtils.smoothstep(b.sunOpacity, AURORA_SUN_OPACITY_FLOOR, AURORA_SUN_OPACITY_CEIL)
      // The aurora's band height comes from direction-from-the-origin, so
      // rising 160 units sinks the curtain toward the horizon. Faded out with
      // the rest of the sky furniture.
      const auroraOpacity = b.auroraOpacity * auroraVisibility * surveyShare
      auroraMaterialRef.current.uniforms.uOpacity.value = auroraOpacity
      // Three phases out of four it is at nothing, and it covers the whole sky.
      auroraMaterialRef.current.visible = auroraOpacity > 0.001
    }

    // The island's fog is depth cue for a world with depth. The paper world is
    // a flat sheet a few units behind flat cutouts, and fog over that reads as
    // a smear -- so it is pushed out of range as the paper arrives rather than
    // switched off, which would pop.
    //
    // THE AUTHORITATIVE FOG WRITE. An earlier copy near the top of this
    // callback sets the same three fields and is overwritten here.
    //
    // The survey dimmer belongs on this one. Fog mixes every surface toward
    // its colour by distance, so an undimmed haze puts a floor under the
    // picture that dimming the lights cannot get below -- and at the survey
    // camera's pose that floor is most of the image, because it stands 40 to
    // 60 units out against a fogFar of 70 at night. Without this the whole
    // frame washed to a uniform sepia instead of going dark.
    //
    // `1 - dim` AND NOT `opticsDim`, which was the first attempt at this. A
    // fortieth of a warm evening haze is 0.025 of a colour near (1, 0.6, 0.35),
    // and AgX hands that back as a brown most of the frame deep -- measurably
    // better than the undimmed sepia and still not dark. Fog is a haze ADDED
    // over distance, so it belongs with the other additive terms that go out
    // entirely rather than with the lit world that stops at OPTICS_DIM. 
    fogScratch.current.set(b.fogColor)
    fog.color.lerpColors(fogScratch.current, paperFogColor.current, paperShare).multiplyScalar(glowShare())
    fog.near = THREE.MathUtils.lerp(b.fogNear, 600, paperShare)
    fog.far = THREE.MathUtils.lerp(b.fogFar, 1400, paperShare)

    // Out, on the stage: a flame lights itself.
    const lit = campfireLitRef.current && stageRun.dim < 0.5
    if (litCampfireRef.current) litCampfireRef.current.visible = lit
    if (deadCampfireRef.current) deadCampfireRef.current.visible = !lit
  })

  return (
    <>
      <primitive object={fog} attach="fog" />
      {/* Named so the minimap can leave it out of the overhead photograph --
          a map has no sky. The height rule that catches the sun and moon
          cannot catch this one: it is centred on the origin, so its lowest
          point is 800 units DOWN, nowhere near the sky ceiling. See
          MINIMAP_EXCLUDED. */}
      <mesh name="sky-dome" scale={800} renderOrder={-1000}>
        <sphereGeometry />
        <primitive object={skyMaterial} attach="material" />
      </mesh>

      {/* A four-role cinematic rig: key, fill, rim, kick. Every position,
          colour and intensity below comes from the tweened blend in useFrame
          -- the initial values here are only what the light holds for the
          first frame before that runs. */}
      <ambientLight ref={ambientRef} />
      <hemisphereLight ref={hemiRef} />

      {/* The paper world's own rig, crossfading in as the island's dims out.
          Neutral and nearly frontal on purpose: these props are flat cutouts
          and the look is even, printed colour, not modelling. Two lights, both
          cheap, neither casting. */}
      <ambientLight ref={paperAmbientRef} color={PAPER_LIGHT.ambient} intensity={0} />
      <directionalLight
        ref={paperKeyRef}
        color={PAPER_LIGHT.key}
        intensity={0}
        position={PAPER_LIGHT.keyPosition}
      />

      {/* KEY */}
      <directionalLight
        ref={dirRef}
        castShadow
        shadow-mapSize={[shadowMap, shadowMap]}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        // Only pinnable this tight because KEY_DISTANCE fixes how far away
        // the light sits. A 64-unit depth range instead of the default
        // 0.5..500 buys roughly 8x the depth precision per unit of bias.
        shadow-camera-near={KEY_DISTANCE - SHADOW_EXTENT - 6}
        shadow-camera-far={KEY_DISTANCE + SHADOW_EXTENT + 6}
        // Sign matters and is easy to get backwards: r185's PCF path does
        // `shadowCoord.z += shadowBias` against a LEQUAL sampler2DShadow, so
        // NEGATIVE is what pushes the comparison out of self-shadowing.
        shadow-bias={-0.0006}
        // World units, and the main defence against acne here. At dawn's ~30
        // degree key elevation a ground texel stretches to 0.0254 / sin(30) =
        // 0.051 units, which is exactly the acne threshold; 0.05 covers a
        // grazing sun without visibly detaching contact shadows (detachment
        // works out to ~0.087 units, comfortably inside the ~0.20 unit
        // penumbra from shadow-radius below).
        shadow-normalBias={0.05}
        // Softness. NOTE this scales a TEXEL-sized disk, so it is not
        // comparable to its old value: 6 x 0.117 u/texel was a 0.70 unit
        // blur, while 5 x 0.0254 is 0.13 units. Kept deliberately tight --
        // the whole complaint was that hard shadows were missing, and
        // spreading the same amount of darkening over a wider penumbra is
        // exactly what makes a shadow read as a smudge instead of a shape.
        // Don't push past ~12 either way: r185 filters with a 5-sample Vogel
        // disk rotated per pixel by interleaved gradient noise, and with no
        // TAA to resolve it a wide radius reads as dither, not softness.
        //
        // Halved with the map, since a texel of the smaller one is twice as wide.
        shadow-radius={5 * (shadowMap / 2048)}
      />
      {/* three only recomputes target.matrixWorld for a target that's in the
          scene graph, so this has to be rendered, not just constructed. */}
      <object3D ref={shadowTargetRef} position={SHADOW_TARGET_POSITION} />

      {/* FILL */}
      <directionalLight ref={fillRef} />
      {/* RIM / back light -- position is preset-driven (see rimX/rimY/rimZ in
          environmentPresets.ts), because a single fixed position sat on the
          same side of frame as the key during evening and gave no separation
          at all. */}
      <directionalLight ref={rimRef} />
      {/* KICK */}
      <directionalLight ref={kickRef} />

      {/* Named so the clearance check can find the discs and sweep their
          orbit against the terrain -- see island-terrain and portal-room-* for
          the same convention. */}
      <group name="sun-disc" ref={sunGroupRef} scale={9.6}>
        <group rotation={SUN_FACE_CORRECTION}>
          <Sun materialRef={sunMaterialRef} />
        </group>
      </group>
      <group name="moon-disc" ref={moonGroupRef} scale={0.36}>
        <group rotation={MOON_FACE_CORRECTION}>
          <Moon materialRef={moonMaterialRef} />
        </group>
      </group>
      <group ref={starsGroupRef}>
        <Stars radius={100} depth={50} count={5000} factor={6} saturation={1} fade speed={2} />
        <Sparkles count={2000} scale={50} size={6} speed={1} opacity={0.1} color="white" />
       
      </group>
      <Aurora materialRef={auroraMaterialRef} />

      {/* TWO TORCHES ON EACH FLOATING ISLAND.
          
          Mounted here rather than in Scene because this file owns the
          tweened day/night blend and the campfire's lit/unlit decision, and
          the torches want exactly that behaviour -- out during the day, lit
          from evening through to dawn, with the same Schmitt trigger so
          they do not flicker across the threshold.
          
          Their positions are world-space and live in config/torches.ts: the
          islands are hand-placed nodes in a gltfjsx dump and two of them
          carry a mesh-level offset, so hanging a torch off an island group
          puts it in open air. See that file. */}
      <TorchRing litRef={campfireLitRef} glowRef={campfireGlowRef} />

      <pointLight ref={campfireLightRef} position={CAMPFIRE_LIGHT_POSITION} distance={7} decay={2} />
      <group ref={litCampfireRef}>
        <Campfire scale={1.5} position={CAMPFIRE_POSITION} />
      </group>
      <group ref={deadCampfireRef}>
        <DeadCampfire scale={1.5} position={CAMPFIRE_POSITION} />
      </group>
    </>
  )
}
