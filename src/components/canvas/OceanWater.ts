"use client"

import { useFrame } from "@react-three/fiber"
import * as THREE from "three"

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

interface Water {
  /** Most of the surface, and what some of it lightens and darkens to. Read
   *  off the model's texture. */
  tones: [base: string, light: string, dark: string]
  /** How far corners are pushed out of the surface, in world units. */
  lump: number
  /** How far the whole surface rises and falls. */
  swell?: number
}

function waterMaterial({ tones, lump, swell = 0 }: Water) {
  const material = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.7, side: THREE.DoubleSide })
  const uniforms = {
    uWater: clock,
    uLump: { value: lump },
    uSwell: { value: swell },
    uTone: { value: new THREE.Color(tones[0]) },
    uLight: { value: new THREE.Color(tones[1]) },
    uDark: { value: new THREE.Color(tones[2]) },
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
        vTone = mix(mix(uTone, uLight, smoothstep(0.4, 0.75, which)), uDark, smoothstep(0.4, 0.75, -which));`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTone;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = vTone;")
  }
  // The same program for all of them: what differs is in the uniforms.
  material.customProgramCacheKey = () => "water-v1"
  return material
}

const TEAL: Water["tones"] = ["#29a4a8", "#4eb9bf", "#37939b"]

export const seaMaterial = waterMaterial({ tones: TEAL, lump: 0.3, swell: 0.1 })
/** The fall is a thin sheet in a channel: pushed as far as the sea is, it
 *  comes through the rock. */
export const fallMaterial = waterMaterial({ tones: TEAL, lump: 0.14 })
export const foamMaterial = waterMaterial({ tones: ["#aaf4f7", "#d4fbfc", "#96d8db"], lump: 0.16, swell: 0.08 })

/** Mounted once, beside the water. */
export function useWaterClock() {
  useFrame((state) => {
    clock.value = state.clock.elapsedTime
  })
}
