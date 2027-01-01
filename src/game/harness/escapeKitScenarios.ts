import { validateClientMessage } from '../../../server/validators';
import { blindedBy, cleanKit, HEAL, KIT, smokeBetween, smokeRadius, THROW, Throws, VESTS, type KitKind } from '../sim/escapeKit';
import { HEAT } from '../data/heatRules';
import { canSee } from '../sim/perception';
import { offers } from '../sim/storefront';
import { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';

function expect(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** On foot on open ground */
function afoot() {
  const h = new AgentHarness({ seed: 7 });
  h.press('enter_exit');
  const me = h.sim.getLocalAgent();
  expect(!me.vehicleId, 'should be on foot');
  return { h, sim: h.sim, me, kit: h.sim.kit };
}

/** An officer standing `m` metres in front of you, looking your way */
function officer(h: AgentHarness, m: number) {
  const me = h.sim.getLocalAgent(), cop = h.sim.agents.find((a) => a.isPolice)!;
  Object.assign(cop, { vehicleId: null, alive: true, pos: { x: me.pos.x + Math.sin(me.yaw) * m, y: me.pos.y, z: me.pos.z + Math.cos(me.yaw) * m }, yaw: me.yaw + Math.PI });
  return cop;
}
const sees = (h: AgentHarness, cop: ReturnType<typeof officer>) => canSee(cop, { ...h.sim.getLocalAgent().pos, y: h.sim.getLocalAgent().pos.y + 1.2 }, 12, h.sim.sightWorld());

export const escapeKitScenarios: { name: string; run: () => void }[] = [
  {
    name: 'escape kit (#952): vests, bandages, a medkit, smoke and flashes are on sale from the start, up to what you can carry',
    run: () => {
      const { h, sim, kit } = afoot();
      const row = (id: string) => offers(sim.career, [], false).find((o) => o.product === id)!;
      for (const id of [...Object.keys(VESTS), ...Object.keys(KIT)]) expect(row(id) && !row(id).blocked && !row(id).dirty, `${id} should be on sale: ${JSON.stringify(row(id))}`);
      for (const id of Object.keys(KIT) as KitKind[]) kit[id] = KIT[id].max;
      kit.vest = { kind: 'light_vest', left: 10 };
      for (const id of Object.keys(KIT)) expect(row(id).blocked, `${id}: no more than you can carry`);
      expect(!row('light_vest').blocked && !row('heavy_vest').blocked, 'a worn vest can be replaced');
      // through the shop and the parcel
      delete kit.bandage;
      const own = { remaining: 0, carrier: null, drop: { x: 0, z: 0 }, refill: false, bulky: false, illicit: false, price: 1, dirty: false };
      for (const product of ['bandage', 'heavy_vest'] as const) {
        sim.career.order = { ...own, product, label: product } as never;
        sim['unpackDelivery']();
      }
      expect(kit.bandage === 1 && kit.vest?.kind === 'heavy_vest' && kit.vest.left === VESTS.heavy_vest.holds, `unpacked: ${JSON.stringify(kit)}`);
      h.dispose();
    },
  },
  {
    name: 'escape kit (#952): a vest takes most of each bullet until it gives out, and the heavy one slows you down',
    run: () => {
      const { h, sim, me, kit } = afoot();
      const cop = officer(h, 10);
      const shot = () => { const was = me.health; sim['hurtLocal'](me, 20, cop); return was - me.health; };
      const bare = shot();
      me.health = 100;
      kit.vest = { kind: 'light_vest', left: VESTS.light_vest.holds };
      const first = shot();
      expect(bare === 20 && first < 10, `a bullet of 20: ${bare} bare, ${first} in a vest`);
      let shots = 1;
      while (kit.vest && shots < 30) { me.health = 100; shot(); shots++; }
      expect(shots >= 3 && shots < 8 && !kit.vest, `it gave out after ${shots}`);
      me.health = 100;
      expect(shot() === 20, 'and then it is gone');
      const run = (vest?: 'light_vest' | 'heavy_vest') => {
        me.health = 100;
        if (vest) kit.vest = { kind: vest, left: 50 }; else delete kit.vest;
        h.wait(0.5);
        const from = { ...me.pos };
        h.wait(1, { throttle: 1 });
        const went = Math.hypot(me.pos.x - from.x, me.pos.z - from.z);
        me.pos = from;
        return went;
      };
      const plain = run(), light = run('light_vest'), heavy = run('heavy_vest');
      expect(Math.abs(light - plain) < 0.1 && heavy < plain * 0.92, `in a second: ${plain} bare, ${light} light, ${heavy} heavy`);
    },
  },
  {
    name: 'escape kit (#952): hold [4] and stand still to patch up; letting go, moving off or a hit stops it and uses nothing',
    run: () => {
      const { h, sim, me, kit } = afoot();
      kit.bandage = 2;
      me.health = 30;
      h.wait(HEAL.bandage.sec - 0.5, { heal: true });
      expect(sim.holdView()?.label === 'USING BANDAGE', `the ring: ${JSON.stringify(sim.holdView())}`);
      h.wait(0.2);
      expect(me.health === 30 && kit.bandage === 2, 'let go: nothing used');
      h.wait(1, { heal: true });
      me.health -= 5;
      h.wait(HEAL.bandage.sec - 0.8, { heal: true });
      expect(kit.bandage === 2, 'a hit starts it over');
      h.wait(HEAL.bandage.sec, { heal: true });
      expect(Number(kit.bandage) === 1 && Number(me.health) === 65, `patched up: ${me.health} HP, ${kit.bandage} left`);
      h.wait(0.2);
      h.wait(HEAL.bandage.sec + 0.2, { heal: true });
      expect(!kit.bandage && Number(me.health) === HEAL.bandage.upTo, `a bandage only gets you to ${HEAL.bandage.upTo}: ${me.health}`);
      kit.medkit = 1;
      h.wait(0.2);
      h.wait(HEAL.medkit.sec + 0.2, { heal: true });
      expect(me.health === 100 && !kit.medkit, `a medkit does the rest: ${me.health}`);
      kit.medkit = 1;
      h.wait(0.2);
      h.wait(HEAL.medkit.sec + 0.5, { heal: true });
      expect(kit.medkit === 1, 'in good health it stays in your pocket');
    },
  },
  {
    name: 'escape kit (#952): nothing in it gets you up from a critical injury',
    run: () => {
      const { h, sim, me, kit } = afoot();
      Object.assign(kit, { medkit: 1, smoke: 1 });
      sim.injure(me, 'accident');
      h.wait(HEAL.medkit.sec + 1, { heal: true, throwKit: 'smoke' });
      expect(sim.career.critical && me.health === 0 && kit.medkit === 1 && kit.smoke === 1, 'only a friend can');
    },
  },
  {
    name: 'escape kit (#952): the police helicopter loses you in smoke',
    run: () => {
      const { h, sim, me, kit } = afoot();
      // the outskirts where the game starts are out of its beat
      const road = sim.city.roads.find((q) => q.id === 'road_central_blvd_n')!;
      h.cheatTeleport(road.x + 4, road.z, 0, 0);
      for (const a of sim.agents) if (a.isBot && !a.isFleetDriver) a.alive = false;
      const hunted = () => { me.health = 100; sim.career.heat = HEAT.lockdown; };
      h.cheatHeat(HEAT.lockdown);
      for (let t = 0; t < 30 && !sim.helicopter.spotting; t += 0.1) { hunted(); h.wait(0.1); }
      expect(sim.helicopter.spotting, 'its light should find you in the open');
      kit.smoke = 1;
      h.wait(0.05, { throwKit: 'smoke' });
      for (let t = 0; t < 5 && !sim.throws.smoke.length; t += 0.1) { hunted(); h.wait(0.1); }
      h.wait(THROW.growSec);
      expect(sim.helicopter.spotting, 'smoke beside you hides nobody from above');
      // the cloud comes to you, not you to it: running off would shake the light by itself
      Object.assign(sim.throws.list[0].pos, { x: me.pos.x, z: me.pos.z });
      hunted();
      h.wait(0.2);
      expect(!sim.helicopter.spotting, 'in the cloud its light cannot find you');
      h.dispose();
    },
  },
  {
    name: 'escape kit (#952): smoke lands, spreads, hides you from police on every side and clears again',
    run: () => {
      const { h, sim, me, kit } = afoot();
      kit.smoke = 1;
      const cop = officer(h, 22);
      expect(sees(h, cop), 'the officer sees you first');
      h.wait(0.05, { throwKit: 'smoke' });
      expect(!kit.smoke && sim.throws.list.length === 1, 'one thrown');
      h.wait(0.05, { throwKit: 'smoke' });
      expect(sim.throws.list.length === 1, 'and no second without another');
      for (let t = 0; t < 5 && !sim.throws.smoke.length; t += 0.1) h.wait(0.1);
      h.wait(THROW.growSec);
      const [cloud] = sim.throws.smoke;
      expect(cloud && Math.abs(cloud.r - THROW.radius) < 0.01, `it should be full size: ${JSON.stringify(cloud)}`);
      const far = Math.hypot(cloud.pos.x - me.pos.x, cloud.pos.z - me.pos.z);
      expect(far > 4 && far < 20, `thrown ${far} m`);
      Object.assign(cop, officer(h, 22));
      expect(!sees(h, cop), 'the officer behind it sees nothing');
      const spot = { ...me.pos };
      me.pos = { x: cloud.pos.x, y: spot.y, z: cloud.pos.z };
      Object.assign(cop, officer(h, 12));
      expect(!sees(h, cop), 'nor when you stand in it');
      me.pos = spot;
      h.wait(THROW.lastSec + THROW.clearSec + 1);
      Object.assign(cop, officer(h, 22));
      expect(!sim.throws.list.length && sees(h, cop), 'until it clears');
      expect(smokeRadius(-1) === 0 && smokeRadius(1e9) === 0 && !smokeBetween([], me.pos, cop.pos), 'no smoke without smoke');
    },
  },
  {
    name: 'escape kit (#952): a flash blinds officers near it for a few seconds, hurts nobody and does not reach through walls',
    run: () => {
      const { h, sim, kit } = afoot();
      kit.flash = 1;
      const cop = officer(h, 13);
      const health = cop.health;
      h.wait(0.05, { throwKit: 'flash' });
      let blinded = 0;
      for (let t = 0; t < 5; t += 0.1) {
        h.wait(0.1);
        blinded = Math.max(blinded, cop.blindSec ?? 0);
        if (blinded) break;
      }
      expect(blinded > THROW.blindSec - 0.3 && cop.health === health, `blinded for ${blinded} s, ${cop.health} HP`);
      Object.assign(cop, { ...officer(h, 13), blindSec: cop.blindSec });
      expect(!sees(h, cop), 'blind');
      h.wait(THROW.blindSec + 0.2);
      Object.assign(cop, officer(h, 13));
      expect(sees(h, cop), 'and sees again');
      const at = { ...cop.pos, x: cop.pos.x + 4 }, open = { colliders: [], vehicles: [], agents: [], ignoreAgentId: null };
      const wall = { id: 'wall', minX: cop.pos.x + 1.5, maxX: cop.pos.x + 2, minZ: cop.pos.z - 5, maxZ: cop.pos.z + 5, minY: cop.pos.y, maxY: cop.pos.y + 4 };
      expect(blindedBy(at, [cop], open).length === 1 && !blindedBy(at, [cop], { ...open, colliders: [wall] }).length, 'not through a wall');
    },
  },
  {
    name: 'escape kit (#952): an arrest takes the vest, smoke and flashes and leaves the medicine; a friend’s shot costs nothing',
    run: () => {
      const full = () => ({ vest: { kind: 'light_vest' as const, left: 30 }, bandage: 2, medkit: 1, smoke: 1, flash: 2 });
      const end = (what: (x: ReturnType<typeof afoot>) => void) => {
        const x = afoot();
        x.sim.career.escapeKit = full();
        what(x);
        return x;
      };
      const bust = end((x) => x.sim['triggerBusted'](x.me));
      expect(JSON.stringify(bust.sim.kit) === JSON.stringify({ bandage: 2, medkit: 1 }), `after a bust: ${JSON.stringify(bust.sim.kit)}`);
      expect(bust.sim.bust?.lost.some((l) => l.includes('Light Vest')), `the card says so: ${JSON.stringify(bust.sim.bust?.lost)}`);
      const gang = end((x) => x.sim.wakeAtHospital(x.me, 'PIER RATS'));
      expect(!gang.sim.kit.vest && gang.sim.kit.medkit === 1, 'the hospital after a gang');
      const friend = end((x) => x.sim.wakeAtHospital(x.me, null, true));
      expect(JSON.stringify(friend.sim.kit) === JSON.stringify(full()), 'nothing lost to a friend');
      // a damaged save holds no more than you can carry
      const bad = cleanKit({ bandage: 99, medkit: -3, smoke: 'x', flash: 1.9, vest: { kind: 'tank', left: 5 } });
      expect(JSON.stringify(bad) === JSON.stringify({ bandage: KIT.bandage.max, flash: 1 }), `cleaned: ${JSON.stringify(bad)}`);
      expect(cleanKit({ vest: { kind: 'heavy_vest', left: 1e9 } }).vest?.left === VESTS.heavy_vest.holds && JSON.stringify(cleanKit(null)) === '{}', 'and vests no better than new');
    },
  },
  {
    name: 'escape kit (#952): friends see your vest, your smoke once and in the same place, and it hides them too; the server drops bad ones',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      a.press('enter_exit');
      a.sim.kit.vest = { kind: 'heavy_vest', left: 50 };
      a.sim.kit.smoke = 1;
      room.tick(0.5);
      expect(b.sim.roomSync.peers.get('a')?.vest === 'heavy_vest', 'b sees the vest');
      room.tick(0.05, [[a, { throwKit: 'smoke' }]]);
      room.tick(THROW.growSec + 3);
      const [mine] = a.sim.throws.smoke, [theirs] = b.sim.throws.smoke;
      expect(mine && theirs && b.sim.throws.list.length === 1, `both have one cloud: ${a.sim.throws.smoke.length} and ${b.sim.throws.list.length}`);
      expect(Math.hypot(mine.pos.x - theirs.pos.x, mine.pos.z - theirs.pos.z) < 0.5, `in the same place: ${JSON.stringify([mine.pos, theirs.pos])}`);
      expect(b.sim.sightWorld().smoke?.length === 1, 'and it blocks the view in b’s game');
      room.tick(THROW.lastSec + THROW.clearSec);
      expect(!a.sim.throws.list.length && !b.sim.throws.list.length, 'gone for both');

      const state = room.sent.filter(({ from, msg }) => from === 'a' && msg.type === 'state').at(-1)!.msg.payload as Record<string, unknown>;
      const through = (extra: Record<string, unknown>) => {
        const res = validateClientMessage({ type: 'state', payload: { ...state, ...extra } });
        expect(res.ok, 'the packet is still taken');
        return (res as unknown as { msg: { payload: Record<string, unknown> } }).msg.payload;
      };
      const good = { n: 2, kind: 'flash', from: { ...a.sim.getLocalAgent().pos }, vel: { x: 1, y: 2, z: 3 } }; // synthetic fixture
      expect(JSON.stringify(through({ thrown: good }).thrown) === JSON.stringify(good), 'a good throw passes');
      for (const bad of [{ ...good, n: 0 }, { ...good, kind: 'frag' }, { ...good, vel: { x: 900, y: 0, z: 0 } }, { ...good, from: null }, 'x', null]) expect(!through({ thrown: bad }).thrown, `let through ${JSON.stringify(bad)}`); // synthetic fixture
      expect(!through({ vest: 'tank' }).vest && !through({ patching: 3 }).patching, 'nor made-up vests');
    }),
  },
  {
    name: 'escape kit (#952): a friend who reloads is the same player, and you still see what they throw',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      a.press('enter_exit');
      for (let i = 0; i < 2; i++) {
        a.sim.kit.flash = 1;
        room.tick(0.05, [[a, { throwKit: 'flash' }]]);
        room.tick(6);
      }
      expect(!b.sim.throws.list.length, 'both are over');
      Object.assign(a.sim, { throws: new Throws() }); // as a reload leaves it
      a.sim.kit.smoke = 1;
      room.tick(0.05, [[a, { throwKit: 'smoke' }]]);
      room.tick(THROW.growSec + 3);
      expect(a.sim.throws.smoke.length === 1 && b.sim.throws.smoke.length === 1 && b.sim.throws.list.length === 1, `b has ${b.sim.throws.list.length} thrown, ${b.sim.throws.smoke.length} clouds`);
    }),
  },
];
