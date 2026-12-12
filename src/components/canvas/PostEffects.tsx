"use client"

import { memo, useCallback, useEffect, useRef, useState } from "react"
import type { WebGLRenderer, WebGLRenderTarget } from "three"
import { EffectComposer, N8AO, SMAA, ToneMapping, wrapEffect } from "@react-three/postprocessing"
import { BlendFunction, BloomEffect, EffectAttribute, FXAAEffect, SMAAPreset, ToneMappingMode, type EffectComposer as EffectComposerImpl } from "postprocessing"

import { SunFlare } from "@/components/canvas/SunFlare"
import { VisionLens } from "@/components/canvas/VisionLens"
import { QUALITY, type QualityLevel } from "@/config/quality"

/** N8AO's intensity while the paper world is up.
 *
 *  NOT zero, and the difference is the black spots. n8ao's composite shader
 *  ends with `float finalAo = pow(texel.r, intensity)` (n8ao/dist/N8AO.js:671),
 *  and pow(0.0, 0.0) is explicitly UNDEFINED in the GLSL ES spec. Drivers
 *  typically evaluate pow as exp2(y * log2(x)), so x=0 gives log2(0) = -inf,
 *  0 * -inf = NaN, and every fully-occluded pixel comes out NaN. <Bloom
 *  mipmapBlur levels={7}> then averages that NaN across seven mip levels and
 *  AgX clamps the result to black -- which is how a handful of bad pixels
 *  becomes the big soft black blobs that flicker in and out. Undefined
 *  behaviour is per-driver, which is why it looked intermittent.
 *
 *  Small enough to be invisible (pow(x, 1e-3) is within 0.7% of 1 for any x
 *  above 0.001), large enough to be defined. */
const AO_OFF = 0.001

/** Where the bloom lands once the arrival has ramped it up from 0. */
export const BLOOM_INTENSITY = 0.85

/** FXAA, in a pass of its own.
 *
 *  It smooths by reading the pixels either side, and the library does not say
 *  so -- so the composer folds it in with the glow and the tone curve, where
 *  the pixels either side are the ones from before either had happened. What
 *  comes out is the raw picture along every edge and the finished one between
 *  them. This attribute is how an effect says it reads its neighbours. */
class OwnPassFxaa extends FXAAEffect {
  constructor(options?: ConstructorParameters<typeof FXAAEffect>[0]) {
    super(options)
    this.setAttributes(EffectAttribute.CONVOLUTION)
  }
}
const FXAA = wrapEffect(OwnPassFxaa)

/** The glow, worked out at one pixel to the point whatever the screen has.
 *
 *  Its reach is seven halvings of whatever it starts from, so a screen with
 *  twice the pixels gets half the glow -- and every quality level would have
 *  its own. It was set by eye on a page whose resolution had walked itself
 *  down to 1, so 1 is the size it was chosen at. Cheaper, too. */
class EvenBloom extends BloomEffect {
  private full = { width: 0, height: 0, ratio: 0 }

  override setSize(width: number, height: number) {
    super.setSize(width, height)
    // Zero, so the next frame works it out: this is not told the ratio.
    this.full = { width, height, ratio: 0 }
  }

  override update(renderer: WebGLRenderer, inputBuffer: WebGLRenderTarget, delta?: number) {
    const ratio = renderer.getPixelRatio()
    if (ratio !== this.full.ratio) {
      const { width, height } = this.full
      super.setSize(Math.max(1, Math.round(width / ratio)), Math.max(1, Math.round(height / ratio)))
      // Resizing reports back through setSize above, so put these back after.
      this.full = { width, height, ratio }
    }
    super.update(renderer, inputBuffer, delta)
  }
}
const Bloom = wrapEffect(EvenBloom, { blendFunction: BlendFunction.ADD })

/** The live Bloom, for the arrival to ramp. Driving it through React state
 *  would re-render the whole canvas tree every frame across the one second
 *  where smoothness matters most. */
export const bloomRun = {
  effect: null as BloomEffect | null,
  /** The ramp has begun, so a composer rebuilt after this starts lit instead
   *  of waiting for an arrival that has been and gone. */
  arrived: false,
}

const holdBloom = (effect: BloomEffect | null) => {
  bloomRun.effect = effect
  if (bloomRun.effect && bloomRun.arrived) bloomRun.effect.intensity = BLOOM_INTENSITY
}

interface AoPass {
  enabled: boolean
  autoDetectTransparency: boolean
  configuration: { transparencyAware: boolean; denoiseIterations: number }
}

/** N8AO draws every see-through object in the scene twice more, at full size,
 *  so that it can keep its shading off them. Nothing see-through here stands
 *  where there is shading to keep off.
 *
 *  One round of smoothing rather than two: what is left of the grain is half
 *  the size of a pixel on the screens that run this at all. */
const plainAo = (pass: AoPass | null) => {
  if (!pass) return
  pass.autoDetectTransparency = false
  pass.configuration.transparencyAware = false
  pass.configuration.denoiseIterations = 1
}

interface PostEffectsProps {
  enabled: boolean
  level: QualityLevel
  isCoarsePointer: boolean
  inSky: boolean
}

/** Everything that happens to the image after the scene is drawn.
 *
 *  ITS OWN COMPONENT, AND MEMOISED, because <EffectComposer> tears down and
 *  rebuilds its whole pass chain -- shaders included -- whenever its children
 *  are new objects. Inline in IslandExperience that was every render of the
 *  page, and the arrival renders it half a dozen times in two seconds.
 *
 *  KEYED ON WHICH PASSES EXIST. Adding or removing one from a live chain has
 *  already cost this scene once: the frame that came back was the sky with the
 *  world missing. A fresh composer has no chain to get wrong. The corner
 *  shading, once it has been made, stays and is switched off instead -- so the
 *  one step Auto takes while somebody is looking does not rebuild anything. */
export const PostEffects = memo(function PostEffects(props: PostEffectsProps) {
  const { cornerShading, edgeSmoothing } = QUALITY[props.level]
  const [shades, setShades] = useState(cornerShading)
  if (cornerShading && !shades) setShades(true)
  return <Chain key={`${shades}-${edgeSmoothing}`} shades={shades} {...props} />
})

function Chain({ enabled, level, isCoarsePointer, inSky, shades }: PostEffectsProps & { shades: boolean }) {
  const { cornerShading, edgeSmoothing } = QUALITY[level]
  // SMAA is the better of the two and takes three passes over the screen to
  // FXAA's one. Where there are two pixels or so to every one you can make out,
  // nobody can see which it was.
  //
  // The screen's own, not the one being drawn at: a level that draws fewer
  // pixels on a dense screen must not be handed the dearer of the two for it.
  const [dense] = useState(() => window.devicePixelRatio >= 1.5)

  // The wrapper never disposes the composer it makes, so a change of level
  // would leave the old one's full-screen buffers on the card.
  //
  // AFTERWARDS, AND ONLY IF IT IS STILL GONE. React's development mode takes
  // every new component away and puts it straight back, to see if it minds.
  // This threw the composer away on the first of those and went on drawing
  // with it after the second, and the page was black until it was reloaded.
  const live = useRef<EffectComposerImpl | null>(null)
  const onComposer = useCallback((composer: EffectComposerImpl | null) => {
    const old = live.current
    live.current = composer
    if (composer || !old) return
    setTimeout(() => {
      if (live.current !== old) old.dispose()
    }, 0)
  }, [])

  const ao = useRef<AoPass | null>(null)
  const onAo = useCallback((pass: AoPass | null) => {
    ao.current = pass
    plainAo(pass)
  }, [])
  useEffect(() => {
    if (ao.current) ao.current.enabled = cornerShading
  }, [cornerShading])

  return (
    // DISABLED, NOT UNMOUNTED, while VR is armed.
    //
    // `enabled={false}` makes postprocessing subscribe its frame callback at
    // priority 0 instead of 1 (`useFrame(fn, enabled ? renderPriority : 0)` in
    // its source) -- which is exactly what is needed, because fiber COUNTS
    // prioritised subscribers and will not auto-render while any exist.
    // Unmounting would also reach zero, but it rebuilds the whole pass chain on
    // the way back. It also restores gl.toneMapping on unmount, which is a
    // grade change in the middle of a transition.
    //
    // The composer stays mounted, so its NoToneMapping pin stays in force --
    // XrTransition step 4 is what puts AgX back on the renderer for the
    // session.
    //
    // multisampling IS 0 ON PURPOSE. It was 8, and it took a third of the
    // frame: every pixel of a half-float buffer stored four times over and
    // resolved at the end. The last pass below finds the edges in the finished
    // image and smooths those, which at this resolution looks the same.
    <EffectComposer ref={onComposer} enabled={enabled} multisampling={0}>
      {/* Turned DOWN in the paper world, not unmounted. Ambient occlusion is
          exactly what a cutout must not have -- it puts contact shading into
          the gaps between flat shapes and turns a sheet of paper back into an
          object. Down, though -- NOT to zero. See AO_OFF. */}
      {shades ? (
        <N8AO ref={onAo as never} halfRes depthAwareUpsampling={false} aoRadius={1.2} intensity={inSky ? AO_OFF : 1.2} distanceFalloff={1} quality={isCoarsePointer ? "performance" : "low"} />
      ) : <></>}
      {/* The Lens. Before the glow, so that what it draws has some. */}
      <VisionLens few={isCoarsePointer || level === "low"} />
      {/* Before Bloom, so the flare's hot core blooms like any other highlight
          rather than sitting flat on top of the image. */}
      <SunFlare />
      {/* A CALLBACK ref, not an object ref. <Bloom> is a plain function
          component whose wrapper memoises on `JSON.stringify(props)`, and in
          React 19 `ref` arrives as an ordinary prop -- so an object ref gets
          stringified the moment it holds the effect, whose parent/children
          cycle throws and takes the whole canvas down. JSON.stringify drops
          function values, so a callback is safe.

          Mounted at 0 and ramped by the arrival, so the world visibly "lights
          up" as you enter. It used to be mounted BY the arrival, which rebuilt
          every pass on the frame of the click.

          luminanceThreshold was 1 -- "strictly brighter than white" -- so with
          the composer running a HalfFloat buffer essentially nothing ever
          cleared it. 0.9 catches the sun/moon disc, the water's specular
          dapples, the campfire core and the hottest key-facing sand, and
          nothing else. The 0.3 smoothing is a soft knee so pixels crossing the
          threshold as the sun travels its arc fade in instead of popping (the
          default 0.03 is knife-edged). mipmapBlur was explicitly false, which
          forces postprocessing's deprecated half-resolution Kawase path -- true
          is both wider and cheaper. */}
      <Bloom ref={holdBloom as never} mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.3} intensity={0} radius={0.7} levels={7} />
      {/* <EffectComposer> pins renderer.toneMapping to NoToneMapping while it's
          mounted, and nothing was putting a curve back -- so every linear value
          above 1 clipped flat to white (the lake glare, day's brightest sand
          losing all texture). AgX rolls highlights off filmically instead. */}
      <ToneMapping mode={ToneMappingMode.AGX} />
      {/* Last, so it looks for edges in the picture you see rather than in
          linear light, where the sun is a hundred times the sand. */}
      {edgeSmoothing ? (dense ? <FXAA /> : <SMAA preset={SMAAPreset.HIGH} />) : <></>}
    </EffectComposer>
  )
}
