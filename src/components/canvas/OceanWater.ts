"use client"

import { useFrame } from "@react-three/fiber"
import * as THREE from "three"

import { CLOUD_SHADE_GLSL, cloudShade } from "@/lib/cloudShade"

/** THE WATER: the sea, the fall and the pools above it, and the foam.
 *
 *  It copies public/models/waterfall.glb: lumps of flat triangles, each one
 *  of a few teals. The model's own texture could not be laid over this water,
 *  being one picture painted to fit that model's triangles, so what is copied
 *  is how it was made. Put these on a geometry that has been through `facet`
 *  (helpers/facet.ts).
 *
 *  Lit by the scene, unlike what it replaced, so the hour, the shadows and the
 *  dark at Contact all reach it without being told. */

/** Everything the water moves by. One object that every material holds, so
 *  that moving it is one assignment. */
const clock = { value: 0 }

/** What the hour does to the water: Environment writes it. */
export const water = {
  /** Most of the surface, and what some of it lightens and darkens to. */
  uTone: { value: new THREE.Color("#29a4a8") },
  uLight: { value: new THREE.Color("#4eb9bf") },
  uDark: { value: new THREE.Color("#37939b") },
  /** How far it keeps that color under a colored light. */
  uHold: { value: 0 },
  uGlintColor: { value: new THREE.Color("#ffffff") },
  /** Sparkle, anywhere on the sea. */
  uGlint: { value: 0 },
  /** The road of light from here to the sun. */
  uSunRoad: { value: 0 },
  uSunAt: { value: new THREE.Vector3() },
}

interface Water {
  /** Its own three tones, for water that does not take the hour's. */
  tones?: [base: string, light: string, dark: string]
  /** Whether light catches on it. */
  shine?: boolean
  /** How far corners are pushed out of the surface, in world units. */
  lump: number
  /** How far the whole surface rises and falls. */
  swell?: number
}

function waterMaterial({ tones, lump, swell = 0, shine = false }: Water) {
  const material = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.7, side: THREE.DoubleSide })
  const uniforms = {
    uWater: clock,
    uLump: { value: lump },
    uSwell: { value: swell },
    ...water,
    ...cloudShade,
    uShine: { value: shine ? 1 : 0 },
    ...(tones && {
      uTone: { value: new THREE.Color(tones[0]) },
      uLight: { value: new THREE.Color(tones[1]) },
      uDark: { value: new THREE.Color(tones[2]) },
    }),
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec3 aOut;
        attribute float aSeed;
        attribute vec4 aFace;
        uniform float uWater;
        uniform float uLump;
        uniform float uSwell;
        uniform vec3 uTone;
        uniform vec3 uLight;
        uniform vec3 uDark;
        varying vec3 vTone;
        varying vec3 vWaterAt;
        varying vec2 vFacet;
        float waterHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        mat3 toWorld = mat3(modelMatrix);
        vec3 wAt = (modelMatrix * vec4(position, 1.0)).xyz;
        vec3 wOut = normalize(toWorld * aOut);
        float beat = aSeed * 6.2832;

        // Standing water heaves where it is; falling water ripples downward.
        float steep = 1.0 - smoothstep(0.35, 0.75, abs(wOut.y));
        float still = (fract(aSeed * 7.31) - 0.5) * 2.0;
        float moving = mix(sin(uWater * 0.9 + beat), sin(wAt.y * 1.9 + uWater * 4.0 + beat * 0.4), steep);
        vec3 push = wOut * uLump * (still * 0.6 + moving * 0.4);
        push.y += uSwell * sin(dot(wAt.xz, vec2(0.15, 0.1)) + uWater * 0.45);
        // Back into the mesh's own space. Its scale is even, so the transpose
        // will do for the inverse.
        transformed += (push * toWorld) / dot(toWorld[0], toWorld[0]);

        // One tone for the whole triangle: all three corners see the same
        // numbers here. Adrift on standing water, running down the fall.
        vec3 wMid = (modelMatrix * vec4(aFace.xyz, 1.0)).xyz;
        float faceSteep = 1.0 - smoothstep(0.35, 0.75, abs(normalize(toWorld * normal).y));
        float drift = sin(aFace.w * 6.2832 + uWater * (0.25 + 0.4 * fract(aFace.w * 9.7)));
        float lane = floor(wMid.x * 0.9 + aFace.w);
        float down = wMid.y * 0.7 + uWater * 1.8;
        float run = mix(waterHash(vec2(lane, floor(down))), waterHash(vec2(lane, floor(down) + 1.0)), smoothstep(0.0, 1.0, fract(down)));
        float which = mix(drift, run * 2.4 - 1.2, faceSteep);
        vTone = mix(mix(uTone, uLight, smoothstep(0.4, 0.75, which)), uDark, smoothstep(0.4, 0.75, -which));
        vWaterAt = wAt + push;
        vFacet = vec2(aFace.w, 1.0 - faceSteep);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vTone;
        varying vec3 vWaterAt;
        varying vec2 vFacet;
        uniform float uWater;
        uniform float uShine;
        uniform float uHold;
        uniform vec3 uGlintColor;
        uniform float uGlint;
        uniform float uSunRoad;
        uniform vec3 uSunAt;
        ${CLOUD_SHADE_GLSL}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = vTone * cloudLight(vWaterAt);")
      .replace(
        "#include <opaque_fragment>",
        `vec3 luma = vec3(0.2126, 0.7152, 0.0722);
        outgoingLight = mix(outgoingLight, vTone * dot(outgoingLight, luma) / max(dot(vTone, luma), 0.001), uShine * uHold);
        if (uShine * vFacet.y * (uGlint + uSunRoad) > 0.0) {
          // Sparks: one to a cell, most cells dark, each on its own time.
          vec2 grid = vWaterAt.xz * 2.4;
          vec2 cell = floor(grid);
          float own = cloudHash(cell);
          vec2 off = fract(grid) - 0.5 - (vec2(own, cloudHash(cell + 9.0)) - 0.5) * 0.6;
          float spark = smoothstep(0.16, 0.02, length(off)) * step(0.72, own)
            * pow(max(0.0, sin(uWater * (0.7 + own) + own * 90.0)), 14.0);
          // The road: whatever lies between here and the sun, broken up by
          // which way each triangle happens to be tilting.
          vec2 toSun = normalize(uSunAt.xz - cameraPosition.xz);
          vec2 toHere = normalize(vWaterAt.xz - cameraPosition.xz);
          float road = pow(max(0.0, dot(toSun, toHere)), 60.0) * uSunRoad;
          float lit = 0.5 + 0.5 * sin(vFacet.x * 40.0 + uWater * (0.8 + vFacet.x));
          // Laid over the water and not added to it: gold and blue add up to
          // pink.
          outgoingLight = mix(outgoingLight, uGlintColor * 1.3, vFacet.y * road * (0.1 + 0.85 * lit * lit));
          outgoingLight += uGlintColor * vFacet.y * spark * 2.0 * (uGlint * 0.7 + road * 1.5);
        }
        #include <opaque_fragment>`,
      )
  }
  // The same program for all of them: what differs is in the uniforms.
  material.customProgramCacheKey = () => "water-v5"
  return material
}

export const seaMaterial = waterMaterial({ lump: 0.3, swell: 0.1, shine: true })
/** The fall is a thin sheet in a channel: pushed as far as the sea is, it
 *  comes through the rock. */
export const fallMaterial = waterMaterial({ lump: 0.14 })
export const foamMaterial = waterMaterial({ tones: ["#aaf4f7", "#d4fbfc", "#96d8db"], lump: 0.16, swell: 0.08 })

/** Mounted once, beside the water. */
export function useWaterClock() {
  useFrame((state) => {
    clock.value = state.clock.elapsedTime
  })
}
