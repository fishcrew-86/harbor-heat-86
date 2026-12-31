import type { AgentState, BuildingDef, CityConfig, RampBuild, Vec3 } from '../data/types';
import { getContainingInteriorBuilding, querySupportSurface } from '../sim/math';
import { tunnelSupport } from '../sim/belowGround';
import { walkInOf } from '../data/walkIns';
import { stridePhase } from '../render/crewPose';
import type { FloorPattern } from '../render/roomPatterns';
import { roomFloor } from '../render/walkInStyles';

/**
 * Footsteps (#593): when a walker's feet come down, what they come down on, and how loud that is where you stand.
 * Pure logic, so the harness can check it; footstepSounds.ts holds the sounds and index.ts plays them.
 *
 * A step lands where the drawn legs are spread widest: `sin(stridePhase(walkPhase))` at +1 or -1 (the body is at the
 * bottom of its bob there too, see crewPose.ts). So steps follow the walk cycle the player sees, at about 2.6 a
 * second in a walk and 4 in a sprint.
 */

export type FootSurface = 'pavement' | 'wood' | 'boardwalk' | 'tile' | 'metal' | 'grass' | 'sand';
export type Foot = 'left' | 'right';
export type Gait = 'slow' | 'walk' | 'sprint';
export const FOOT_SURFACES: readonly FootSurface[] = ['pavement', 'wood', 'boardwalk', 'tile', 'metal', 'grass', 'sand'];
export const FEET: readonly Foot[] = ['left', 'right'];
export const GAITS: readonly Gait[] = ['slow', 'walk', 'sprint'];

/** On-foot speeds (m/s) are 5.4 walking and 8.6 sprinting; aiming walks at about 3, a bulk load at about 4.2 */
export const gaitFor = (speed: number): Gait => (speed < 3.8 ? 'slow' : speed < 7.2 ? 'walk' : 'sprint');

/** Below this (m/s) the legs stand still (agentPhysics.ts stops the walk cycle at 0.3) */
const STILL = 0.3;
/** A fall (m/s downward at touchdown) under this is a kerb or a stair, not a landing: a jump lands at about 7 */
const LAND_FROM = 3.5;

export type FootEvent =
  | { kind: 'step'; foot: Foot; gait: Gait }
  | { kind: 'land'; strength: number };

/** What the tracker needs from a walker each frame */
export interface FootState {
  walkPhase: number;
  /** Horizontal speed (m/s) */
  speed: number;
  /** On their feet: not driving, riding, dead or gone */
  onFoot: boolean;
  /** Missing for walkers whose height is not known (friends): they never land */
  grounded?: boolean;
  velY?: number;
}

/** The step a walk phase has reached: a new one each half stride */
const stepIndex = (walkPhase: number): number => Math.floor((stridePhase(walkPhase) - Math.PI / 2) / Math.PI);

/** Turns one walker's walk cycle into steps and landings, each once */
export class FootstepTracker {
  private step: number | null = null;
  private fall = 0;
  private airborne = false;
  /** After a landing the next step waits a whole half stride, as if the landing were the last step; sooner, it flams with the thump */
  private quietUntil = -Infinity;

  update(s: FootState): FootEvent[] {
    if (!s.onFoot) {
      this.step = null;
      this.airborne = false;
      return [];
    }
    const index = stepIndex(s.walkPhase);
    const events: FootEvent[] = [];
    if (s.grounded === false) {
      this.airborne = true;
      this.fall = Math.max(this.fall, -(s.velY ?? 0));
    } else if (this.airborne) {
      if (this.fall >= LAND_FROM) {
        events.push({ kind: 'land', strength: Math.min(1, 0.6 + (this.fall - LAND_FROM) / 10) });
        this.quietUntil = stridePhase(s.walkPhase) + Math.PI;
      }
      this.airborne = false;
      this.fall = 0;
      this.step = index; // the landing is the step: the walk picks up from here
    }
    if (this.step === null) this.step = index;
    // a teleport or a long hitch must not fire a burst of steps
    const settled = stridePhase(s.walkPhase) >= this.quietUntil;
    if (index !== this.step && settled && s.speed > STILL && !this.airborne && events.length === 0 && Math.abs(index - this.step) < 4) {
      events.push({ kind: 'step', foot: index % 2 === 0 ? 'right' : 'left', gait: gaitFor(s.speed) });
    }
    this.step = index;
    return events;
  }
}

// ---------------------------------------------------------------- surfaces

/** What the drawn floors of the walk-in rooms are made of. Carpet is laid on boards: dull, like wood */
const PATTERN_FLOOR: Record<FloorPattern, FootSurface> = {
  boards: 'wood', parquet: 'wood', blocks: 'wood', carpet: 'wood', rings: 'wood',
  checker: 'tile', terrazzo: 'tile', cabochon: 'tile', concrete: 'pavement',
};

/** Quick stops with a floor of boards (their `shell` in render/*ShopInteriors.ts); the others have tiles */
const BOARD_SHOPS = new Set(['docks_bait', 'docks_liquor', 'old_town_pawn', 'marsh_bait']);

/** The floor inside a building, from what the building is (its interior's dressing and role) */
export function interiorFloor(b: BuildingDef): FootSurface {
  const i = b.interior;
  if (!i) return 'pavement';
  if (i.role === 'hangar') return 'metal';
  if (i.role === 'hideout') return 'pavement'; // a garage's concrete, in the Alder Point homes too
  if (BOARD_SHOPS.has(b.id)) return 'wood';
  const walkIn = walkInOf(b.id);
  if (walkIn) return PATTERN_FLOOR[roomFloor(b.id, walkIn.look.kind).pattern];
  switch (i.dressing) {
    case 'armored_depot':
    case 'evidence_lockup':
      return 'pavement';
    case 'walk_in':
    case 'fence':
    case 'tower_top':
    case 'credit_tower_top':
      return 'wood';
    default:
      return 'tile'; // shop linoleum, the bank, casino, galleries, towers, city hall, police, prison, lab, laundromat
  }
}

/** What a raised deck is made of, from its name: docks and boardwalks are planks, catwalks and fire escapes steel */
function deckSurface(id: string): FootSurface | 'interior' {
  if (/_lawn$|_green$/.test(id)) return 'grass';
  if (/dock|boardwalk|slip_\d|promenade|harbor_walk|harbor_link/.test(id)) return 'boardwalk';
  if (/catwalk|escape|stair|works_landing|canopy|walkover|foundry_link|guard_tower/.test(id)) return 'metal';
  if (/upper|mezzanine|balcony|gallery|manager|wing/.test(id)) return 'interior';
  return 'pavement'; // sidewalks, parking decks, aprons, roofs and terraces
}

/** The makeshift ramps, by what they are knocked together from (render/makeshiftRamps.ts) */
const BUILD_SURFACE: Record<RampBuild, FootSurface> = {
  plywood: 'boardwalk', planks: 'boardwalk', drain: 'pavement', slabs: 'pavement', dirt: 'grass',
  plates: 'metal', dumpster: 'metal', trestle: 'metal', containers: 'metal', hauler: 'metal',
};

/** What a walker at `pos` stands on, from the map's support surfaces (the same ones the walk physics stands on) */
export function footSurfaceAt(city: CityConfig, pos: Vec3): FootSurface {
  const hit = querySupportSurface(city, pos.x, pos.z, pos.y);
  const inside = getContainingInteriorBuilding(city, pos);
  const tunnel = city.tunnels && tunnelSupport(city.tunnels, pos.x, pos.z, pos.y, 0);
  if (tunnel) return tunnel.ramp?.stairs ? 'pavement' : 'sand'; // sandy earth all the way down, concrete steps
  const indoors = (): FootSurface => (inside ? interiorFloor(inside) : 'tile');
  if (hit.ramp) {
    if (hit.ramp.stairs) return inside ? indoors() : 'metal'; // a grand stair indoors, a steel stair outside
    return hit.ramp.build ? BUILD_SURFACE[hit.ramp.build] : 'pavement';
  }
  const bridge = city.bridges.find((b) => b.id === hit.surfaceId);
  if (bridge) return bridge.kind === 'service' ? 'metal' : 'pavement'; // the exit bridges carry the road
  const deck = city.decks.find((d) => d.id === hit.surfaceId);
  if (deck) {
    const s = deckSurface(deck.id);
    return s === 'interior' || (inside && (s === 'grass' || s === 'pavement')) ? indoors() : s; // a lawn or a slab runs on under the house
  }
  if (inside) return indoors();
  if (hit.surfaceId === 'ground') {
    const natural = city.districts.find((d) => d.naturalGround && pos.x >= d.minX && pos.x <= d.maxX && pos.z >= d.minZ && pos.z <= d.maxZ);
    if (natural) return natural.sand ? 'sand' : 'grass';
  }
  return 'pavement';
}

// ---------------------------------------------------------------- what is heard

/** A friend's steps right beside you, against your own at 1: someone else's feet, not a second pair of yours (#755) */
export const FRIEND_LEVEL = 0.45;
/** How loud a friend's steps are `d` metres from the ear: FRIEND_LEVEL beside you, about a tenth of that at 15 m, nothing past 30 m */
export const heardAt = (d: number): number => (FRIEND_LEVEL * Math.max(0, 1 - d / 30)) / (1 + (d / 7) ** 2);

export const stepSfx = (surface: FootSurface, gait: Gait, foot: Foot): string => `step_${surface}_${gait}_${foot}`;
/** Your own feet are just to either side of you */
export const footPan = (foot: Foot): number => (foot === 'left' ? -0.15 : 0.15);
/** A landing carries its surface: steel rings, planks boom, grass gives */
export const landSfx = (surface: FootSurface): string => `land_${surface}`;

export interface Walker extends FootState {
  id: string;
  pos: Vec3;
  /** The player at this screen: heard at full level wherever the camera is */
  local?: boolean;
}

/** Everyone's steps for one frame: the local player at full level, friends faded by distance from the ear */
export class Footsteps {
  private readonly trackers = new Map<string, FootstepTracker>();

  constructor(private readonly city: CityConfig) {}

  update(walkers: readonly Walker[], ear: Vec3, play: (sfx: string, volume: number, pan?: number) => void): void {
    const here = new Set(walkers.map((w) => w.id));
    for (const id of this.trackers.keys()) if (!here.has(id)) this.trackers.delete(id);
    for (const w of walkers) {
      let tracker = this.trackers.get(w.id);
      if (!tracker) this.trackers.set(w.id, (tracker = new FootstepTracker()));
      const volume = w.local ? 1 : heardAt(Math.hypot(w.pos.x - ear.x, w.pos.y - ear.y, w.pos.z - ear.z));
      const events = tracker.update(w);
      if (!events.length || volume <= 0.01) continue;
      const surface = footSurfaceAt(this.city, w.pos);
      for (const e of events) {
        if (e.kind === 'step') play(stepSfx(surface, e.gait, e.foot), volume, w.local ? footPan(e.foot) : 0);
        else play(landSfx(surface), volume * e.strength);
      }
    }
  }
}

/** The local player as a walker: silent at the wheel, as a passenger (`riding`) and when down */
export const localWalker = (a: AgentState, riding: boolean): Walker => ({
  id: a.id, local: true, pos: a.pos, walkPhase: a.walkPhase, speed: Math.hypot(a.vel.x, a.vel.z),
  onFoot: a.alive && !a.vehicleId && !riding, grounded: a.grounded ?? true, velY: a.vel.y,
});

/** A friend as a walker, from their packet and the smoothed motion their crew model is drawn with */
export const peerWalker = (p: { peerId: string; inVehicle: boolean; riding?: unknown },
  m: { pos: Vec3; walkPhase: number; smoothedSpeed: number }): Walker => ({
  id: p.peerId, pos: m.pos, walkPhase: m.walkPhase, speed: m.smoothedSpeed, onFoot: !p.inVehicle && !p.riding,
});
