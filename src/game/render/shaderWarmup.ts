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
 * When `hide` is true, keeps the object hidden until they are ready.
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

/** A graphics driver slower than this is not worth waiting for: the rest compiles while you play */
const PATIENCE_MS = 30_000;

/**
 * Waits until the graphics card has compiled these materials. three's own `compileAsync` never finishes when one of
 * them is disposed meanwhile (a stand-in whose model has just loaded), and the game would hang on its first screen.
 */
export function shadersReady(renderer: Pick<THREE.WebGLRenderer, 'properties'>, materials: Set<THREE.Material>, patience = PATIENCE_MS): Promise<void> {
  const started = performance.now();
  return new Promise((resolve) => {
    const check = (): void => {
      for (const material of materials) {
        const { currentProgram } = renderer.properties.get(material) as { currentProgram?: { isReady(): boolean } };
        if (!currentProgram || currentProgram.isReady()) materials.delete(material);
      }
      if (!materials.size || performance.now() - started > patience) resolve();
      else setTimeout(check, 10);
    };
    check();
  });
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
    try {
      return shadersReady(renderer, isRoot ? renderer.compile(scene, camera) : renderer.compile(target, camera, scene));
    } catch {
      return Promise.resolve();
    } finally {
      renderer.setRenderTarget(prev);
    }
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
