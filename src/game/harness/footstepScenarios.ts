import type { CityConfig, Vec3 } from '../data/types';
import { resolveCityPlacementVec3 } from '../data/sites';
import { FootstepTracker, Footsteps, FOOT_SURFACES, footSurfaceAt, gaitFor, heardAt, localWalker, peerWalker, type FootSurface } from '../audio/footsteps';
import { finishStep } from '../audio/footstepCharacter';
import { stridePhase } from '../render/crewPose';
import { createEmptyPlayerInput } from '../sim/botAI';
import { getContainingInteriorBuilding, querySupportSurface } from '../sim/math';
import { TICK_DT, type AgentHarness, type HoldInput } from './agentHarness';

/** Footstep scenarios (#593): steps on the walk cycle, per gait, on the right surface, and friends heard nearby */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

interface Heard { t: number; sfx: string; volume: number; phase: number; pan: number }

/** Plays the real sim tick by tick and records what the footstep player would play */
function listen(h: AgentHarness) {
  const feet = new Footsteps(h.sim.city);
  const heard: Heard[] = [];
  let t = 0;
  const tick = () => {
    const me = h.sim.getLocalAgent();
    feet.update([localWalker(me, Boolean(h.sim.rideAlong.ride))], me.pos, (sfx, volume, pan = 0) => heard.push({ t, sfx, volume, pan, phase: stridePhase(me.walkPhase) }));
    t += TICK_DT;
  };
  return {
    heard,
    hold(input: HoldInput, sec: number) {
      for (let i = 0; i < Math.round(sec / TICK_DT); i++) {
        h.hold(input, TICK_DT);
        tick();
      }
    },
    jump() {
      h.sim.step({ ...createEmptyPlayerInput(), throttle: 1, jump: true }, TICK_DT);
      tick();
    },
  };
}

/** On foot, at the middle of a city exit bridge's deck, facing along it: a long clear walk on the road surface */
function onBridge(h: AgentHarness): void {
  if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
  const br = h.sim.city.bridges.find((b) => b.kind === 'city_exit')!;
  const alongX = br.lengthX >= br.widthZ;
  const start = alongX ? { x: br.x - br.lengthX * 0.3, z: br.z } : { x: br.x, z: br.z - br.widthZ * 0.3 };
  h.cheatTeleport(start.x, start.z, br.topY, alongX ? Math.PI / 2 : 0);
  h.wait(0.5);
}

const steps = (heard: Heard[]) => heard.filter((e) => e.sfx.startsWith('step_'));

/** Steps a second, as walkPhase (2.2 a metre, agentPhysics.ts) and the drawn stride (crewPose.ts) give it */
const expectedRate = (speed: number) => (speed * 2.2 * stridePhase(1)) / Math.PI;

function checkGait(h: AgentHarness, input: HoldInput, gait: 'walk' | 'sprint', speed: number): void {
  onBridge(h);
  const ear = listen(h);
  ear.hold(input, 0.6); // up to speed
  ear.heard.length = 0;
  ear.hold(input, 3);
  const got = steps(ear.heard);
  const want = expectedRate(speed) * 3;
  expect(Math.abs(got.length - want) <= 1.5, `${gait}: ${got.length} steps in 3 s, the walk cycle makes ${want.toFixed(1)}`);
  expect(got.every((e, i) => e.sfx.startsWith(`step_pavement_${gait}_`) && (i === 0 || e.sfx !== got[i - 1].sfx)), `${gait} on the bridge deck should be step_pavement_${gait}, left and right in turn: ${[...new Set(got.map((e) => e.sfx))].join(', ')}`);
  expect(got.every((e) => (e.sfx.endsWith('_left') ? e.pan < 0 : e.pan > 0)), `${gait}: the left foot should be heard on the left, the right on the right`);
  const gaps = got.slice(1).map((e, i) => e.t - got[i].t);
  const even = 1 / expectedRate(speed);
  expect(gaps.every((g) => Math.abs(g - even) < 0.03), `${gait}: steps should come every ${even.toFixed(3)} s, got ${gaps.map((g) => g.toFixed(3)).join(' ')}`);
  // on the foot coming down: the drawn legs at their widest, sin(stride) at +-1, within one tick's travel
  const tickTravel = speed * 2.2 * stridePhase(1) * TICK_DT;
  for (const e of got) {
    const past = (((e.phase - Math.PI / 2) % Math.PI) + Math.PI) % Math.PI;
    expect(past <= tickTravel + 1e-6, `${gait}: a step played ${past.toFixed(3)} rad after the foot came down (one tick is ${tickTravel.toFixed(3)})`);
  }
}

/** A point on deck `id` with nothing else over it (lawns wrap houses) */
function onDeck(city: CityConfig, id: string): Vec3 {
  const d = city.decks.find((k) => k.id === id);
  expect(d, `the map should have a deck ${id}`);
  for (let fx = -0.4; fx <= 0.4; fx += 0.1) for (let fz = -0.4; fz <= 0.4; fz += 0.1) {
    const p = { x: d.x + fx * d.width, y: d.topY, z: d.z + fz * d.depth };
    if (querySupportSurface(city, p.x, p.z, p.y).surfaceId === id && !getContainingInteriorBuilding(city, p)) return p;
  }
  throw new Error(`no open point on ${id}`);
}

function inside(city: CityConfig, id: string): Vec3 {
  const b = city.buildings.find((k) => k.id === id);
  expect(b?.interior, `the map should have a building ${id} with an interior`);
  return { x: b.x, y: b.baseY, z: b.z };
}

export const footstepScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'footsteps: walking steps land on the walk cycle, about 2.6 a second, evenly',
    run: (h) => checkGait(h, { throttle: 1 }, 'walk', 5.4),
  },
  {
    name: 'footsteps: sprinting steps come faster, about 4 a second, as sprint steps',
    run: (h) => checkGait(h, { throttle: 1, sprint: true }, 'sprint', 8.6),
  },
  {
    name: 'footsteps: no steps standing still or driving, and a jump lands with one thump',
    run: (h) => {
      // the player starts at the wheel
      expect(h.sim.getLocalAgent().vehicleId, 'the player should start in a car');
      const driving = listen(h);
      driving.hold({ throttle: 1 }, 2);
      expect(driving.heard.length === 0, `driving should make no footsteps: ${driving.heard.map((e) => e.sfx).join(', ')}`);
      onBridge(h);
      const ear = listen(h);
      ear.hold({}, 2);
      expect(ear.heard.length === 0, `standing should make no footsteps: ${ear.heard.map((e) => e.sfx).join(', ')}`);
      ear.hold({ throttle: 1 }, 1);
      const before = ear.heard.length;
      ear.jump();
      ear.hold({ throttle: 1 }, 1.2);
      const after = ear.heard.slice(before);
      const lands = after.filter((e) => e.sfx === 'land_pavement');
      expect(lands.length === 1, `one landing thump after the jump, got: ${after.map((e) => e.sfx).join(', ')}`);
      const landT = lands[0].t;
      expect(!after.some((e) => e.sfx.startsWith('step_') && e.t < landT), 'no steps in the air');
      const next = after.find((e) => e.sfx.startsWith('step_') && e.t > landT);
      expect(next, 'the walk should carry on after the landing');
      // the landing is a footfall: the next step comes a good part of a stride later, not as a double hit
      expect(next.t - landT >= 0.95 / expectedRate(5.4), `the first step came ${(next.t - landT).toFixed(3)} s after the landing`);
    },
  },
  {
    name: 'footsteps: the surface comes from what the player stands on',
    run: (h) => {
      const city = h.sim.city;
      const service = city.bridges.find((b) => b.kind === 'service')!;
      const exit = city.bridges.find((b) => b.kind === 'city_exit')!;
      const want: [string, Vec3, FootSurface][] = [
        ['a city exit bridge (road deck)', { x: exit.x, y: exit.topY, z: exit.z }, 'pavement'],
        ['the scaffolding service bridge', { x: service.x, y: service.topY, z: service.z }, 'metal'],
        ['a sidewalk', onDeck(city, 'exchange_walk_0_0_n'), 'pavement'],
        ['the Marsh Point boardwalk', onDeck(city, 'marsh_boathouse_boardwalk'), 'boardwalk'],
        ["Smugglers' Cay dock", onDeck(city, 'smugglers_cay_dock'), 'boardwalk'],
        ['the container crane catwalk', onDeck(city, 'port_crane_catwalk'), 'metal'],
        ['a front lawn in Alder Point', onDeck(city, 'alder_house_1_lawn'), 'grass'],
        ['the pawn shop floor', inside(city, 'bldg_front_pawn'), 'wood'],
        ["the fence's back room (Site bldg_fence)", resolveCityPlacementVec3(city, 'fence'), 'wood'],
        ['the bank counter (Site)', resolveCityPlacementVec3(city, 'bank_counter'), 'tile'],
        ['the east freight store (concrete)', inside(city, 'bldg_east_freight'), 'pavement'],
        ['the bathhouse (checkered tiles)', inside(city, 'tideline_bathhouse'), 'tile'],
        ['a house in Alder Point (boards)', inside(city, 'alder_house_2'), 'wood'],
        ['a home for sale in Alder Point (a garage floor)', inside(city, 'alder_house_1'), 'pavement'],
        ['the bait shop at the docks (boards)', inside(city, 'docks_bait'), 'wood'],
        ['the docks diner (tiles)', inside(city, 'docks_diner'), 'tile'],
        ['the police precinct', inside(city, 'bldg_police_hq'), 'tile'],
        ['a hideout garage bay', inside(city, 'bldg_hideout_bay1'), 'pavement'],
        ['a private hangar', inside(city, 'private_hangar_1'), 'metal'],
      ];
      const stairs = city.ramps.find((r) => r.stairs && r.id.includes('escape'));
      if (stairs) want.push(['a fire escape stair', { x: stairs.x, y: (stairs.baseY + stairs.topY) / 2, z: stairs.z }, 'metal']);
      const tunnel = city.tunnels![0], floor = tunnel.floors[0];
      want.push(['a tunnel floor (sandy earth)', { x: floor.x, y: floor.y, z: floor.z }, 'sand']);
      const steps = tunnel.ramps.find((r) => r.stairs)!;
      want.push(['the concrete steps down to the tunnels', { x: steps.x, y: (steps.baseY + steps.topY) / 2, z: steps.z }, 'pavement']);
      for (const natural of city.districts.filter((d) => d.naturalGround)) {
        const mid = { x: (natural.minX + natural.maxX) / 2, z: (natural.minZ + natural.maxZ) / 2 };
        const g = querySupportSurface(city, mid.x, mid.z, 50);
        if (!g.isWater && g.surfaceId === 'ground') want.push([natural.name, { x: mid.x, y: g.y, z: mid.z }, natural.sand ? 'sand' : 'grass']);
      }
      const wrong = want.filter(([, p, s]) => footSurfaceAt(city, p) !== s).map(([what, p, s]) => `${what}: ${footSurfaceAt(city, p)}, want ${s}`);
      expect(wrong.length === 0, `wrong surfaces:\n  ${wrong.join('\n  ')}`);
    },
  },
  {
    name: 'footsteps: every step is finished differently, equally loud, and dies away on its own',
    run: () => {
      // a plain knock stands in for a recording
      const sr = 48000, knock = Float32Array.from({ length: 0.2 * sr }, (_, i) => Math.sin((2 * Math.PI * 420 * i) / sr) * Math.exp(-i / (0.012 * sr)));
      const loudest = (x: Float32Array) => { // 100 ms
        const n = 0.1 * sr;
        let sum = 0, top = 0;
        for (let i = 0; i < x.length; i++) {
          sum += x[i] ** 2 - (i >= n ? x[i - n] ** 2 : 0);
          top = Math.max(top, sum);
        }
        return 10 * Math.log10(top / n);
      };
      for (const surface of FOOT_SURFACES) {
        const made = [0, 1, 2, 3].map((v) => finishStep(surface, knock, sr, v, v));
        const again = finishStep(surface, knock, sr, 1, 1);
        expect(again.length === made[1].length && again.every((s, i) => s === made[1][i]), `${surface}: the same step should come out the same every time`);
        made.forEach((x, v) => {
          expect(x.every((s) => Number.isFinite(s) && Math.abs(s) < 4), `${surface} ${v}: a broken sample`);
          expect(made.every((y, k) => k === v || y.length !== x.length || y.some((s, i) => Math.abs(s - x[i]) > 0.01)), `${surface}: variations ${v} and another are the same`);
          expect(Math.abs(loudest(x) + 17) < 6, `${surface} ${v}: ${loudest(x).toFixed(1)} dB, all steps should be near -17`);
          expect(Math.abs(x[x.length - 1]) < 0.001, `${surface} ${v}: stops dead at ${x[x.length - 1]}`);
        });
      }
    },
  },
  {
    name: 'footsteps: gaits and a slow walk follow speed; a friend is heard close by and not far away',
    run: (h) => {
      expect(gaitFor(5.4 * 0.55) === 'slow' && gaitFor(5.4) === 'walk' && gaitFor(5.4 * 0.78) === 'walk' && gaitFor(8.6) === 'sprint', 'gait thresholds');
      // the slow walk (aiming) through the tracker, at the cycle agentPhysics.ts runs
      const tracker = new FootstepTracker();
      let phase = 0, n = 0;
      const speed = 5.4 * 0.55;
      for (let i = 0; i < 600; i++) {
        phase += speed * TICK_DT * 2.2;
        for (const e of tracker.update({ walkPhase: phase, speed, onFoot: true, grounded: true })) if (e.kind === 'step' && e.gait === 'slow') n++;
      }
      expect(Math.abs(n - expectedRate(speed) * 10) <= 1.5, `slow walk: ${n} steps in 10 s, want ${(expectedRate(speed) * 10).toFixed(1)}`);
      // friends: walk cycle from their smoothed motion, heard by distance from the ear; silent at the wheel
      const city = h.sim.city;
      const exit = city.bridges.find((b) => b.kind === 'city_exit')!;
      const ear = { x: exit.x, y: exit.topY, z: exit.z };
      const feet = new Footsteps(city);
      const heard = new Map<string, number[]>();
      const motion = (dx: number) => ({ pos: { x: ear.x + dx, y: ear.y, z: ear.z }, walkPhase: 0, smoothedSpeed: 5.4 });
      const near = motion(4), far = motion(45), driving = motion(3);
      for (let i = 0; i < 180; i++) {
        for (const m of [near, far, driving]) m.walkPhase += TICK_DT * m.smoothedSpeed * 2.2; // remotePeerState.ts, as agentPhysics.ts
        feet.update([
          peerWalker({ peerId: 'near', inVehicle: false }, near),
          peerWalker({ peerId: 'far', inVehicle: false }, far),
          peerWalker({ peerId: 'driving', inVehicle: true }, driving),
        ], ear, (sfx, volume) => {
          const who = volume === heardAt(4) ? 'near' : 'other';
          heard.set(who, [...(heard.get(who) ?? []), volume]);
          expect(sfx.startsWith('step_pavement_walk_'), `a friend walking on the bridge: ${sfx}`);
        });
      }
      expect((heard.get('near')?.length ?? 0) >= 5, `a friend 4 m away should be heard: ${heard.get('near')?.length ?? 0} steps`);
      expect(!heard.has('other'), `a friend 45 m away or at the wheel should not be heard: ${heard.get('other')?.length} steps`);
      expect(heardAt(4) > 0.2 && heardAt(4) < 0.5 && heardAt(15) < heardAt(4) / 2, `falloff: ${heardAt(4).toFixed(2)} at 4 m, ${heardAt(15).toFixed(2)} at 15 m`);
    },
  },
];
