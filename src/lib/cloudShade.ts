/** The shadows of clouds, sliding over the sea and the island.
 *
 *  Not cast by anything: the clouds are placed by chance and bob where they
 *  are, so the real ones would be two dozen blots that never go anywhere. One
 *  object both shaders hold, so moving it is one assignment. */
export const cloudShade = {
  /** Seconds. */
  uCloudTime: { value: 0 },
  /** How dark they are, 0 to 1. */
  uCloudShade: { value: 0 },
}

export const CLOUD_SHADE_GLSL = /* glsl */ `
uniform float uCloudTime;
uniform float uCloudShade;
float cloudHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float cloudNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), f.x),
             mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** What to multiply the light at a place by. */
float cloudLight(vec3 at) {
  if (uCloudShade <= 0.001) return 1.0;
  vec2 p = at.xz * 0.11 + vec2(0.09, 0.04) * uCloudTime;
  float n = cloudNoise(p) * 0.65 + cloudNoise(p * 2.3 + 7.0) * 0.35;
  return 1.0 - uCloudShade * smoothstep(0.5, 0.66, n);
}
`
