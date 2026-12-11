import * as THREE from "three"

/** Stop working out the light from lights that are not lighting anything.
 *
 *  three runs the whole lighting sum for every light, on every pixel, whether
 *  or not any of it arrives. This scene keeps ten lights mounted for good --
 *  taking one away recompiles every material, so the torches, the stage spots,
 *  the thunder and the paper world's key are all turned down to nothing rather
 *  than removed -- and at any moment most pixels are reached by three of them.
 *
 *  three already works out which: `visible` is false when a light's colour at
 *  this point comes to black, out of range or turned down. It only uses it to
 *  skip shadows. This uses it to skip the sum. The answer it skips is zero, so
 *  nothing looks any different.
 *
 *  At module scope, and imported for its effect, because it has to land before
 *  the first material compiles. */
const { ShaderChunk } = THREE

const SUM = "RE_Direct( directLight,"
if (!ShaderChunk.lights_fragment_begin.includes(`if ( directLight.visible ) ${SUM}`)) {
  ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replaceAll(SUM, `if ( directLight.visible ) ${SUM}`)
  // Sunlight has no range, so three calls it visible and leaves it there.
  ShaderChunk.lights_pars_begin = ShaderChunk.lights_pars_begin.replace(
    "light.visible = true;",
    "light.visible = ( light.color != vec3( 0.0 ) );",
  )
}
