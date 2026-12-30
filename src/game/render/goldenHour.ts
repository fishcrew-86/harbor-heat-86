import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Golden hour: what a low sun does to the sky, the haze, the water and everything shiny.
 *
 * It all hangs on one number, `goldenU` (0 with the sun high or down, 1 with it low over the harbour), so noon and
 * night look the way they did. The colours still come from the time-of-day keys in atmosphere.ts.
 */

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 0..1: how golden the light is for a (unit) sun direction's height. Fades in below about 38 degrees, and out as the sun sets. */
export const goldenAmount = (sunY: number): number => smooth(-0.06, 0.05, sunY) * (1 - smooth(0.34, 0.62, sunY));

/** The sky as the reflections see it. Written by the time-of-day rig every frame. */
export const goldenU = { value: 0 };
export const goldenSky = {
  goldenZenith: { value: new THREE.Color() },
  goldenHorizon: { value: new THREE.Color() },
  goldenSunCol: { value: new THREE.Color() },
  goldenSunDir: { value: new THREE.Vector3(0, 1, 0) },
};

const SKY_GLSL = `
  uniform float golden, goldenTime;
  uniform vec3 goldenZenith, goldenHorizon, goldenSunCol, goldenSunDir;
  vec3 goldenSkyAt(vec3 d){
    vec3 c = mix(goldenHorizon, goldenZenith, pow(clamp(d.y, 0.0, 1.0), 0.45));
    float sd = max(dot(d, goldenSunDir), 0.0);
    return c + goldenSunCol * (pow(sd, 6.0) * 0.4 + pow(sd, 40.0) * 0.9);
  }`;

/* ---------------- water ---------------- */

/**
 * Under a low sun the harbour mirrors the sky, with a broken blaze of light running towards the sun. The rest of the day
 * it keeps its own blue. Call after keepCockpitsDry, whose `vSea` (the world position) this uses.
 */
export function goldenWater(water: THREE.MeshStandardMaterial, time: { value: number }): void {
  const before = water.onBeforeCompile;
  water.onBeforeCompile = (shader, renderer) => {
    before.call(water, shader, renderer);
    Object.assign(shader.uniforms, goldenSky, { golden: goldenU, goldenTime: time });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${SKY_GLSL}
  // slope of a few crossing wave trains; each one fades out before it gets finer than a pixel
  vec2 goldenRipple(vec2 p, float dist){
    vec2 s = vec2(0.0);
    float t = goldenTime;
    // bend the crests, or a few straight wave trains read as a woven pattern
    p += 0.9 * sin(p.yx * 0.31 + vec2(0.0, 1.7)) + 0.35 * sin(p.yx * 0.83 + vec2(2.1, 0.4) + t * 0.2);
    vec4 w;
    w = vec4(0.83, 0.55, 0.9, 0.022);  s += w.xy * w.w * cos(dot(p, w.xy) * w.z + t * 0.9);
    w = vec4(-0.42, 0.91, 1.7, 0.026); s += w.xy * w.w * cos(dot(p, w.xy) * w.z - t * 1.3) / (1.0 + dist * 0.004);
    w = vec4(0.97, -0.24, 2.9, 0.030); s += w.xy * w.w * cos(dot(p, w.xy) * w.z + t * 1.7) / (1.0 + dist * 0.012);
    w = vec4(0.12, 0.99, 4.3, 0.032);  s += w.xy * w.w * cos(dot(p, w.xy) * w.z - t * 2.0) / (1.0 + dist * 0.02);
    w = vec4(0.67, 0.74, 6.1, 0.034);  s += w.xy * w.w * cos(dot(p, w.xy) * w.z - t * 2.4) / (1.0 + dist * 0.03);
    w = vec4(-0.77, 0.64, 8.3, 0.034); s += w.xy * w.w * cos(dot(p, w.xy) * w.z + t * 2.9) / (1.0 + dist * 0.045);
    return s;
  }`)
      .replace('#include <opaque_fragment>', `
  if (golden > 0.001) {
    vec3 toEye = cameraPosition - vSea;
    float seaDist = length(toEye);
    toEye /= seaDist;
    vec2 slope = goldenRipple(vSea.xz, seaDist);
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 r = reflect(-toEye, n);
    r.y = abs(r.y);
    float fres = 0.05 + 0.72 * pow(1.0 - max(dot(n, toEye), 0.0), 3.6);
    // the blaze: waves smear the sun's reflection up and down, hardly sideways
    vec2 az = normalize(r.xz + 1e-5), sunAz = normalize(goldenSunDir.xz + 1e-5);
    float side = max(dot(az, sunAz), 0.0);
    float lift = abs(r.y - goldenSunDir.y);
    float blaze = pow(side, 60.0) * exp(-lift * 4.5) + pow(side, 10.0) * exp(-lift * 3.0) * 0.14;
    blaze *= 0.55 + 1.6 * smoothstep(0.01, 0.07, dot(slope, sunAz)); // facets tipped at the sun flash
    vec3 deep = goldenHorizon * 0.035 + goldenZenith * 0.05;
    vec3 sea = deep + goldenSkyAt(r) * fres * 0.85 + goldenSunCol * blaze * 2.1 + reflectedLight.directSpecular * 0.2;
    outgoingLight = mix(outgoingLight, sea, golden);
  }
  #include <opaque_fragment>`);
  };
}

/* ---------------- reflections ---------------- */

export interface HarborEnvironment {
  readonly texture: THREE.Texture;
  /** Bake the reflections again once the sky has changed enough to see. Call after the lighting update. */
  follow: () => void;
  dispose: () => void;
}

/** How far the sun moves before the reflections are baked again: often while the light is golden, seldom otherwise */
const GOLDEN_STEP = Math.cos(THREE.MathUtils.degToRad(2.5));
const PLAIN_STEP = Math.cos(THREE.MathUtils.degToRad(20));

/**
 * The sky that cars, glass and metal reflect. By day it is a plain blue harbor sky; a low sun turns it gold, and the
 * bright spot follows the sun. It is painted as a small panorama and always baked into the same texture: a new
 * `scene.environment` makes three.js look up the program of every material again, and PMREMGenerator.fromScene
 * compiles (and throws away) a shader on every call, which stalls the frame.
 */
export function createHarborEnvironment(renderer: THREE.WebGLRenderer): HarborEnvironment {
  const sky = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace });
  sky.texture.mapping = THREE.EquirectangularReflectionMapping;
  sky.texture.wrapS = THREE.RepeatWrapping; // its seam lies due west, where the sun sets
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...goldenSky, golden: goldenU, goldenTime: { value: 0 } },
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv;${SKY_GLSL}
      void main(){
        // the direction three.js reads this texel for
        float turn = (vUv.x - 0.5) * 6.28318531, up = (vUv.y - 0.5) * 3.14159265;
        vec3 d = vec3(cos(turn) * cos(up), sin(up), sin(turn) * cos(up));
        vec3 zenith = mix(vec3(0.06, 0.22, 0.62), goldenZenith * 0.9, golden);
        vec3 horizon = mix(vec3(0.42, 0.34, 0.26), goldenHorizon * 0.8, golden);
        vec3 ground = vec3(0.035, 0.03, 0.028);
        vec3 col = d.y >= 0.0
          ? mix(horizon, zenith, pow(clamp(d.y, 0.0, 1.0), 0.55))
          : mix(horizon * 0.45, ground, smoothstep(0.0, -0.35, d.y));
        float sd = max(dot(d, goldenSunDir), 0.0);
        col += mix(vec3(1.15, 1.0, 0.82), goldenSunCol * 3.0, golden) * pow(sd, 32.0);
        col += goldenSunCol * pow(sd, 5.0) * 0.5 * golden;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const quad = new FullScreenQuad(mat);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const bakedSun = new THREE.Vector3();
  let bakedGolden = 0;
  let target: THREE.WebGLRenderTarget | null = null;
  const bake = () => {
    bakedSun.copy(goldenSky.goldenSunDir.value);
    bakedGolden = goldenU.value;
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(sky);
    quad.render(renderer);
    renderer.setRenderTarget(old);
    target = pmrem.fromEquirectangular(sky.texture, target);
    return target;
  };
  const baked = bake();
  return {
    texture: baked.texture,
    follow: () => {
      const golden = goldenU.value;
      const turned = bakedSun.dot(goldenSky.goldenSunDir.value) < (golden > 0 ? GOLDEN_STEP : PLAIN_STEP);
      if (turned || Math.abs(golden - bakedGolden) >= 0.08 || (golden > 0) !== (bakedGolden > 0)) bake();
    },
    dispose: () => {
      pmrem.dispose();
      baked.dispose();
      sky.dispose();
      quad.dispose();
      mat.dispose();
    },
  };
}

/* ---------------- sun shafts ---------------- */

/**
 * Crepuscular rays: at a quarter of the resolution, each pixel looks along the line to the sun and counts how much open
 * sky it crosses. Roofs, cranes and gantries in between leave dark shafts in the glow.
 */
export class SunShafts {
  readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  /** 0 when there is nothing to draw (sun high, down, or out of view), so the pass can be skipped */
  readonly strength = { value: 0 };
  private readonly quad: FullScreenQuad;
  private readonly mat: THREE.ShaderMaterial;
  private readonly at = new THREE.Vector3();

  constructor(depth: THREE.Texture) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: depth }, sunUv: { value: new THREE.Vector2() }, aspect: { value: 1 } },
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tDepth; uniform vec2 sunUv; uniform float aspect;
        const int STEPS = 28;
        void main(){
          // only what is near the sun counts (see the weight), so skip the far part of the line
          vec2 toSun = sunUv - vUv;
          float away = length(toSun * vec2(aspect, 1.0));
          vec2 from = sunUv - toSun * min(1.0, 0.6 / max(away, 1e-4));
          vec2 stride = (sunUv - from) / float(STEPS);
          float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec2 p = from + stride * jitter;
          float sum = 0.0, all = 1e-4;
          for (int i = 0; i < STEPS; i++) {
            // what stands close to the sun throws the longest shade
            float w = exp(-length((p - sunUv) * vec2(aspect, 1.0)) * 7.0);
            // off the edge of the picture nothing is known, so the nearest pixel stands in for it
            sum += step(0.999999, texture2D(tDepth, clamp(p, 0.001, 0.999)).x) * w;
            all += w;
            p += stride;
          }
          float open = sum / all;
          // red: light in the haze, a little steeper than the open share. green: the shade between.
          gl_FragColor = vec4(vec2(pow(open, 1.6), 1.0 - open) * exp(-away * 1.5), 0.0, 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.mat);
  }

  setSize(w: number, h: number): void {
    this.target.setSize(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)));
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    const sun = goldenSky.goldenSunDir.value;
    this.strength.value = 0;
    if (goldenU.value < 0.01) return;
    // behind the camera?
    if (this.at.copy(sun).transformDirection(camera.matrixWorldInverse).z > -0.05) return;
    this.at.setFromMatrixPosition(camera.matrixWorld).addScaledVector(sun, 100).project(camera);
    const beyond = Math.max(Math.abs(this.at.x), Math.abs(this.at.y));
    this.strength.value = goldenU.value * (1 - smooth(1, 1.7, beyond));
    if (this.strength.value < 0.01) { this.strength.value = 0; return; }
    this.mat.uniforms.sunUv.value.set(this.at.x * 0.5 + 0.5, this.at.y * 0.5 + 0.5);
    this.mat.uniforms.aspect.value = camera.aspect;
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
  }

  dispose(): void {
    this.target.dispose();
    this.mat.dispose();
    this.quad.dispose();
  }
}
