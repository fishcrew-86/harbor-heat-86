import * as THREE from 'three';

/**
 * Interior point lights and hangar spotlights, drawn through a fixed pool (#130).
 *
 * three.js evaluates every point and spot light in the scene for every lit pixel, wherever the camera is, so each
 * Big Score interior and hangar made the whole map more expensive to draw. The city's lights become data instead:
 * each frame the pool's lights take the colour, intensity, range and position of the nearest ones within `range`
 * of the camera. The scene's light count stays bounded by the active graphics preset budget, and no material has
 * to recompile as the player moves.
 *
 * Lights fade out over the last `fade` metres of `range`, so a light leaving the pool is already dark. `root` must
 * sit at the world origin (the pool's lights are placed in its frame at the sources' world positions).
 */
export interface InteriorLightPool {
  /** Number of city point lights the pool draws from. */
  readonly sourceCount: number;
  /** Number of city spotlights the pool draws from. */
  readonly spotSourceCount: number;
  /** Active point-light pool slot count. */
  readonly pointBudget: number;
  /** Active spot-light pool slot count. */
  readonly spotBudget: number;
  /** Fill the pool from the lights nearest `camera`. */
  update: (camera: THREE.Vector3) => void;
  /** Adjust active pool slot counts for a graphics quality preset. */
  setBudget: (pointCount: number, spotCount: number) => void;
}

interface PointSource {
  pos: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  distance: number;
  decay: number;
  d2: number;
}

interface SpotSource extends PointSource {
  targetPos: THREE.Vector3;
  angle: number;
  penumbra: number;
}

function collectLights(root: THREE.Object3D): { pointSources: PointSource[]; spotSources: SpotSource[] } {
  root.updateMatrixWorld(true);
  const foundPoints: THREE.PointLight[] = [];
  const foundSpots: THREE.SpotLight[] = [];
  root.traverse((o) => {
    if ((o as THREE.PointLight).isPointLight) foundPoints.push(o as THREE.PointLight);
    else if ((o as THREE.SpotLight).isSpotLight) foundSpots.push(o as THREE.SpotLight);
  });

  const pointSources: PointSource[] = foundPoints.map((l) => ({
    pos: l.getWorldPosition(new THREE.Vector3()),
    color: l.color.clone(),
    intensity: l.intensity,
    distance: l.distance,
    decay: l.decay,
    d2: 0,
  }));

  const spotSources: SpotSource[] = foundSpots.map((l) => {
    l.target.updateMatrixWorld(true);
    return {
      pos: l.getWorldPosition(new THREE.Vector3()),
      targetPos: l.target.getWorldPosition(new THREE.Vector3()),
      color: l.color.clone(),
      intensity: l.intensity,
      distance: l.distance,
      decay: l.decay,
      angle: l.angle,
      penumbra: l.penumbra,
      d2: 0,
    };
  });

  for (const l of foundPoints) l.removeFromParent();
  for (const l of foundSpots) {
    l.target.removeFromParent();
    l.removeFromParent();
  }

  return { pointSources, spotSources };
}

export function createInteriorLightPool(
  root: THREE.Object3D,
  pointSize = 12,
  range = 55,
  fade = 15,
  spotSize = 2,
): InteriorLightPool {
  const { pointSources, spotSources } = collectLights(root);
  const rangeSq = range * range;

  const pointPool: THREE.PointLight[] = [];
  const spotPool: THREE.SpotLight[] = [];
  let pointBudget = 0;
  let spotBudget = 0;
  let hasCamera = false;
  const lastCamera = new THREE.Vector3();

  const nearPoints: PointSource[] = [];
  const nearSpots: SpotSource[] = [];

  const update = (camera: THREE.Vector3) => {
    lastCamera.copy(camera);
    hasCamera = true;

    nearPoints.length = 0;
    for (const s of pointSources) {
      const dx = s.pos.x - camera.x;
      const dy = s.pos.y - camera.y;
      const dz = s.pos.z - camera.z;
      s.d2 = dx * dx + dy * dy + dz * dz;
      if (s.d2 < rangeSq) nearPoints.push(s);
    }
    if (nearPoints.length > pointPool.length) nearPoints.sort((a, b) => a.d2 - b.d2);
    for (let i = 0; i < pointPool.length; i++) {
      const l = pointPool[i];
      const s = nearPoints[i];
      if (!s) {
        l.intensity = 0;
        continue;
      }
      const d = Math.sqrt(s.d2);
      const k = fade > 0 ? Math.min(1, (range - d) / fade) : 1;
      l.position.copy(s.pos);
      l.color.copy(s.color);
      l.intensity = s.intensity * k * k * (3 - 2 * k);
      l.distance = s.distance;
      l.decay = s.decay;
    }

    nearSpots.length = 0;
    for (const s of spotSources) {
      const dx = s.pos.x - camera.x;
      const dy = s.pos.y - camera.y;
      const dz = s.pos.z - camera.z;
      s.d2 = dx * dx + dy * dy + dz * dz;
      if (s.d2 < rangeSq) nearSpots.push(s);
    }
    if (nearSpots.length > spotPool.length) nearSpots.sort((a, b) => a.d2 - b.d2);
    for (let i = 0; i < spotPool.length; i++) {
      const l = spotPool[i];
      const s = nearSpots[i];
      if (!s) {
        l.intensity = 0;
        continue;
      }
      const d = Math.sqrt(s.d2);
      const k = fade > 0 ? Math.min(1, (range - d) / fade) : 1;
      l.position.copy(s.pos);
      l.target.position.copy(s.targetPos);
      l.target.updateMatrixWorld();
      l.color.copy(s.color);
      l.intensity = s.intensity * k * k * (3 - 2 * k);
      l.distance = s.distance;
      l.angle = s.angle;
      l.penumbra = s.penumbra;
      l.decay = s.decay;
    }
  };

  const rebuildPool = (pointCount: number, spotCount: number) => {
    for (const l of pointPool) l.removeFromParent();
    pointPool.length = 0;
    for (const l of spotPool) {
      l.target.removeFromParent();
      l.removeFromParent();
    }
    spotPool.length = 0;

    pointBudget = Math.max(0, Math.min(Math.floor(pointCount), pointSources.length));
    spotBudget = Math.max(0, Math.min(Math.floor(spotCount), spotSources.length));

    for (let i = 0; i < pointBudget; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 1, 2);
      l.name = `interior_light_pool_${i}`;
      pointPool.push(l);
      root.add(l);
    }
    for (let i = 0; i < spotBudget; i++) {
      const l = new THREE.SpotLight(0xffffff, 0, 1, Math.PI / 4, 0.25, 2);
      l.name = `interior_spot_pool_${i}`;
      spotPool.push(l);
      root.add(l, l.target);
    }
    if (hasCamera) update(lastCamera);
  };

  rebuildPool(pointSize, spotSize);

  return {
    sourceCount: pointSources.length,
    spotSourceCount: spotSources.length,
    get pointBudget() {
      return pointBudget;
    },
    get spotBudget() {
      return spotBudget;
    },
    update,
    setBudget: rebuildPool,
  };
}
