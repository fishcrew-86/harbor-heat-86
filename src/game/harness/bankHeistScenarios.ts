import { BANK_HEIST, BANK_SITE_ID, type BankObjective } from '../sim/bankHeist';
import type { AgentHarness } from './agentHarness';

/** Harbor Credit Bank Big Score (#594) on heistEngine: quiet, loud, alarm Search Zone, seeded nodes, greed bags, payout items */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Mix = 'cameras' | 'keycard' | 'both';
const layout = (o: BankObjective[]) => o.map((x) => `${x.id}@${x.nodeId}`).join(',');

function setup(h: AgentHarness) {
  const me = h.sim.getLocalAgent();
  if (me.vehicleId) h.press('enter_exit');
  const site = h.sim.city.sites.find((s) => s.id === BANK_SITE_ID)!;
  const bank = h.sim.bankHeist;
  h.sim.career.heat = 0;
  h.sim.perception.zones.length = 0;
  for (const tool of ['mask', 'drill'] as const) h.cheatGiveTool(tool);
  me.utilityBelt.jammer = false;
  const view = () => h.sim.bankHeist.view(me)!;
  /** The first seed whose plan has this mix of objectives */
  const seedFor = (mix: Mix, extra: (o: BankObjective[]) => boolean = () => true): number => {
    for (let seed = 1; seed < 2000; seed++) {
      bank.plan(seed);
      const ids = view().objectives.map((o) => o.id);
      const has = ids.includes('cameras') && ids.includes('keycard') ? 'both' : ids.includes('cameras') ? 'cameras' : 'keycard';
      if (has === mix && extra(view().objectives)) return seed;
    }
    throw new Error(`no seed lays out ${mix}`);
  };
  /** Stand at an objective's Site node, facing the thing */
  const goTo = (id: BankObjective['id']) => {
    const o = view().objectives.find((x) => x.id === id)!;
    h.cheatTeleport(o.stand.x, o.stand.z, o.stand.y);
    me.yaw = Math.atan2(o.pos.x - me.pos.x, o.pos.z - me.pos.z);
    h.wait(0.05);
  };
  const maskOn = () => {
    if (!me.masked) h.press('toggle_mask');
    expect(me.masked, 'the mask should go on');
  };
  const bagsInWorld = () => h.sim.items.filter((i) => i.kind === 'vault_duffel' && !i.consumed);
  /** Picks up the nearest loose bag where the vault left them */
  const takeBag = () => {
    const loot = site.nodes.vault_loot;
    const bag = bagsInWorld().filter((b) => !b.holderId && !b.inVehicleTrunkId)
      .sort((a, b) => Math.hypot(a.pos.x - loot.x, a.pos.z - loot.z) - Math.hypot(b.pos.x - loot.x, b.pos.z - loot.z))[0];
    expect(bag, 'a bag should be left in the vault');
    h.cheatTeleport(bag.pos.x, bag.pos.z, loot.baseY);
    h.press('interact');
    expect(bag.holderId === me.id, `the bag should be picked up: ${h.observe().prompt}`);
    return bag;
  };
  /** Out past the getaway radius, on foot */
  const getAway = () => {
    const g = site.nodes.getaway;
    h.cheatTeleport(g.x, g.z + BANK_HEIST.getawayRadius + 5, 0);
    h.wait(0.2);
  };
  return { me, site, bank, view, seedFor, goTo, maskOn, bagsInWorld, takeBag, getAway };
}

export const bankHeistScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'bank big score (#594): a quiet run loops the cameras, lifts the keycard, drills, and gets away with a clean bonus and no Heat',
    run: (h) => {
      const { me, bank, view, seedFor, goTo, maskOn, takeBag, getAway } = setup(h);
      bank.plan(seedFor('both'));
      goTo('cameras');
      h.use();
      expect(view().objectives.find((o) => o.id === 'cameras')!.done, `the console should loop the cameras: ${h.observe().events.at(-1)}`);
      h.sim.screens.close();
      goTo('keycard');
      expect(h.observe().prompt === '[E] Take the vault keycard', `prompt: ${h.observe().prompt}`);
      h.press('interact');
      expect(view().objectives.find((o) => o.id === 'keycard')!.done, 'the keycard should be taken');
      goTo('drill');
      maskOn();
      h.press('interact');
      expect(view().drill?.running, `the drill should run: ${h.observe().events.at(-1)}`);
      h.wait(BANK_HEIST.breachSec / 3 + 0.5);
      expect(view().vaultOpen, 'with the keycard the drill opens the vault in 9 s');
      expect(view().escalation === 'quiet', `nothing should have noticed: ${view().escalation}`);
      const bag = takeBag();
      expect(view().bagsTaken === 1 && view().stage === 'getaway', 'one bag opens the getaway');
      getAway();
      expect(!bank.active, 'the run should end once you get away');
      expect(bag.value === Math.round(BANK_HEIST.payPerBag * BANK_HEIST.cleanBonus), `a clean bag is worth more: ${bag.value}`);
      expect(h.sim.career.heat === 0 && h.sim.perception.zones.length === 0, `a quiet run costs no Heat and rings no alarm (heat ${h.sim.career.heat})`);
      expect(me.slots.includes(bag.id), 'the bag stays in your hands');
    },
  },
  {
    name: 'bank big score (#594): a loud run forces the vault without the keycard, gets Heat and a Search Zone, and still pays',
    run: (h) => {
      const { bank, view, seedFor, goTo, maskOn, takeBag, getAway } = setup(h);
      bank.plan(seedFor('keycard'));
      goTo('drill');
      maskOn();
      expect(h.observe().prompt?.includes('LOUD'), `the prompt should warn: ${h.observe().prompt}`);
      h.press('interact');
      h.wait(0.2);
      expect(h.sim.career.heat >= BANK_HEIST.loudHeat, `going loud costs today's Heat: ${h.sim.career.heat}`);
      expect(view().forced && view().escalation === 'loud' && view().searchZone, 'the run should be loud with a Search Zone');
      h.wait(BANK_HEIST.breachSec / 1.5 + 0.5);
      expect(view().vaultOpen, 'loud is never a hard fail: the vault still opens');
      const bag = takeBag();
      getAway();
      expect(bag.value === BANK_HEIST.payPerBag, `a loud bag has no clean bonus: ${bag.value}`);
    },
  },
  {
    name: 'bank big score (#365, #594): a camera that sees you masked rings the alarm after 12 s, which opens a Search Zone and adds no Heat',
    run: (h) => {
      const { me, site, bank, view, seedFor } = setup(h);
      bank.plan(seedFor('cameras'));
      const cam = site.nodes.camera_lobby;
      // a few metres in front of the lobby camera, facing away from it
      const f = { x: Math.sin(cam.yaw ?? 0), z: Math.cos(cam.yaw ?? 0) };
      h.cheatTeleport(cam.x + f.x * 7, cam.z + f.z * 7, 0, cam.yaw);
      h.press('toggle_mask');
      h.wait(1);
      expect(view().escalation === 'alarm_delay', `the camera should start the warning: ${view().escalation}, watching ${view().watching}`);
      expect(h.sim.perception.zones.length === 0, 'no Search Zone during the warning');
      h.wait(4.3);
      // every countdown on screen reads the same live value (#597 review)
      const left = Math.ceil(view().alarmSec);
      expect(view().card?.kicker === `BIG SCORE · ALARM IN ${left}s`, `header: ${view().card?.kicker}, ${left}s left`);
      const stale = h.sim.sandbox.eventLog.map((e) => e.text).filter((t) => /alarm[^.]*\d+\s*s/i.test(t));
      expect(!stale.length, `event text should not freeze a countdown: ${stale.join(' | ')}`);
      h.wait(7.9);
      expect(view().escalation === 'loud' && view().searchZone, `the alarm should ring: ${view().escalation}`);
      const vault = site.nodes.vault;
      const zone = h.sim.perception.zones.find((z) => Math.hypot(z.pos.x - vault.x, z.pos.z - vault.z) <= z.radius);
      expect(zone && zone.level >= BANK_HEIST.zoneLevel, 'the alarm opens a Search Zone at the bank');
      expect(h.sim.career.heat === 0, `the alarm itself adds no Heat: ${h.sim.career.heat}`);
      expect(me.masked, 'still masked');
    },
  },
  {
    name: 'bank big score (#594): looping the cameras during the warning stops the alarm, and a jammer eats the first one',
    run: (h) => {
      const { me, site, bank, view, seedFor, goTo } = setup(h);
      const cam = site.nodes.camera_lobby;
      const f = { x: Math.sin(cam.yaw ?? 0), z: Math.cos(cam.yaw ?? 0) };
      bank.plan(seedFor('cameras'));
      h.cheatGiveTool('jammer');
      h.cheatTeleport(cam.x + f.x * 7, cam.z + f.z * 7, 0, cam.yaw);
      h.press('toggle_mask');
      h.wait(1);
      expect(view().escalation === 'suspicion', `the jammer should pull the warning back: ${view().escalation}`);
      h.wait(1);
      expect(view().escalation === 'alarm_delay', 'the jammer only works once');
      goTo('cameras');
      h.use();
      expect(view().escalation === 'suspicion', `looping in time stops the alarm: ${view().escalation}`);
      h.sim.screens.close();
      h.wait(13);
      expect(!view().searchZone && h.sim.perception.zones.length === 0 && h.sim.career.heat === 0, 'no alarm rang');
      expect(me.masked && !view().camerasLive, 'looped cameras see nothing');
    },
  },
  {
    name: 'bank big score (#594): each seed lays out 2 or 3 objectives at the bank\'s Site nodes, the same every time, and seeds differ',
    run: (h) => {
      const { site, bank, view } = setup(h);
      const layouts = new Set<string>();
      for (let seed = 1; seed <= 60; seed++) {
        bank.plan(seed);
        const a = layout(view().objectives);
        bank.plan(seed);
        expect(layout(view().objectives) === a, `seed ${seed} should lay out the same run twice`);
        const n = view().objectives.length;
        expect(n === 2 || n === 3, `seed ${seed}: ${n} objectives`);
        expect(view().objectives.at(-1)!.id === 'drill', 'the vault drill is always the last objective');
        for (const o of view().objectives) expect(site.nodes[o.nodeId], `seed ${seed}: ${o.nodeId} is not a bank Site node`);
        layouts.add(a);
      }
      expect(layouts.size >= 6, `seeds should give many layouts, got ${layouts.size}: ${[...layouts].join(' | ')}`);
      const nodes = new Set([...layouts].flatMap((l) => l.split(',').map((x) => x.split('@')[1])));
      for (const n of ['security_office', 'cctv_relay', 'counter', 'vault_door']) expect(nodes.has(n), `no seed used ${n}`);
      expect(nodes.has('guard_lobby') || nodes.has('guard_vault'), 'no seed used a guard post');
    },
  },
  {
    name: 'bank big score (#594): every greed bag beyond the first slows you down more',
    run: (h) => {
      const { me, site } = setup(h);
      const g = site.nodes.getaway;
      const speed = (bags: number) => {
        for (const i of h.sim.items) if (i.holderId === me.id) i.consumed = true;
        me.slots.fill(null);
        for (let n = 0; n < bags; n++) h.cheatGiveItem('vault_duffel');
        h.cheatTeleport(g.x, g.z + 4, 0, 0);
        const from = { ...me.pos };
        h.hold({ throttle: 1 }, 2);
        return Math.hypot(me.pos.x - from.x, me.pos.z - from.z);
      };
      const [d0, d1, d2, d3] = [0, 1, 2, 3].map(speed);
      expect(d0 > d1 && d1 > d2 && d2 > d3, `distances in 2 s: ${[d0, d1, d2, d3].map((d) => d.toFixed(2)).join(', ')}`);
      expect(d3 < d0 * 0.6, `three bags should cost at least 40% of your speed: ${(d3 / d0).toFixed(2)}`);
    },
  },
  {
    name: 'bank big score (#594): the payout is gold duffels you carry, and the Hideout turns them into Dirty Cash',
    run: (h) => {
      const { me, bank, view, seedFor, goTo, maskOn, takeBag, getAway, bagsInWorld } = setup(h);
      bank.plan(seedFor('cameras'));
      goTo('cameras');
      h.use();
      h.sim.screens.close();
      goTo('drill');
      maskOn();
      h.press('interact');
      h.wait(BANK_HEIST.breachSec / 1.5 + 0.5);
      expect(view().vaultOpen && bagsInWorld().length === BANK_HEIST.totalBags, `the vault gives up ${BANK_HEIST.totalBags} bags as items`);
      const bags = [takeBag(), takeBag()];
      expect(view().bagsTaken === 2, 'two bags counted');
      getAway();
      const hideout = h.sim.city.buildings.find((b) => b.id === h.sim.city.placements.hideout!.siteId)!;
      const before = h.sim.career.dirtyCash;
      h.cheatTeleport(hideout.x, hideout.z, hideout.baseY);
      h.wait(0.3);
      const paid = h.sim.career.dirtyCash - before;
      expect(paid === bags.reduce((n, b) => n + b.value, 0) && paid > 0, `the Hideout pays the duffels: +${paid}`);
      expect(bags.every((b) => b.consumed) && !me.slots.some((s) => bags.some((b) => b.id === s)), 'the duffels are used up');
    },
  },
];
