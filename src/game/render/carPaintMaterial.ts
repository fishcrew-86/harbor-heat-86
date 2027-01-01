import * as THREE from 'three';
import { finishesOf } from '../data/carPaint';

/** How each finish takes the light: gloss is the factory paint. There is no reflected sky here, so metallic and pearl bring their own sheen. */
const SURFACE = [[0.38, 0.2], [0.95, 0], [0.3, 0.3], [0.24, 0.12]] as const;
/** By how far a panel turns from you: matte is chalky and a little greyed, metallic is bright face on and deep at the edges, with fine flakes; pearl slides to another hue */
const SHEEN = [null, `
  float turn = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 1.5);
  float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey), 0.2) * 0.5 + 0.012 + 0.03 * turn;`, `
  float turn = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 1.6);
  vec3 cell = floor(vPaintAt * 90.0);
  float flake = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float near = smoothstep(14.0, 4.0, length(vViewPosition));
  diffuseColor.rgb = diffuseColor.rgb * mix(1.3, 0.42, turn) + (0.05 + 0.3 * diffuseColor.rgb) * step(0.9, flake) * near * (1.0 - turn);`, `
  float turn = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 1.3);
  vec3 other = mix(diffuseColor.rgb, vec3(0.72, 0.5, 0.98), 0.42);
  diffuseColor.rgb = mix(diffuseColor.rgb * 1.12 + 0.035, other, 0.75 * turn);`];

/** One car's paint. `stock` roughness is for the stripe, which the factory paints a touch differently. */
export function carPaint(color: number, finish: number, stock: readonly [number, number] = SURFACE[0]): THREE.MeshStandardMaterial {
  const [roughness, metalness] = finish ? SURFACE[finish] : stock;
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
  const sheen = SHEEN[finish];
  if (sheen) {
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaintAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaintAt = position;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaintAt;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n{${sheen}\n  totalEmissiveRadiance *= diffuseColor.rgb / max(diffuse, vec3(0.03)); // lit up in the shop, it still shows\n}`);
    };
    m.customProgramCacheKey = () => `car paint ${finish}`;
  }
  return m;
}

/** A stripe with a finish of its own can't be merged with the rest of the car's parts */
export const stripeStandsOut = (finish?: number) => finishesOf(finish).stripe > 1;
