import * as THREE from 'three';

export interface ShaderWarmup {
  warmupScene: () => Promise<void>;
  warmupSubtree: (object: THREE.Object3D) => Promise<void>;
  dispose: () => void;
}

const TEX_SLOTS = [
  'map',
  'emissiveMap',
  'roughnessMap',
  'metalnessMap',
  'normalMap',
  'bumpMap',
  'alphaMap',
  'aoMap',
  'lightMap',
] as const;

let activePrewarmer: ((object: THREE.Object3D) => Promise<void>) | null = null;

/**
 * Registers the active scene's async shader prewarmer so late-loading GLB
 * modules can compile their materials before entering the live render loop.
 */
export function setAsyncShaderPrewarmer(fn: ((object: THREE.Object3D) => Promise<void>) | null): void {
  activePrewarmer = fn;
}

/**
 * Compiles shaders for an asynchronously loaded subtree before displaying it.
 * When `hide` is true, keeps the object hidden until `compileAsync` finishes.
 */
export function prewarmAsyncSubtree(object: THREE.Object3D, hide = true, onReady?: () => void): void {
  if (!activePrewarmer) {
    onReady?.();
    return;
  }
  const wasVisible = object.visible;
  if (hide) object.visible = false;
  void activePrewarmer(object).finally(() => {
    if (hide) object.visible = wasVisible;
    onReady?.();
  });
}

function initSceneTextures(renderer: THREE.WebGLRenderer, root: THREE.Object3D): void {
  const seen = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const anyObj = obj as THREE.Mesh;
    if (!anyObj.material) return;
    if (!(anyObj.isMesh || (obj as THREE.Points).isPoints || (obj as THREE.Line).isLine || (obj as THREE.Sprite).isSprite)) {
      return;
    }
    const mats = Array.isArray(anyObj.material) ? anyObj.material : [anyObj.material];
    for (const mat of mats) {
      const rec = mat as unknown as Record<string, unknown>;
      for (const slot of TEX_SLOTS) {
        const tex = rec[slot];
        if (tex && typeof tex === 'object' && (tex as THREE.Texture).isTexture && !seen.has(tex as THREE.Texture)) {
          seen.add(tex as THREE.Texture);
          try {
            renderer.initTexture(tex as THREE.Texture);
          } catch {
            /* ignore non-WebGL test mocks */
          }
        }
      }
    }
  });
}

function primeSceneBuffers(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  getRenderTarget: () => THREE.WebGLRenderTarget | null,
): void {
  const saved: Array<[THREE.Object3D, boolean]> = [];
  const far: THREE.Object3D[] = []; // small things hidden until you come near: sent now, not in the middle of a drive
  scene.traverse((obj) => {
    if ((obj.userData.nearRange || obj.name === 'near-block') && !obj.visible) {
      far.push(obj);
      obj.visible = true;
    }
    const anyObj = obj as THREE.Mesh;
    if (anyObj.isMesh || (obj as THREE.Points).isPoints || (obj as THREE.Line).isLine || (obj as THREE.Sprite).isSprite) {
      saved.push([obj, obj.frustumCulled]);
      obj.frustumCulled = false;
    }
  });
  const prevRT = renderer.getRenderTarget();
  const activeRT = getRenderTarget();
  const scratch = activeRT ? new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType }) : null;
  try {
    renderer.setRenderTarget(scratch ?? null);
    renderer.render(scene, camera);
  } catch {
    /* ignore non-WebGL test mocks */
  } finally {
    renderer.setRenderTarget(prevRT);
    scratch?.dispose();
    for (const [obj, prevCulled] of saved) obj.frustumCulled = prevCulled;
    for (const obj of far) obj.visible = false;
  }
}

/**
 * Creates a shader prewarmer bound to the renderer, scene, camera, and active
 * post-processing scene render target so compiled programs match the exact
 * active toneMapping and outputColorSpace of live frames.
 */
export function createShaderWarmup(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  getRenderTarget: () => THREE.WebGLRenderTarget | null,
): ShaderWarmup {
  let disposed = false;

  const compileTarget = (target: THREE.Object3D, isRoot: boolean): Promise<void> => {
    if (disposed) return Promise.resolve();
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(getRenderTarget());
    let promise: Promise<unknown>;
    try {
      promise = isRoot
        ? renderer.compileAsync(scene, camera)
        : renderer.compileAsync(target, camera, scene);
    } catch {
      renderer.setRenderTarget(prev);
      return Promise.resolve();
    }
    renderer.setRenderTarget(prev);
    return promise.then(() => undefined).catch(() => undefined);
  };

  return {
    warmupScene: () =>
      compileTarget(scene, true).then(() => {
        if (disposed) return;
        initSceneTextures(renderer, scene);
        primeSceneBuffers(renderer, scene, camera, getRenderTarget);
      }),
    warmupSubtree: (object: THREE.Object3D) =>
      compileTarget(object, false).then(() => {
        if (disposed) return;
        initSceneTextures(renderer, object);
      }),
    dispose: () => {
      disposed = true;
    },
  };
}
