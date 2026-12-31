import { CCTV } from '../data/securityCameras';
import { GUNS } from '../data/gunConfig';
import type { Vec3 } from '../data/types';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { onBeat } from '../sim/cctvBeat';
import type { SecurityCamera } from '../sim/securityCameras';
import type { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';

/** Watched cameras in the Big Scores (#801) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const CASINO = 'bldg_pierlight_casino', DEPOT = 'bldg_armored_depot', LOCKUP = 'bldg_evidence_lockup', GALLERY = 'bldg_art_gallery';
const OPEN_FLOOR = `${CASINO}:camera_floor`, DOCK = `${DEPOT}:camera_dock`;

function visitor(h: AgentHarness, masked = false, /** Keep the guards on their rounds: they are left out of tests about something else */ guards = false) {
  const { sim } = h, cams = sim.cameras, me = sim.getLocalAgent(), car = sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0, vel: { x: 0, y: 0, z: 0 } });
  me.vehicleId = null;
  if (!guards) for (const n of cams.networks) n.posts.length = 0;
  me.masked = masked;
  for (const a of sim.agents) if (a.isPolice) a.alive = false;
  sim.agents = sim.agents.filter((a) => !a.isPolice);
  const cam = (id: string): SecurityCamera => cams.networks.flatMap((n) => n.cameras).find((c) => c.id === id)!;
  const net = (id: string) => cams.networks.find((n) => n.siteId === id)!;
  const stand = (at: Vec3, y: number, look?: Vec3) => {
    h.cheatTeleport(at.x, at.z, y, look ? Math.atan2(look.x - at.x, look.z - at.z) : 0);
    h.wait(0.05);
  };
  /** `far` metres out in front of a camera, looking at it */
  const before = (id: string, far: number, floor = 0) => {
    const c = cam(id);
    stand(c.pos, floor); // where it points today is settled as you arrive
    stand({ x: c.pos.x + Math.sin(c.yaw) * far, y: floor, z: c.pos.z + Math.cos(c.yaw) * far }, floor, c.pos);
    return c;
  };
  /** Moves the day on until this building's feeds meet here */
  const hubAt = (siteId: string, where: 'security_office' | 'back_entry') => {
    stand({ x: 0, y: 0, z: 0 }, 0);
    for (let i = 0; i < 40; i++) {
      cams.reset();
      if (cams.hub(siteId) === where) return;
      sim.townClock.day++;
    }
    throw new Error(`the feeds of ${siteId} never meet at ${where}`);
  };
  const hold = (sec: number) => { h.press('interact'); h.hold({ interact: true }, sec); };
  const gun = () => {
    const item = createItem('sidearm', me.pos);
    item.ammo = GUNS.sidearm.magazine;
    sim.items.push(item);
    me.slots = [null, null, null];
    giveItemToAgent(me, item);
    me.activeSlot = me.slots.indexOf(item.id);
  };
  /** Town time goes by without simulating every second of it; in steps, as a jump means joining another town */
  const pass = (sec: number) => {
    for (let left = sec; left > 0; left -= 5) {
      sim.townClock.timeSec += Math.min(5, left);
      h.wait(0.05);
    }
  };
  const prompt = () => h.observe().prompt ?? '';
  const zones = () => sim.perception.zones.length;
  return { sim, cams, me, cam, net, stand, before, hubAt, hold, gun, pass, prompt, zones };
}

export const securityCameraScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'cameras (#801): every camera of the Depot, Casino and Lockup looks into the open, and the Gallery has a network too',
    run: (h) => {
      const v = visitor(h);
      expect(v.cams.networks.length === 4, `networks: ${v.cams.networks.map((n) => n.siteId)}`);
      for (const siteId of [DEPOT, CASINO, LOCKUP]) for (const c of v.net(siteId).cameras) {
        let seen = 0;
        for (let a = -30; a <= 30; a += 10) for (let r = 2; r <= 8; r++) {
          const yaw = c.yaw + a * Math.PI / 180;
          if (v.cams.sees(c, { x: c.pos.x + Math.sin(yaw) * r, y: c.pos.y - 2, z: c.pos.z + Math.cos(yaw) * r })) seen++;
        }
        expect(seen >= 8, `${c.id} sees only ${seen} of 49 spots`);
      }
    },
  },
  {
    name: 'cameras (#801): a mask in view for 2.5 s calls the police, a face or a glimpse does not',
    run: (h) => {
      const v = visitor(h);
      const c = v.before(OPEN_FLOOR, 2.6);
      h.wait(4);
      expect(v.cams.level(c) === 0 && !v.zones(), 'nobody minds a face');
      v.me.masked = true;
      h.wait(1.5);
      expect(v.cams.level(c) > 0.5 && !v.zones(), `it should be filling: ${v.cams.level(c)}`);
      expect(h.observe().events.some((e) => e.includes('camera sees your mask')), 'and say so');
      v.stand({ x: c.pos.x - Math.sin(c.yaw) * 30, y: 0, z: c.pos.z - Math.cos(c.yaw) * 30 }, 0);
      h.wait(CCTV.drainSec + 0.5);
      expect(v.cams.level(c) === 0 && !v.zones(), 'out of view it forgets');
      v.before(OPEN_FLOOR, 2.6);
      h.wait(CCTV.fillSec + 0.3);
      expect(v.cams.calledIn(CASINO) && v.zones() === 1, 'then the police search the place');
      expect(v.sim.career.heat === 0, 'a camera opens a search and gives no Heat of its own');
      v.pass(CCTV.callAgainSec - 5);
      expect(v.sim.perception.zones[0].level === 1, 'one call at a time');
    },
  },
  {
    name: 'cameras (#801): a wall, a side step or its back hides you',
    run: (h) => {
      const v = visitor(h, true), c = v.cam(DOCK);
      const at = (side: number, far: number) => ({ x: c.pos.x + Math.sin(c.yaw + side) * far, y: 1.4, z: c.pos.z + Math.cos(c.yaw + side) * far });
      expect(v.cams.sees(c, at(0, 6)), 'straight ahead');
      expect(!v.cams.sees(c, at(1, 6)) && !v.cams.sees(c, at(Math.PI, 6)), 'not beside or behind it');
      expect(!v.cams.sees(c, at(0, CCTV.range + 1)), 'not far off');
    },
  },
  {
    name: 'cameras (#801): a vault drill is visible only while running at its actual lock',
    run: (h) => {
      const { sim } = h;
      for (const vault of sim.vaults.all) {
        const lock = vault.store.places!.locks.gate;
        const visible = () => sim['heistEvidence'](lock, 1).some(p => p.x === lock.x && p.z === lock.z && p.y === lock.y + 1);
        vault.state.drill = { by: sim.roomSync.peerId, on: 'gate', jammed: false };
        expect(visible(), 'running drill at ' + vault.id);
        vault.state.drill.jammed = true;
        expect(!visible(), 'jammed drill at ' + vault.id);
        vault.state.drill = null;
      }
    },
  },
  {
    name: 'cameras (#801): a drill at work or a guard on the floor is called in as well',
    run: (h) => {
      const v = visitor(h), c = v.before(DOCK, 25);
      const guard = { ...structuredClone(v.me), id: 'test_guard', isLocal: false, isBot: true, pose: 'tied' as const, vehicleId: null, pos: { x: c.pos.x + Math.sin(c.yaw) * 4, y: 0, z: c.pos.z + Math.cos(c.yaw) * 4 } };
      v.sim.agents.push(guard);
      h.wait(CCTV.fillSec + 0.3);
      expect(v.cams.calledIn(DEPOT), 'a tied guard in view should be called in');
      v.sim.agents.splice(v.sim.agents.indexOf(guard), 1);
      const node = v.sim.city.heistNodes.find((n) => n.id === 'heist_armored_depot')!;
      const evidence = () => v.sim['heistEvidence'](v.net(DEPOT).centre, v.net(DEPOT).radius);
      expect(!evidence().length, 'nothing left to see');
      v.sim.activeHeist = { nodeId: node.id, label: node.name, progress: 0, durationSec: 7, jammed: false };
      expect(evidence().length === 1, 'the drill on the vault counts');
      expect(v.net(DEPOT).cameras.some((k) => v.cams.sees(k, evidence()[0])), 'and a camera watches it');
    },
  },
  {
    name: 'cameras (#801): masked, in the blind spot right below it, you can loop one camera for 45 s',
    run: (h) => {
      const v = visitor(h), c = v.before(DOCK, 1.2);
      expect(v.prompt().includes('Mask up to loop'), `without a mask: ${v.prompt()}`);
      v.hold(CCTV.loopHoldSec + 0.2);
      expect(v.cams.status(c) === 'live', 'and it stays live');
      v.me.masked = true;
      v.before(DOCK, 2.2);
      expect(!v.prompt().includes('loop'), `too far out: ${v.prompt()}`);
      v.before(DOCK, 1.2);
      expect(v.prompt().includes('loop this camera'), `prompt: ${v.prompt()}`);
      v.hold(1);
      h.wait(0.1);
      expect(v.cams.status(c) === 'live', 'letting go early does nothing');
      v.hold(CCTV.loopHoldSec + 0.2);
      expect(v.cams.status(c) === 'looped', 'it should be looped');
      expect(v.net(DEPOT).cameras.filter((k) => v.cams.status(k) === 'looped').length === 1, 'only that one');
      v.before(DOCK, 4);
      h.wait(CCTV.fillSec + 1);
      expect(!v.zones() && v.cams.level(c) === 0, 'it sees nothing meanwhile');
      v.pass(CCTV.loopSec);
      h.wait(CCTV.fillSec + 0.5);
      expect(v.zones() === 1, 'then it is live again');
    },
  },
  {
    name: 'cameras (#801): below every camera the game offers the loop, and a vault gets [E] back once it is looped',
    run: (h) => {
      const v = visitor(h, true), bad: string[] = [];
      for (const net of v.cams.networks) {
        for (const c of net.cameras) {
          const floor = c.pos.y > 4.5 && c.pos.y - net.centre.y > 4.5 ? c.pos.y - 3.2 : net.centre.y;
          const offered = Array.from({ length: 48 }, (_, i) => ({ a: (i % 16) * Math.PI / 8, r: [0.6, 1.1, 1.5][Math.floor(i / 16)] })).filter(({ a, r }) => {
            const p = { x: c.pos.x + Math.sin(a) * r, y: floor, z: c.pos.z + Math.cos(a) * r };
            return !net.solids.some((b) => p.x > b.minX - 0.35 && p.x < b.maxX + 0.35 && p.z > b.minZ - 0.35 && p.z < b.maxZ + 0.35 && b.minY < floor + 1.7 && b.maxY > floor + 0.35)
              && v.cams.prompt({ ...v.me, pos: p })?.includes('loop this camera');
          });
          if (offered.length < 2) bad.push(`${c.id}: ${offered.length} places`);
        }
      }
      expect(!bad.length, bad.join('; '));
      v.before(`${DEPOT}:camera_vault_door`, 1.2);
      expect(v.prompt().includes('loop this camera'), `beside the vault: ${v.prompt()}`);
      v.hold(CCTV.loopHoldSec + 0.2);
      expect(v.prompt().includes('Start'), `once looped, the vault: ${v.prompt()}`);
    },
  },
  {
    name: 'cameras (#801): looping fills the ring, and letting go empties it (#869)',
    run: (h) => {
      const v = visitor(h, true);
      v.before(DOCK, 1.2);
      expect(v.sim.holdView() === null, 'no ring before the hold');
      v.hold(CCTV.loopHoldSec / 2);
      const ring = v.sim.holdView();
      expect(ring?.label === 'LOOPING THE CAMERA' && Math.abs(ring.part - 0.5) < 0.06, `half way: ${JSON.stringify(ring)}`);
      expect(v.me.holdingUse, 'both hands are on it');
      h.wait(0.1);
      expect(v.sim.holdView() === null && !v.me.holdingUse, 'letting go should empty it');
      v.hold(CCTV.loopHoldSec + 0.2);
      expect(v.cams.status(v.cam(DOCK)) === 'looped' && v.sim.holdView() === null, 'done: looped, and no ring left');
    },
  },
  {
    name: 'cameras (#801): right below a camera it cannot see your mask, a step further out it can',
    run: (h) => {
      const v = visitor(h, true), c = v.before(DOCK, 1.3);
      h.wait(CCTV.fillSec + 2);
      expect(v.cams.level(c) === 0 && !v.zones(), 'hidden below it');
      v.before(DOCK, 2.4);
      h.wait(1);
      expect(v.cams.level(c) > 0.3, `out in its light: ${v.cams.level(c)}`);
    },
  },
  {
    name: 'cameras (#801): each camera points another way on other days, always at its room, with room to stand below it',
    run: (h) => {
      const v = visitor(h), ways = new Map<string, Set<number>>(), bad: string[] = [];
      for (let day = 0; day < 24; day++) {
        v.sim.townClock.day++;
        v.cams.reset();
        for (const net of v.cams.networks) {
          v.stand({ x: net.centre.x, y: 0, z: net.centre.z }, 0);
          for (const c of net.cameras) {
            const seen = ways.get(c.id) ?? ways.set(c.id, new Set()).get(c.id)!;
            if (seen.has(c.yaw)) continue;
            seen.add(c.yaw);
            const floor = c.pos.y > 4.5 && c.pos.y - net.centre.y > 4.5 ? c.pos.y - 3.2 : net.centre.y;
            let spots = 0;
            for (let a = 0; a < 16; a++) for (const r of [0.6, 1.1, 1.5]) {
              const p = { x: c.pos.x + Math.sin(a * Math.PI / 8) * r, y: floor, z: c.pos.z + Math.cos(a * Math.PI / 8) * r };
              const free = !net.solids.some((b) => p.x > b.minX - 0.35 && p.x < b.maxX + 0.35 && p.z > b.minZ - 0.35 && p.z < b.maxZ + 0.35 && b.minY < floor + 1.7 && b.maxY > floor + 0.35);
              if (free && v.cams['reaches'](net, { ...v.me, pos: p }, c)) spots++;
            }
            if (spots < 2) bad.push(`${c.id}: ${spots} places to stand below it`);
          }
        }
      }
      expect(!bad.length, [...new Set(bad)].join('; '));
      const still = [...ways].filter(([, s]) => s.size < 2).map(([id]) => id);
      expect(!still.length, `never turn: ${still}`);
      expect([...ways.values()].filter((s) => s.size >= 3).length > ways.size * 0.6, `most should have three ways or more: ${[...ways].map(([id, s]) => `${id} ${s.size}`)}`);
    },
  },
  {
    name: 'cameras (#801): friends in a building see its cameras point the same way, even after midnight',
    run: coop('tabs', (room) => {
      const v = visitor(room.join('a')), w = visitor(room.join('b'));
      room.tick(0.5);
      v.before(DOCK, 4);
      room.tick(0.5);
      v.sim.townClock.day++;
      w.sim.townClock.day = v.sim.townClock.day;
      w.before(DOCK, 5);
      room.tick(0.5);
      for (const c of v.net(DEPOT).cameras) expect(w.cam(c.id).yaw === c.yaw, `${c.id}: ${w.cam(c.id).yaw} against ${c.yaw}`);
    }),
  },
  {
    name: 'cameras (#801): the Gallery and Depot guards walk past cameras without walking through walls',
    run: (h) => {
      const v = visitor(h, false, true);
      for (const net of v.cams.networks) for (let day = 0; day < 6; day++) {
        v.sim.townClock.day++;
        v.cams.reset();
        if (net.siteId === CASINO || net.siteId === LOCKUP) {
          const vault = v.sim.vaults.all.find(j => j.store.def.buildingId === net.siteId);
          expect(!v.cams.beat(net) && vault?.state.crew.some(c => c.role === 'guard'), 'one patrol, supplied by the vault');
          continue;
        }
        const beat = v.cams.beat(net)!, looks = beat.steps.filter((s) => s.look && s.look.y > net.centre.y + 1).length;
        expect(looks >= 1 && beat.sec > 15 && beat.sec < 400, `${net.siteId}: ${looks} cameras in ${beat.sec.toFixed(0)} s`);
        for (let t = 0; t < beat.sec; t += 0.25) {
          const { pos } = onBeat(beat, t), hit = net.solids.find((b) => !b.ceiling && pos.x > b.minX - 0.2 && pos.x < b.maxX + 0.2 && pos.z > b.minZ - 0.2 && pos.z < b.maxZ + 0.2 && b.minY < pos.y + 1.7 && b.maxY > pos.y + 0.35);
          expect(!hit || t < 0.3, `${net.siteId}: inside ${hit?.id} at ${t} s`);
        }
      }
    },
  },
  {
    name: 'cameras (#801): a guard walks over to a broken camera and back without going through a wall',
    run: (h) => {
      const v = visitor(h, false, true);
      let trips = 0, close = 0;
      for (const net of v.cams.networks) {
        if (net.siteId === CASINO || net.siteId === LOCKUP) continue;
        const beat = v.cams.beat(net)!;
        for (let s = 0; s < beat.sec; s += 7) {
          const from = onBeat(beat, s);
          for (const cam of net.cameras.filter((k) => Math.hypot(k.pos.x - from.pos.x, k.pos.z - from.pos.z) < CCTV.guardSight && k.pos.y - from.pos.y < 4.4)) {
            const trip = v.cams['lookInto'](net, from.pos, cam), end = onBeat(trip.way, trip.there).pos;
            trips++;
            if (Math.hypot(end.x - cam.pos.x, end.z - cam.pos.z) < 4) close++;
            for (let t = trip.t; t < trip.way.sec; t += 0.25) {
              const { pos } = onBeat(trip.way, t), hit = net.solids.find((b) => !b.ceiling && pos.x > b.minX - 0.2 && pos.x < b.maxX + 0.2 && pos.z > b.minZ - 0.2 && pos.z < b.maxZ + 0.2 && b.minY < pos.y + 1.7 && b.maxY > pos.y + 0.35);
              expect(!hit, `${cam.id}: inside ${hit?.id} at ${t} s`);
            }
          }
        }
      }
      expect(trips > 20 && close > trips * 0.6, `${close} of ${trips} walks end by the camera`);
    },
  },
  {
    name: 'cameras (#801): a guard who sees a broken camera calls the police once, unless you stop them',
    run: (h) => {
      const v = visitor(h, false, true);
      const net = v.net(DEPOT);
      v.stand({ x: net.centre.x, y: 0, z: net.centre.z + 40 }, 0);
      const guard = () => v.cams.people.find((p) => p.name === 'Security Guard' && Math.hypot(p.pos.x - net.centre.x, p.pos.z - net.centre.z) < 60)!;
      const beat = v.cams.beat(net)!, look = beat.steps.find((s) => s.look && s.look.y > 1)!.look!;
      const c = net.cameras.find((k) => k.pos === look)!;
      expect(guard() && c, 'someone on a round that passes a camera');
      v.pass(beat.sec);
      expect(!v.zones(), 'nothing wrong, nobody called');
      v.cams['set'](`off:${c.id}`, CCTV.repairSec);
      /** Walks the round on, a second of it at a time */
      const until = (cond: () => boolean, sec: number) => {
        for (let t = 0; t < sec && !cond(); t++) { v.sim.townClock.timeSec++; h.wait(0.05); }
        return cond();
      };
      const found = () => v.cams['staff'].get(`${DEPOT}:guard`)!.found !== null;
      expect(until(found, beat.sec + 5), 'they should come across it');
      expect(!v.cams.calledIn(DEPOT), 'with time to stop them');
      const mark = () => v.cams.alerts.find((x) => x.body.name === 'Security Guard')?.label;
      const far = Math.hypot(guard().pos.x - c.pos.x, guard().pos.z - c.pos.z);
      expect(mark() === '?', `first they wonder: ${mark()}`);
      const seen: (string | undefined)[] = [];
      /** Until the mark over their head is `label`, noting every mark on the way */
      const wait = (label: string | undefined, sec: number) => {
        for (let t = 0; t < sec && mark() !== label; t += 0.25) { h.wait(0.25); if (seen.at(-1) !== mark()) seen.push(mark()); }
        return mark() === label;
      };
      expect(wait('!', 14), `then they are sure: ${seen}`);
      const by = Math.hypot(guard().pos.x - c.pos.x, guard().pos.z - c.pos.z);
      expect(by < 4 || by < far - 1, `standing by the camera: ${by.toFixed(1)} m, from ${far.toFixed(1)} m`);
      expect(wait('☎', 2) && !v.cams.calledIn(DEPOT), `then they call, and it can still be stopped: ${seen}`);
      const g = guard();
      v.stand({ x: g.pos.x - Math.sin(g.yaw) * 1.4, y: g.pos.y, z: g.pos.z - Math.cos(g.yaw) * 1.4 }, g.pos.y, g.pos);
      for (const k of net.cameras) if (k !== c) v.cams['set'](`loop:${k.id}`, 30); // this is about the guard, not the cameras
      v.me.masked = true;
      h.wait(0.1);
      v.me.yaw = Math.atan2(g.pos.x - v.me.pos.x, g.pos.z - v.me.pos.z); // a wall may have nudged us
      v.gun();
      h.hold({ aim: true }, 0.4);
      expect(!mark(), `no mark over raised hands: ${mark()}`);
      expect(g.pose === 'handsUp' && v.prompt().includes('tie up the guard'), `${g.pose}: ${v.prompt()}`);
      v.hold(CCTV.tieSec + 0.2);
      expect(guard().pose === 'tied' && !v.cams.blind(DEPOT) && !v.cams.calledIn(DEPOT), 'tied, and the operator still watches');
      v.cams['marks'].delete(`gtied:${DEPOT}`);
      v.me.masked = false;
      v.stand({ x: net.centre.x, y: 0, z: net.centre.z + 40 }, 0);
      expect(until(found, beat.sec * 2), 'back on their round, they come across it again');
      for (let t = 0; t < CCTV.coverSec + CCTV.radioSec + 16 && !v.cams.calledIn(DEPOT); t += 0.25) h.wait(0.25);
      expect(v.cams.calledIn(DEPOT), 'left alone, they call');
      expect(h.observe().events.some((e) => e.includes('about a broken camera')), 'and say what for');
      const calls = v.sim.perception.zones.length;
      v.pass(CCTV.callAgainSec + 5);
      expect(!until(found, beat.sec + 10) && calls === 1, 'but not about the same camera again');
    },
  },
  {
    name: 'cameras (#801): every camera watches its own building, not the wall or the street behind it',
    run: (h) => {
      const v = visitor(h), bad: string[] = [];
      for (const siteId of [CASINO, DEPOT, LOCKUP, GALLERY]) {
        const net = v.net(siteId), b = v.sim.city.buildings.find((q) => q.id === siteId)!;
        const inside = (p: Vec3, by = 0) => Math.abs(p.x - b.x) < b.width / 2 + by && Math.abs(p.z - b.z) < b.depth / 2 + by;
        for (const cam of net.cameras) {
          const rays = { colliders: [...net.walls], vehicles: [], agents: [], ignoreAgentId: null };
          let seen = 0;
          for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) {
            const p = { x: cam.pos.x + x, y: cam.pos.y > 4.5 ? cam.pos.y - 1.9 : 1.3, z: cam.pos.z + z };
            if (inside(p) === inside(cam.pos) && v.cams.sees(cam, p, rays)) seen++;
          }
          const away = Math.sin(cam.yaw) * (b.x - cam.pos.x) + Math.cos(cam.yaw) * (b.z - cam.pos.z) < 0;
          if (seen < 8 || (!inside(cam.pos, 5) && away)) bad.push(`${cam.id} sees ${seen} m2${away ? ', facing away' : ''}`);
        }
      }
      expect(!bad.length, bad.join('; '));
    },
  },
  {
    name: 'cameras (#801): below a camera, a door or something to pick up still gets [E] first',
    run: (h) => {
      const v = visitor(h, true);
      v.before(DOCK, 1.2);
      expect(v.prompt().includes('loop this camera'), `prompt: ${v.prompt()}`);
      const box = createItem('cyber_stash', { ...v.me.pos });
      Object.assign(box, { grounded: true });
      v.sim.items.push(box);
      h.wait(0.05);
      expect(!v.prompt().includes('loop'), `with something at your feet: ${v.prompt()}`);
      h.press('interact');
      expect(v.me.slots.includes(box.id), 'it should be picked up');
      expect(v.prompt().includes('loop this camera'), `and then the camera again: ${v.prompt()}`);
    },
  },
  {
    name: 'cameras (#801): a bullet breaks a camera for good, and the sparks are heard',
    run: (h) => {
      const v = visitor(h, true), c = v.before(DOCK, 5);
      v.gun();
      let heard = 0;
      const notice = v.sim.perception.notice.bind(v.sim.perception);
      v.sim.perception.notice = (kind, pos, doing) => { if (kind === 'glass' && Math.hypot(pos.x - c.pos.x, pos.z - c.pos.z) < 0.1) heard++; notice(kind, pos, doing); };
      v.me.yaw = c.yaw + Math.PI;
      v.me.pitch = Math.atan2(c.pos.y - v.me.pos.y - 1.55, 5);
      h.press('fire');
      expect(v.cams.status(c) === 'broken' && heard === 1, `status ${v.cams.status(c)}, heard ${heard}`);
      v.pass(120);
      expect(v.cams.status(c) === 'broken', 'loops run out, a broken camera stays broken');
    },
  },
  {
    name: 'cameras (#801): the operator goes for the phone, but a gun and a cable tie blind the whole building',
    run: (h) => {
      const v = visitor(h);
      v.hubAt(DEPOT, 'security_office');
      const { desk } = v.net(DEPOT), front = { x: desk.x - Math.sin(desk.yaw) * 1.4, y: desk.y, z: desk.z - Math.cos(desk.yaw) * 1.4 };
      v.stand(front, desk.y, desk);
      expect(v.cams.people.length === 1, 'somebody should be at the desk');
      h.wait(CCTV.phoneSec + 1);
      expect(!v.zones(), 'a visitor without a mask is left alone');
      v.me.masked = true;
      v.gun();
      h.wait(CCTV.phoneSec - 1);
      expect(!v.zones(), 'not yet');
      h.hold({ aim: true }, 0.3);
      const [op] = v.cams.people;
      expect(op.pose === 'handsUp' && v.prompt().includes('tie up the operator'), `pose ${op.pose}, ${v.prompt()}`);
      v.hold(CCTV.tieSec + 0.2);
      expect(v.cams.people[0].pose === 'tied' && v.cams.blind(DEPOT) && !v.cams.blind(CASINO), 'the depot is blind, the casino is not');
      expect(v.net(DEPOT).cameras.every((c) => v.cams.status(c) === 'dead'), 'every camera of it');
      v.before(DOCK, 5);
      h.wait(8);
      expect(!v.zones(), 'nobody calls');
    },
  },
  {
    name: 'cameras (#801): an operator left alone with a masked player calls the police, and one who is shot does not',
    run: (h) => {
      const v = visitor(h, true);
      v.hubAt(DEPOT, 'security_office');
      const { desk } = v.net(DEPOT), front = { x: desk.x - Math.sin(desk.yaw) * 1.4, y: desk.y, z: desk.z - Math.cos(desk.yaw) * 1.4 };
      v.stand(front, desk.y, desk);
      h.wait(CCTV.phoneSec + 0.5);
      expect(v.zones() === 1, 'the call should go out');
      v.hubAt(DEPOT, 'security_office');
      v.stand(front, desk.y, desk);
      expect(v.cams.hurt(v.cams.people[0], 60) === false && !v.cams.blind(DEPOT), 'one hit is not enough');
      expect(v.cams.hurt(v.cams.people[0], 60) === true && v.cams.blind(DEPOT), 'two are');
      expect(v.cams.hurt(v.me, 10) === null, 'it knows its own people');
    },
  },
  {
    name: 'cameras (#801): on other days the feeds run through a relay by the back door, and nobody sits at the desk',
    run: (h) => {
      const v = visitor(h);
      for (const { siteId, relay, desk } of v.cams.networks) {
        v.hubAt(siteId, 'back_entry');
        v.stand({ x: desk.x - Math.sin(desk.yaw), y: desk.y, z: desk.z - Math.cos(desk.yaw) }, desk.y, desk);
        expect(!v.cams.people.some((p) => p.id.endsWith(siteId)) && v.prompt().includes('relay by the back door'), `${siteId} desk: ${v.prompt()}`);
        v.stand({ x: relay.x - Math.sin(relay.yaw), y: relay.y, z: relay.z - Math.cos(relay.yaw) }, relay.y, relay);
        expect(v.prompt().includes('cut the camera feeds'), `${siteId} relay: ${v.prompt()}`);
        v.hold(CCTV.cutHoldSec + 0.2);
        expect(v.cams.blind(siteId), `${siteId} should be blind`);
      }
    },
  },
  {
    name: 'cameras (#801): the relay does not move at midnight while you are there',
    run: (h) => {
      const v = visitor(h);
      v.hubAt(DEPOT, 'back_entry');
      v.before(DOCK, 25);
      for (let i = 0; i < 12; i++) {
        v.sim.townClock.day++;
        h.wait(0.05);
        expect(v.cams.hub(DEPOT) === 'back_entry', `moved on day ${i + 1}`);
      }
    },
  },
];

for (const link of ['tabs', 'server'] as const) securityCameraScenarios.push({
  name: `cameras (#801), co-op over ${link}: a friend's cut, loop and call reach everyone, once`,
  run: coop(link, (room) => {
    const a = room.join('a'), b = room.join('b');
    const v = visitor(a), w = visitor(b);
    room.tick(0.5);
    const c = v.before(DOCK, 1.2), theirs = w.cam(DOCK);
    v.cams['set'](`loop:${c.id}`, 3);
    room.tick(1);
    expect(w.cams.status(theirs) === 'looped', 'the loop should reach the friend');
    expect(Math.abs(w.cams.loopLeft(theirs) - v.cams.loopLeft(c)) < 1.5, `${w.cams.loopLeft(theirs)} s against ${v.cams.loopLeft(c)} s`);
    room.tick(3);
    expect(w.cams.status(theirs) === 'live' && v.cams.status(c) === 'live', 'and end for both, not echo for ever');
    v.cams['set'](`call:${DEPOT}`, CCTV.callAgainSec);
    room.tick(1);
    expect(w.zones() === 1 && v.zones() === 1, `one search each: ${v.zones()} and ${w.zones()}`);
    w.cams['set'](`cut:${DEPOT}`, CCTV.repairSec);
    room.tick(1);
    expect(v.cams.blind(DEPOT), 'the cut should reach the host');
  }),
});
