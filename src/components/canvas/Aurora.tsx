"use client"

import { useMemo } from "react"
import * as THREE from "three"

// A large inner sphere (BackSide, like the sky dome) -- all the actual
// band/curtain shape lives in the fragment shader based on view direction,
// so the geometry itself is just a canvas, not something that needs
// hand-tuned theta/phi angle params.
const RADIUS = 700

const vertexShader = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vPos;

  // Cheap value noise (hash, no texture lookup) -- same "analytic, no
  // external asset" spirit as the ocean water shader.
  float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  float vnoise1(float x) {
    float i = floor(x);
    float f = fract(x);
    float u = f * f * (3.0 - 2.0 * f);
    return mix(hash1(i), hash1(i + 1.0), u);
  }
  float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // NEGATIVE CHANNELS ON PURPOSE. The island's picture goes through AgX,
  // which runs every bright colour toward white: a plain (0.1, 1, 0.3) comes
  // out mint. Taking a little out of the other channels pushes back, so the
  // green lands a deep green and the tops a real red. The buffers are half
  // float, so the negatives survive until the tone mapper; on the loading
  // screen, which draws straight to the canvas, they only take a touch of
  // blue-red out of the dark sky underneath.
  const vec3 FOOT = vec3(0.12, 1.0, -0.06);
  const vec3 GREEN = vec3(-0.12, 1.0, 0.04);
  const vec3 RED = vec3(1.0, -0.1, 0.42);

  // A REAL CURTAIN, SEEN IN PERSPECTIVE. Every earlier version painted a band
  // straight onto the sky as a function of screen height, and however it was
  // bent and streaked it read as a flat decal of tall stripes. This one is a
  // thin vertical sheet of light hanging over a ground plane (its foot at
  // height 1, ahead of the camera), folding as it runs across. Each pixel's
  // ray is sampled at LAYERS heights; where the ray passes through the sheet,
  // it collects light. The look of the photos then falls out of geometry
  // rather than being faked: far stretches sit low and thin near the
  // horizon, near ones rise higher; a fold that turns toward the viewer is
  // seen edge-on and piles up into a bright bundle; rays converge with depth.
  const int LAYERS = 20;

  /** z of the sheet's footprint at each x on the ground plane: a long sway
   *  with a smaller fold inside it. Sines only, so the folds are smooth;
   *  value noise here put kinks in it that turned into vertical cliffs. */
  float footprint(float x, float t, float seed, float dist, float sway) {
    return -dist
      + sway * sin(x * 0.55 + t + seed)
      + sway * 0.4 * sin(x * 1.1 - t * 1.4 + seed * 2.1)
      + sway * 0.12 * sin(x * 2.3 + t * 2.0 + seed * 5.0);
  }

  /** One sheet's light along the ray whose ground track is g (its x/z per
   *  unit of height). */
  vec3 sheet(vec2 g, float jitter, float seed, float dist, float sway, float speed, float redness) {
    float t = uTime * speed;
    vec3 acc = vec3(0.0);
    for (int i = 0; i < LAYERS; i++) {
      // Layers bunched toward the foot, where the light is; the per-pixel
      // jitter turns the steps between them into fine grain, not bands.
      float k = (float(i) + jitter) / float(LAYERS);
      float hgt = 0.92 + 0.85 * k * k;
      vec2 p = g * hgt;
      float off = p.y - footprint(p.x, t, seed, dist, sway);
      float dens = exp(-off * off * 18.0);
      if (dens < 0.002) continue;

      // Long bright and dim stretches along the sheet, never gaps.
      float lum = 0.15 + 0.85 * smoothstep(0.15, 0.8, vnoise1(p.x * 0.5 - t * 1.5 + seed * 3.0));
      // Rays: brightness that varies along the sheet and not up it. Every
      // layer reads the same x, so each ray runs the sheet's full height.
      float ray = vnoise1(p.x * 16.0 + t * 6.0 + seed * 7.0);
      float fine = vnoise1(p.x * 41.0 - t * 9.0 + seed);
      float rays = 0.3 + 0.7 * ray * (0.6 + 0.4 * fine);
      // Each ray reaches its own height, so the top is ragged, not cut flat.
      float reach = 0.55 + 0.9 * vnoise1(p.x * 7.0 + t * 4.0 + seed * 3.0);

      float above = hgt - 1.0;
      float foot = smoothstep(-0.08, 0.02, above + 0.03 * (vnoise1(p.x * 5.0 + t * 3.0) - 0.5));
      float green = foot * exp(-max(above, 0.0) / (0.2 * reach));
      // Red only higher up, where the green has mostly gone, and only along
      // some stretches, so the two never sit on each other and mix to grey.
      float redPatch = smoothstep(0.3, 0.8, vnoise1(p.x * 0.45 + t + seed * 11.0)) * redness;
      float red = smoothstep(0.15, 0.4, above) * exp(-max(above - 0.4, 0.0) / (0.25 * reach)) * redPatch;

      vec3 col = mix(FOOT, GREEN, smoothstep(0.0, 0.15, above)) * green + RED * red * 0.3;
      // 2k is the layer's share of height, since the layers are spaced by k^2.
      acc += col * dens * lum * rays * (0.85 * 2.0 * k + 0.05);
    }
    return acc * (1.0 / float(LAYERS));
  }

  void main() {
    vec3 dir = normalize(vPos);
    // Below the horizon there is no sheet to see.
    if (dir.y < 0.01) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    vec2 g = dir.xz / dir.y;
    float jitter = hash2(gl_FragCoord.xy);

    // Two sheets: the main one, and a fainter one further off that shows
    // lower and thinner behind it.
    vec3 light = sheet(g, jitter, 0.0, 4.2, 1.1, 0.02, 0.8)
      + 0.6 * sheet(g, jitter, 7.3, 6.5, 1.6, 0.015, 1.0);

    // Capped by its strongest channel where the light piles up, so the
    // colour holds instead of running to white.
    light *= 5.0;
    float peak = max(max(light.r, light.g), light.b);
    light *= min(1.0, 0.45 / max(peak, 1e-4));
    gl_FragColor = vec4(light * uOpacity, 1.0);
  }
`

/** renderOrder: the sphere's centre is the camera's, so among see-through
 *  things three counts it nearer than anything else and draws it last, over
 *  a transparent moon. A scene with one passes a negative order to draw the
 *  aurora first. */
export function Aurora({ materialRef, renderOrder = 0 }: { materialRef: React.RefObject<THREE.ShaderMaterial | null>; renderOrder?: number }) {
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    }),
    [],
  )

  return (
    <mesh name="aurora" scale={RADIUS} renderOrder={renderOrder}>
      <sphereGeometry args={[1, 64, 32]} />
      <shaderMaterial
        ref={materialRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        side={THREE.BackSide}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        fog={false}
      />
    </mesh>
  )
}
