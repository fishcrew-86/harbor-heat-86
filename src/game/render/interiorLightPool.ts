import * as THREE from 'three';

/**
 * Interior point lights and hangar spotlights, drawn through a fixed pool (#130).
 *
 * three.js evaluates every point and spot light in the scene for every lit pixel, wherever the camera is, so each
 * Big Score interior and hangar made the whole map more expensive to draw. The city's lights become data instead:
 * each frame the pool's lights take the colour, intensity, range and position of the ones within `range` of the
 * camera that matter most: those that light something in view, by how large their glow looks from there. The scene's light count stays bounded by the active graphics preset budget, and no material has
 * to recompile as the player moves.
 *
 * Lights fade out over the last `fade` metres of `range`, and when there are more lights than slots, as they near the
 * first one left out. Only the slot count costs, not the reach, so rooms across a wide street stay lit behind their
 * windows. `root` must sit at the world origin (the pool's lights are placed in its frame at the sources' world
 * positions).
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
  /** Fill the pool for a camera at `camera`. With `view`, lights that reach nothing in it take no slot. */
  update: (camera: THREE.Vector3, view?: THREE.Frustum) => void;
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
  /** Distance in multiples of the light's own reach, more at the edge of the view: the lowest get the slots */
  rank: number;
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
    rank: 0,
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
      rank: 0,
    };
  });

  for (const l of foundPoints) l.removeFromParent();
  for (const l of foundSpots) {
    l.target.removeFromParent();
    l.removeFromParent();
  }

  return { pointSources, spotSources };
}

/** With every slot taken, lights fade over this last share of the way to the first one left out */
const CUT_FADE = 0.35;

export function createInteriorLightPool(
  root: THREE.Object3D,
  pointSize = 12,
  range = 110,
  fade = 30,
  spotSize = 2,
): InteriorLightPool {
  const { pointSources, spotSources } = collectLights(root);
  const rangeSq = range * range;
  /** How far a light's glow has come into view, 0 to 1: it takes its place bit by bit, so turning never makes others jump */
  const inView = (view: THREE.Frustum, pos: THREE.Vector3, reach: number): number => {
    let part = 1;
    for (const plane of view.planes) part = Math.min(part, plane.distanceToPoint(pos) / reach + 1);
    return part;
  };
  /** Lists in `out` what matters from here, sorted if it doesn't all fit, and returns the rank of the first left out */
  const choose = <T extends PointSource>(sources: readonly T[], out: T[], slots: number, camera: THREE.Vector3, view?: THREE.Frustum): number => {
    out.length = 0;
    for (const s of sources) {
      s.d2 = s.pos.distanceToSquared(camera);
      if (s.d2 >= rangeSq) continue;
      const reach = s.distance || range; // three.js: 0 means no limit
      const part = view ? inView(view, s.pos, reach) : 1;
      if (part <= 0) continue;
      s.rank = Math.sqrt(s.d2) / reach / part;
      out.push(s);
    }
    if (out.length <= slots) return Infinity;
    out.sort((a, b) => a.rank - b.rank);
    return out[slots].rank;
  };
  const strength = (s: PointSource, cut: number): number => {
    const k = Math.min(1, fade > 0 ? (range - Math.sqrt(s.d2)) / fade : 1, cut < Infinity ? (cut - s.rank) / (cut * CUT_FADE) : 1);
    return k * k * (3 - 2 * k);
  };

  const pointPool: THREE.PointLight[] = [];
  const spotPool: THREE.SpotLight[] = [];
  let pointBudget = 0;
  let spotBudget = 0;
  let hasCamera = false;
  const lastCamera = new THREE.Vector3();

  const nearPoints: PointSource[] = [];
  const nearSpots: SpotSource[] = [];

  const update = (camera: THREE.Vector3, view?: THREE.Frustum) => {
    lastCamera.copy(camera);
    hasCamera = true;

    const pointCut = choose(pointSources, nearPoints, pointPool.length, camera, view);
    for (let i = 0; i < pointPool.length; i++) {
      const l = pointPool[i];
      const s = nearPoints[i];
      if (!s) {
        l.intensity = 0;
        continue;
      }
      l.position.copy(s.pos);
      l.color.copy(s.color);
      l.intensity = s.intensity * strength(s, pointCut);
      l.distance = s.distance;
      l.decay = s.decay;
    }

    const spotCut = choose(spotSources, nearSpots, spotPool.length, camera, view);
    for (let i = 0; i < spotPool.length; i++) {
      const l = spotPool[i];
      const s = nearSpots[i];
      if (!s) {
        l.intensity = 0;
        continue;
      }
      l.position.copy(s.pos);
      l.target.position.copy(s.targetPos);
      l.target.updateMatrixWorld();
      l.color.copy(s.color);
      l.intensity = s.intensity * strength(s, spotCut);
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
