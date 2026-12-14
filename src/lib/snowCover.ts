/** Where Christmas snow lies: one coverage function, written twice.
 *
 *  The GLSL paints the island's dusting (lib/optics/scanMaterial.ts); the
 *  TypeScript shapes the blanket of real snow on the beach
 *  (components/canvas/SnowDrifts.tsx). They sit side by side here so the
 *  blanket rises exactly where the dusting is white. Change one, change both.
 *
 *  The hash is Dave Hoskins' hash12 rather than the usual
 *  fract(sin(dot) * 43758): that one depends on sin() of arguments in the
 *  thousands, where float32 on the GPU and float64 in JS disagree completely.
 *  This one only multiplies and adds numbers in the tens, so the two agree to
 *  about a thousandth -- far inside the threshold band below.
 *
 *  It has to read at a glance, and pale sand under a warm sky is nearly
 *  snow-coloured already, so:
 *  - The sloped beach the home camera looks across counts as "up", while
 *    steep rock faces stay bare; that contrast is half of it.
 *  - The noise is thresholded low, so most ground is white with a few bare
 *    patches, and the band is narrow, so a patch has an edge, not a haze. */

/** Facing up: below the low edge bare, above the high edge fully covered. */
const UP_LOW = 0.3
const UP_HIGH = 0.5
/** Patch noise threshold band. Lower means more snow. */
const PATCH_LOW = 0.3
const PATCH_HIGH = 0.36

export const SNOW_GLSL = /* glsl */ `
float snowHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
float snowNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( snowHash( i ), snowHash( i + vec2( 1.0, 0.0 ) ), u.x ),
		mix( snowHash( i + vec2( 0.0, 1.0 ) ), snowHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float snowCover( vec3 world ) {
	vec3 facet = normalize( cross( dFdx( world ), dFdy( world ) ) );
	float up = smoothstep( ${UP_LOW.toFixed(3)}, ${UP_HIGH.toFixed(3)}, facet.y );
	float patches = 0.65 * snowNoise( world.xz * 0.55 ) + 0.35 * snowNoise( world.xz * 1.9 + 7.3 );
	return up * smoothstep( ${PATCH_LOW.toFixed(3)}, ${PATCH_HIGH.toFixed(3)}, patches );
}
`

const fract = (v: number) => v - Math.floor(v)
const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

function snowHash(px: number, pz: number) {
  let x = fract(px * 0.1031)
  let y = fract(pz * 0.1031)
  let z = fract(px * 0.1031)
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33)
  x += d
  y += d
  z += d
  return fract((x + y) * z)
}

export function snowNoise(px: number, pz: number) {
  const ix = Math.floor(px)
  const iz = Math.floor(pz)
  const fx = px - ix
  const fz = pz - iz
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = snowHash(ix, iz)
  const b = snowHash(ix + 1, iz)
  const c = snowHash(ix, iz + 1)
  const d = snowHash(ix + 1, iz + 1)
  const ab = a + (b - a) * ux
  const cd = c + (d - c) * ux
  return ab + (cd - ab) * uz
}

/** The dusting's coverage at world (x, z) on ground whose normal has this
 *  y component: 0 bare, 1 white. */
export function snowCover(x: number, z: number, normalY: number) {
  const up = smoothstep(UP_LOW, UP_HIGH, normalY)
  const patches = 0.65 * snowNoise(x * 0.55, z * 0.55) + 0.35 * snowNoise(x * 1.9 + 7.3, z * 1.9 + 7.3)
  return up * smoothstep(PATCH_LOW, PATCH_HIGH, patches)
}
