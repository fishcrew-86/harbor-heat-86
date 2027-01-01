import { CRACKER_FEE, CRACKER_ID, crackerMarks, crackerSpot } from '../data/cracker';
import { ITEM_TEMPLATES } from '../data/itemConfig';
import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import type { ItemEntity, LockedCrateKind } from '../data/types';
import {
  CRATE_LOOT,
  CRATE_ODDS,
  expectedCrateValue,
  LOCKED_CRATE_KINDS,
  RARITIES,
  PRIZE_OUT_SEC,
  REEL_SHOWN_SEC,
  REEL_SPIN_SEC,
  rollCrate,
} from '../sim/lockedCrates';
import { CRATE_SPOTS, OPENING_LABEL } from '../sim/lockedCratesModule';
import { moveItem } from '../sim/inventory';
import { lootEntries } from '../sim/lootAdvice';
import { SavedSession } from '../sim/savedSession';
import { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';
import { withSavedCareer } from './saveFixture';
import { CABINETS, HALL, HALLS, HARBOR_TUNNELS, MURALS, WIDE } from '../data/tunnelNetwork';
import { MARK, tunnelSigns } from '../data/tunnelSigns';
import { gpsPlaces, gpsRoute } from '../render/gpsMinimap';
import { offers } from '../sim/storefront';
import { shouldShowPlace } from '../render/mapLayers';

interface LockedCrateScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

/** Per tier: expected value as a multiple of the Cracker's fee. Under 1 (the house wins over time), and better the further out the crate is. */
const EV_BANDS: Record<LockedCrateKind, [number, number]> = {
  crate_dockside: [0.7, 0.8],
  crate_syndicate: [0.8, 0.9],
  crate_vault: [0.9, 0.99],
};

/** First seed from 1 up that rolls the wanted rarity */
function seedFor(tier: LockedCrateKind, rarity: string): number {
  for (let s = 1; s < 100000; s++) if (rollCrate(tier, s).rarity === rarity) return s;
  throw new Error(`no seed rolls ${rarity} for ${tier}`);
}

export const lockedCratesScenarios: LockedCrateScenario[] = [
  {
    name: 'locked crates (#15): the same seed gives the same roll, and the reel stops on the prize',
    run: () => {
      for (const tier of LOCKED_CRATE_KINDS) {
        for (const seed of [1, 42, 0xdeadbeef, 123456789]) {
          const a = rollCrate(tier, seed), b = rollCrate(tier, seed);
          expect(JSON.stringify(a) === JSON.stringify(b), `${tier} seed ${seed} should roll the same twice`);
          expect(a.strip[a.stopIndex] === a.loot && a.loot.rarity === a.rarity, `${tier} seed ${seed}: the reel must stop on the rolled loot`);
          expect(a.stopOffset > 0.1 && a.stopOffset < 0.9, `the marker should land inside the prize cell, got ${a.stopOffset}`);
        }
        const rolls = new Set(Array.from({ length: 40 }, (_, s) => rollCrate(tier, s + 1).loot.id));
        expect(rolls.size > 2, `${tier}: different seeds should give different loot, got ${[...rolls]}`);
      }
    },
  },
  {
    name: 'locked crates (#15): each tier\'s odds sum to 1, and every rarity has real sellable loot',
    run: () => {
      for (const tier of LOCKED_CRATE_KINDS) {
        const sum = RARITIES.reduce((s, r) => s + CRATE_ODDS[tier][r], 0);
        expect(Math.abs(sum - 1) < 1e-9, `${tier} odds should sum to 1, got ${sum}`);
        expect(RARITIES.every((r) => CRATE_ODDS[tier][r] > 0), `${tier}: every rarity should be possible`);
      }
      // rarer tiers pay more, and the deeper crates shift odds toward them
      for (let i = 1; i < RARITIES.length; i++) {
        const lo = Math.max(...CRATE_LOOT[RARITIES[i - 1]].map((l) => l.value));
        const hi = Math.min(...CRATE_LOOT[RARITIES[i]].map((l) => l.value));
        expect(hi > lo, `${RARITIES[i]} loot should all beat ${RARITIES[i - 1]} loot`);
      }
      expect(CRATE_ODDS.crate_vault.mythic > CRATE_ODDS.crate_syndicate.mythic && CRATE_ODDS.crate_syndicate.mythic > CRATE_ODDS.crate_dockside.mythic,
        'Mythic odds should climb with the crate tier');
      for (const r of RARITIES) {
        expect(CRATE_LOOT[r].every((l) => ['garbage_bag', 'cash_dirty', 'cyber_stash'].includes(l.kind)), `${r} loot must be existing sellable items`);
      }
    },
  },
  {
    name: 'locked crates (#15): the house wins over time on every tier, most openings lose, and the roller matches the table',
    run: () => {
      const fee = CRACKER_FEE;
      const rows: string[] = [];
      for (const tier of LOCKED_CRATE_KINDS) {
        // Each item within a rarity is equally likely. A break-even roll is not a loss.
        const lossChance = RARITIES.reduce((sum, rarity) => {
          const pool = CRATE_LOOT[rarity];
          return sum + CRATE_ODDS[tier][rarity] * pool.filter(item => item.value < fee).length / pool.length;
        }, 0);
        expect(lossChance >= 0.51, tier + ' should lose the fee more often than it breaks even or wins');
        expect(expectedCrateValue(tier) < fee, tier + ' should pay back less than the fee on average, so the house wins over time');
        const ev = expectedCrateValue(tier);
        const [lo, hi] = EV_BANDS[tier];
        expect(Math.round(ev) === { crate_dockside: 768, crate_syndicate: 863, crate_vault: 941 }[tier], `${tier}: the average the crew agreed on moved to $${Math.round(ev)}`);
        expect(Math.abs(ITEM_TEMPLATES[tier].value - ev) < 10, `${tier}: its value should be about what it pays, not $${ITEM_TEMPLATES[tier].value}`);
        rows.push(`${tier}: EV $${Math.round(ev).toLocaleString()} = ${(ev / fee).toFixed(2)}x the $${fee} fee · $${Math.round(ev - fee).toLocaleString()}`);
        expect(ev >= fee * lo && ev <= fee * hi, `${tier} EV $${Math.round(ev)} should be ${lo}-${hi}x the $${fee} fee`);
        // 20k seeded rolls land within 5% of the table's expected value
        let total = 0;
        const N = 20000;
        for (let s = 0; s < N; s++) total += rollCrate(tier, s * 2654435761).loot.value;
        const mean = total / N;
        expect(Math.abs(mean - ev) / ev < 0.05, `${tier}: sampled mean $${Math.round(mean)} should match EV $${Math.round(ev)}`);
      }
      const evs = LOCKED_CRATE_KINDS.map(expectedCrateValue);
      expect(evs[0] < evs[1] && evs[1] < evs[2], 'the harder-to-reach crates should be worth more');
      console.log(`    ${rows.join('\n    ')}`);
    },
  },
  {
    name: 'locked crates (#15): crates wait at their placements, only the Cracker opens one, for his fee, and the prize is a real item that sells',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      for (const spot of CRATE_SPOTS) {
        const at = resolveCityPlacementVec3(sim.city, spot.placement);
        const crate = sim.items.find((i) => i.kind === spot.kind && !i.consumed);
        expect(crate && Math.hypot(crate.pos.x - at.x, crate.pos.z - at.z) < 0.5, `a ${spot.kind} should wait at ${spot.placement}`);
      }
      const dock = resolveCityPlacementVec3(sim.city, 'crate_dockside');
      h.cheatTeleport(dock.x + 1, dock.z, dock.y);
      h.wait(0.2);
      expect(h.observe().prompt?.includes('Dockside Crate'), `standing by the crate should offer it: ${h.observe().prompt}`);
      h.press('interact');
      const revealNow = () => sim.lockedCrates.reveal;
      const crate = me.slots.map((id) => sim.items.find((i) => i.id === id)).find((i): i is ItemEntity => i?.kind === 'crate_dockside');
      expect(crate, `the crate should be in hand: ${h.observe().player.hands}`);
      h.wait(0.5);
      expect(!sim.items.some((i) => i.kind === 'crate_dockside' && !i.consumed && !i.holderId), 'the spot is empty until it respawns');

      // out here nobody opens it, and the prompt sends you after the mark without saying where he is
      expect(h.observe().prompt?.includes('Find the same mark'), `holding a crate should point at its mark: ${h.observe().prompt}`);
      h.press('interact');
      expect(!crate.consumed && !revealNow() && !sim.lockedCrates.open(), 'it stays locked away from the Cracker');
      expect(!offers(sim.career, [], true).some((o) => /decrypt/i.test(o.label + o.product)), 'the laptop sells no key');

      // the street over his head is not his bench
      const bench = crackerSpot(sim.city)!;
      h.cheatTeleport(bench.x, bench.z, 0);
      h.wait(0.3);
      expect(!sim.screens.stations(me).some((s) => s.id === 'cracker'), 'he can be reached through the street');

      // too poor: he says so and keeps his hands off the crate. Dirty Cash is no good to him (ADR-015).
      Object.assign(sim.career, { cleanCash: CRACKER_FEE - 1, bankCash: 0, dirtyCash: 5000 });
      h.cheatTeleport(bench.x, bench.z, bench.y);
      h.wait(0.3);
      expect(h.observe().prompt === `Not enough Clean Cash · $${CRACKER_FEE.toLocaleString()} Clean`, `at his bench: ${h.observe().prompt}`);
      expect(!sim.screens.open, 'he has no menu');
      h.press('interact');
      expect(!crate.consumed && sim.career.cleanCash === CRACKER_FEE - 1 && sim.career.dirtyCash === 5000 && !revealNow(), 'nothing opened, nothing paid');

      // staged to a Deluxe roll: the fee is paid, the crate is gone, the prize is in the same hand
      sim.career.cleanCash = 5000;
      const seed = seedFor('crate_dockside', 'deluxe');
      sim.lockedCrates.forcedSeed = seed;
      const slot = me.slots.indexOf(crate.id);
      h.wait(0.2);
      expect(h.observe().prompt === `[E] Open the Dockside Crate · $${CRACKER_FEE.toLocaleString()} Clean`, `the price is on the prompt: ${h.observe().prompt}`);
      h.press('interact');
      const reveal = revealNow();
      expect(reveal && reveal.roll.seed === seed && reveal.roll.rarity === 'deluxe', `he should roll the staged seed: ${JSON.stringify(reveal?.roll.rarity)}`);
      expect(sim.career.cleanCash === 5000 - CRACKER_FEE, `the fee is $${CRACKER_FEE}: ${sim.career.cleanCash} left`);
      expect(crate.consumed && !me.slots.includes(crate.id), 'the crate is gone');
      expect(h.observe().prompt === 'Opening the Dockside Crate…', `the prompt follows the reel: ${h.observe().prompt}`);
      const loot = sim.items.find((i) => i.id === me.slots[slot]);
      expect(loot && loot.kind === 'cyber_stash' && loot.value === reveal.roll.loot.value && loot.label === OPENING_LABEL,
        `the prize should land in hand as a real item: ${loot?.kind} ${loot?.label} ${loot?.value}`);
      expect(!h.observe().events.some((e) => e.includes('DELUXE!')), 'no spoiler before the reel stops');
      h.wait(1);
      expect(!h.observe().events.some((e) => e.includes('The Fence buys')) && !lootEntries(sim.city, me, sim.vehicles, sim.items).length, 'neither a tip nor the Journal gives it away');
      // [E] again while it spins neither opens the screen over it nor charges
      h.press('interact');
      expect(!sim.screens.open && sim.career.cleanCash === 5000 - CRACKER_FEE, 'the reel has the screen to itself');
      h.wait(REEL_SPIN_SEC + 0.2);
      expect(loot.label === OPENING_LABEL, `the hands stay empty while the prize floats over the bench: ${loot.label}`);
      const won = reveal.roll.loot.label;
      expect(h.observe().events.some((e) => e.includes('DELUXE!') && e.includes(won)), `the reel's end announces the prize: ${h.observe().events.slice(-3)}`);

      h.wait(PRIZE_OUT_SEC);
      expect(loot.label === won, `the hands show the prize once it has floated out: ${loot.label}`);

      const fence = resolveCityPlacementVec3(sim.city, 'fence');
      h.cheatTeleport(fence.x, fence.z, fence.y);
      h.wait(1);
      const before = sim.career.cleanCash;
      h.press('interact'); // opens the Fence's screen (ADR-026)
      h.wait(0.4);
      h.press('interact'); // its main action: sell
      expect(sim.career.cleanCash === before + loot.value && loot.consumed, `the Fence should pay $${loot.value}: ${before} -> ${sim.career.cleanCash}`);
    },
  },
  {
    name: 'locked crates (#15): a taken crate respawns at its spot; Scrap lands as an E-Waste load and Street as dirty cash; two crates in hand',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const crateAt = () => sim.items.find((i) => i.kind === 'crate_dockside' && !i.consumed && !i.holderId);
      const first = crateAt()!;
      first.consumed = true;
      h.wait(1);
      expect(!crateAt(), 'a taken crate is not replaced at once');
      h.wait(CRATE_SPOTS[0].respawnSec);
      expect(crateAt() && crateAt() !== first, 'a fresh crate turns up after the respawn time');

      const bench = crackerSpot(sim.city)!;
      h.cheatTeleport(bench.x, bench.z, bench.y);
      sim.career.cleanCash = 10000;
      me.slots = [null, null, null];
      const dockside = h.cheatGiveItem('crate_dockside')!, vault = h.cheatGiveItem('crate_vault')!;
      me.activeSlot = me.slots.indexOf(vault);
      h.wait(0.2);
      expect(h.observe().prompt?.includes('Open the Vault Crate'), `the crate in your active hand comes first: ${h.observe().prompt}`);
      me.activeSlot = me.slots.indexOf(dockside);
      h.press('interact');
      expect(sim.lockedCrates.reveal?.crateLabel === 'Dockside Crate' && me.slots.includes(vault), 'switch hands for the other one, and the first stays yours');
      for (const sec of [1, REEL_SPIN_SEC]) {
        h.wait(sec);
        const prompt = h.observe().prompt ?? '';
        expect(prompt.includes('Dockside Crate') && !prompt.includes('Vault'), `the prompt must name the crate on the reel: ${prompt}`);
      }

      for (const [rarity, kind] of [['scrap', 'garbage_bag'], ['street', 'cash_dirty']] as const) {
        h.wait(REEL_SHOWN_SEC + 0.2); // he starts on the next one when the reel is gone
        me.slots = [null, null, null];
        h.cheatGiveItem('crate_vault');
        sim.lockedCrates.forcedSeed = seedFor('crate_vault', rarity);
        const roll = sim.lockedCrates.open();
        const loot = sim.items.find((i) => i.id === sim.lockedCrates.reveal?.lootItemId);
        expect(roll?.rarity === rarity && loot?.kind === kind, `${rarity} should land as ${kind}: ${loot?.kind}`);
        if (kind === 'garbage_bag') expect(loot?.trashCount === 1, 'the E-Waste bag carries one load for Recycling');
      }
    },
  },
  {
    name: 'locked crates (#15): the Cracker is on nobody\'s map until they meet him, then for good, and the GPS goes down to him',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 5 });
      const known = (g: AgentHarness) => gpsPlaces(g.sim.city, new Set(g.sim.career.foundShortcutIds ?? [])).find((p) => p.kind === 'cracker');
      const him = crackerSpot(h.sim.city)!, me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      h.cheatTeleport(him.x, him.z, him.y);
      h.wait(1);
      expect(!known(h), 'walking past is not meeting him');
      h.press('interact');
      expect(!h.sim.screens.open && known(h), 'meeting him, crate or no crate, puts him on the map');
      h.wait(0.5);
      h.press('interact');
      expect(h.sim.sandbox.eventLog.filter((e) => e.text.includes('You met the Cracker')).length === 1, 'you meet him once');
      h.dispose();
      h = new AgentHarness({ seed: 5 });
      expect(h.sim.career.foundShortcutIds?.includes(CRACKER_ID) && known(h), 'and it is saved');
      expect(shouldShowPlace('cracker', 1, 'tunnels', false) && !shouldShowPlace('cracker', 1, 'surface', false), 'he belongs to the tunnel layer');
      const { city } = h.sim, from = city.tunnels![0].exits.find((e) => e.id.endsWith('_works'))!;
      const route = gpsRoute(city, { x: from.x, y: 0, z: from.z }, known(h)!, [], true);
      expect(route.at(-1)?.zone === 'tunnel' && Math.hypot(route.at(-1)!.x - him.x, route.at(-1)!.z - him.z) < 10, `the route should end in the tunnel by his den, not on the street above: ${route.at(-1)?.id}`);
      h.dispose();
    }),
  },
  {
    name: 'locked crates (#15): his marks lead to him from every way in, each arrow the shorter way, clear of the other paint',
    run: (h) => {
      const { city } = h.sim, him = crackerSpot(city)!, marks = crackerMarks(city), t = HARBOR_TUNNELS;
      const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
      expect(marks.length === Object.keys(city.placements).filter((id) => id.startsWith('cracker_mark_')).length && marks.length > 0, 'every mark has a place in map data');
      for (const m of marks) {
        // on a wall with room in front of it: solid behind, open before it, for the whole width of the paint
        for (const along of [-1.1, 0, 1.1]) {
          const x = m.x + m.nz * along, z = m.z - m.nx * along;
          const inWall = (px: number, pz: number) => t.walls.some((w) => Math.abs(px - w.x) < w.width / 2 && Math.abs(pz - w.z) < w.depth / 2);
          expect(inWall(x - m.nx * 0.3, z - m.nz * 0.3) && !inWall(x + m.nx * 0.3, z + m.nz * 0.3), `${m.id} is not flat on a wall`);
        }
        expect(findPlacement(city.sites, city.placements[m.id]), `${m.id} has no node`);
      }
      // follow them: from the street end of every way in, always the way the nearest mark ahead of you points
      const nodes = new Map(city.roadGraph.map((n) => [n.id, n]));
      for (const exit of t.exits) {
        const path = gpsRoute(city, { x: exit.x, y: 0, z: exit.z }, him, [], true).filter((n) => n.zone === 'tunnel' && nodes.has(n.id));
        let passed = 0;
        for (let i = 1; i < path.length; i++) {
          const [a, b] = [path[i - 1], path[i]], len = flat(a, b);
          for (const m of marks) {
            const s = ((m.x - a.x) * (b.x - a.x) + (m.z - a.z) * (b.z - a.z)) / len;
            const off = Math.abs(((m.x - a.x) * (b.z - a.z) - (m.z - a.z) * (b.x - a.x)) / len);
            if (s < 0 || s > len || off > WIDE / 2 + 0.1) continue;
            const side = m.arrow === 'right' ? 1 : -1, points = ((b.x - a.x) * m.nz * side - (b.z - a.z) * m.nx * side) / len;
            expect(points > 0.9, `${m.id} sends you back the way you came from ${exit.name}`);
            passed++;
          }
          // a turn on the way has a mark right after it
          const turned = i > 1 && Math.abs((a.x - path[i - 2].x) * (b.z - a.z) - (a.z - path[i - 2].z) * (b.x - a.x)) > 1;
          if (turned && len > 12) expect(marks.some((m) => flat(m, a) < 72 && Math.abs((m.x - a.x) * (b.z - a.z) - (m.z - a.z) * (b.x - a.x)) / len < WIDE / 2 + 0.1), `no mark after the turn at ${a.id}`);
        }
        expect(passed >= 2, `only ${passed} marks on the way in from ${exit.name}`);
        expect(marks.some((m) => flat(m, exit) < 45), `${exit.name}: no mark near the way in`);
      }
      const paint = [...tunnelSigns(city.roadGraph, t, HALLS, HALL, WIDE).map((s) => ({ ...s, w: MARK })), ...MURALS.map((m) => ({ w: 4.4, ...m })), ...CABINETS.map((c) => ({ ...c, w: 1.2 }))];
      for (const m of marks) for (const p of paint) {
        if (p.nx !== m.nx || p.nz !== m.nz || Math.abs((p.x - m.x) * m.nx + (p.z - m.z) * m.nz) > 0.6) continue;
        expect(flat(p, m) > p.w / 2 + 1.25, `${m.id} is painted over something at ${p.x}, ${p.z}`);
      }
    },
  },
  {
    name: 'locked crates (#15): a friend in somebody else\'s room gets fresh crates too',
    run: (h) => {
      const { sim } = h;
      // everyone has their own crates, so who hosts the room makes no difference
      Object.defineProperty(sim.roomSync, 'isHost', { get: () => false });
      const crateAt = () => sim.items.find((i) => i.kind === 'crate_dockside' && !i.consumed && !i.holderId);
      crateAt()!.consumed = true;
      h.wait(CRATE_SPOTS[0].respawnSec + 2);
      expect(crateAt(), 'a guest\'s crate never comes back');
    },
  },
  {
    name: 'locked crates (#15): leaving while the reel spins, or a save from before there were crates, loses nothing',
    run: () => withSavedCareer(() => {
      let clock = Date.UTC(1986, 5, 1);
      const open = () => { const h = new AgentHarness({ seed: 7 }); new SavedSession(h.sim, () => clock).start(); return h; };
      let h = open();
      if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
      const bench = crackerSpot(h.sim.city)!;
      h.cheatTeleport(bench.x, bench.z, bench.y);
      h.sim.career.cleanCash = 5000;
      h.cheatGiveItem('crate_dockside');
      h.sim.lockedCrates.forcedSeed = seedFor('crate_dockside', 'deluxe');
      const { loot } = h.sim.lockedCrates.open()!;
      h.wait(1);
      h.sim.session!.leave();
      h.dispose();
      const save = JSON.parse(localStorage.getItem('harbor_heat_save_v1')!);
      save.session.items = save.session.items.filter((i: { kind: string }) => !i.kind.startsWith('crate_')); // as an older version left it
      delete save.lockedCrateWaitSec;
      localStorage.setItem('harbor_heat_save_v1', JSON.stringify(save));
      clock += 3000;
      h = open();
      const prize = h.sim.items.find((i) => i.holderId === h.sim.getLocalAgent().id && i.kind === loot.kind);
      expect(prize?.label === loot.label && prize.value === loot.value, `the prize should have its name back: ${prize?.label}`);
      h.wait(1);
      for (const spot of CRATE_SPOTS) expect(h.sim.items.some((i) => i.kind === spot.kind && !i.consumed), `${spot.kind}: an older save should find the crates waiting, not a restock clock`);
      h.dispose();
    }),
  },
  {
    name: 'locked crates (#15): a save with Decrypter Keys in it still loads, and every key comes back as money, once',
    run: () => withSavedCareer(() => {
      const KEY = 'harbor_heat_save_v1';
      let clock = Date.UTC(1986, 5, 1);
      const open = () => { const h = new AgentHarness({ seed: 7 }); new SavedSession(h.sim, () => clock).start(); return h; };
      let h = open();
      Object.assign(h.sim.career, { cleanCash: 300, bankCash: 0, dirtyCash: 50 });
      h.cheatGiveItem('crate_dockside');
      h.sim.session!.leave();
      h.dispose();
      const save = JSON.parse(localStorage.getItem(KEY)!);
      const held = save.session.items.find((i: { kind: string }) => i.kind === 'crate_dockside');
      save.session.items.push({ ...held, id: 'old_key', kind: 'decrypter_key', label: 'Decrypter Key', value: 1000 });
      save.session.me.slots[save.session.me.slots.indexOf(null)] = 'old_key'; // one in a hand
      save.hiddenItems.push({ kind: 'decrypter_key', value: 1000 }); // one in the safe
      save.order = { product: 'decrypter_key', label: 'Decrypter Key', price: 1000, dirty: true, refill: false, bulky: false, illicit: true, remaining: 3, carrier: null, drop: 'drop_chrome' };
      localStorage.setItem(KEY, JSON.stringify(save));
      clock += 3000;
      h = open();
      const { career } = h.sim, me = h.sim.getLocalAgent();
      expect(career.cleanCash === 2300 && career.dirtyCash === 1050, `two keys at $1,000 Clean and an order paid in Dirty Cash: ${career.cleanCash} / ${career.dirtyCash}`);
      expect(!career.order && !JSON.stringify(career).includes('decrypter_key'), 'no key is left anywhere');
      expect(h.sim.items.some((i) => i.kind === 'crate_dockside' && i.holderId === me.id), 'the rest of what you carried is still there');
      expect(h.sim.sandbox.eventLog.some((e) => e.text.includes('Decrypter Keys are gone')), 'and the game says so');
      h.wait(1);
      h.sim.session!.leave();
      h.dispose();
      clock += 3000;
      h = open();
      expect(h.sim.career.cleanCash === 2300 && h.sim.career.dirtyCash === 1050, 'the money comes back once');
      h.dispose();
    }),
  },
  {
    name: 'locked crates (#15): reloading does not restock a taken crate early; the wait carries over and it comes back after the rest of it',
    run: () => withSavedCareer(() => {
      const dock = CRATE_SPOTS.find((s) => s.kind === 'crate_dockside')!;
      const crateAt = (h: AgentHarness) => h.sim.items.find((i) => i.kind === 'crate_dockside' && !i.consumed && !i.holderId);
      const first = new AgentHarness({ seed: 5 });
      if (first.sim.getLocalVehicle()) first.press('enter_exit');
      const crate = crateAt(first);
      expect(crate, 'a Dockside crate should wait at its spot');
      crate.consumed = true; // taken (and sold or cracked)
      first.wait(60);
      expect(!crateAt(first), 'not restocked after 60 s');
      first.dispose();

      const second = new AgentHarness({ seed: 5 });
      second.wait(1);
      expect(!crateAt(second), 'a reload must not restock the taken crate');
      const left = second.sim.career.lockedCrateWaitSec?.[dock.placement] ?? 0;
      expect(left >= dock.respawnSec - 70 && left <= dock.respawnSec - 30, `about ${dock.respawnSec - 60} s (saved every 30 s) of the wait should carry over, got ${left.toFixed(0)} s`);
      second.wait(left + 2);
      expect(crateAt(second), 'the crate comes back once the rest of the wait has passed');
      expect(!(dock.placement in (second.sim.career.lockedCrateWaitSec ?? {})), 'the saved wait is cleared once it restocks');
      second.dispose();
    }),
  },
  {
    name: 'locked crates (#15): a resumed session keeps the crates it had: no second one on top, no restock clock for ones nobody took',
    run: () => withSavedCareer(() => {
      let clock = Date.UTC(1986, 5, 1);
      const open = (): AgentHarness => {
        const h = new AgentHarness({ seed: 7 });
        const resumed = new SavedSession(h.sim, () => clock).start();
        expect(resumed === (clock > Date.UTC(1986, 5, 1)), 'only the second visit has a session to resume');
        return h;
      };
      const reload = (h: AgentHarness): AgentHarness => {
        h.sim.session!.leave();
        h.dispose();
        clock += 3000;
        return open();
      };
      const at = (h: AgentHarness, spot: (typeof CRATE_SPOTS)[number]) => {
        const home = resolveCityPlacementVec3(h.sim.city, spot.placement);
        return h.sim.items.filter((i) => i.kind === spot.kind && !i.consumed && !i.holderId && Math.hypot(i.pos.x - home.x, i.pos.z - home.z) < 3);
      };
      let h = open();
      h.wait(1);
      h = reload(h);
      h.wait(1);
      for (const spot of CRATE_SPOTS) {
        expect(at(h, spot).length === 1, `${spot.placement}: one crate after the reload, got ${at(h, spot).length}`);
        expect(!(spot.placement in (h.sim.career.lockedCrateWaitSec ?? {})), `${spot.placement}: nobody took it, so nothing should be restocking`);
      }
      const dock = CRATE_SPOTS[0];
      h.wait(dock.respawnSec + 5);
      expect(at(h, dock).length === 1, `a second crate turned up on top of the first: ${at(h, dock).length}`);

      // taken, then reloaded: the one in your hands is not the spot's, and the wait goes on
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const home = resolveCityPlacementVec3(h.sim.city, dock.placement);
      h.cheatTeleport(home.x + 1, home.z, home.y);
      h.wait(0.2);
      h.press('interact');
      h.wait(20);
      h = reload(h);
      h.wait(1);
      const left = h.sim.career.lockedCrateWaitSec?.[dock.placement] ?? 0;
      expect(at(h, dock).length === 0 && left > dock.respawnSec - 40 && left < dock.respawnSec - 10, `the wait should carry on where it was, ${left.toFixed(0)} s left`);
      expect(h.sim.items.filter((i) => i.kind === dock.kind && i.holderId && !i.consumed).length === 1, 'the crate you took is still in your hands');
      h.wait(left + 2);
      expect(at(h, dock).length === 1, 'and a fresh one comes when it is over');
      h.dispose();
    }),
  },
  {
    name: 'locked crates (#948): he opens a crate out of your pocket, and the prize lands in your hand, your pockets or at your feet',
    run: (h) => {
      const me = h.sim.getLocalAgent(), at = crackerSpot(h.sim.city)!;
      if (me.vehicleId) h.press('enter_exit');
      h.cheatTeleport(at.x, at.z, at.y);
      for (const full of [false, true]) {
        h.sim.career.cleanCash = CRACKER_FEE;
        const slot = me.slots.indexOf(null);
        h.cheatGiveItem('crate_dockside');
        const crate = h.sim.items.find((it) => it.kind === 'crate_dockside' && !it.consumed && it.holderId === me.id)!;
        expect(moveItem(me, h.sim.items, crate.id, { space: 'pockets', cell: 0, rotated: false }), 'the crate goes in a pocket');
        if (full) for (let i = me.slots.indexOf(null); i >= 0; i = me.slots.indexOf(null)) h.cheatGiveItem('lab_sample');
        h.wait(0.1);
        expect(h.observe().prompt?.includes('Open the'), `he should offer to open it, got ${h.observe().prompt} (slot ${slot})`);
        h.press('interact');
        const loot = h.sim.items.find((it) => it.id === h.sim.lockedCrates.reveal?.lootItemId);
        expect(loot && crate.consumed && !me.packed?.some((p) => p.id === crate.id), 'the crate is opened and gone from the pocket');
        const carried = me.slots.includes(loot!.id) || !!me.packed?.some((p) => p.id === loot!.id);
        expect(carried ? loot!.holderId === me.id : loot!.holderId === null, 'the prize is on you, or lies at your feet');
        expect(me.slots.length === 3, 'no extra Quick Bar slot');
        h.wait(REEL_SHOWN_SEC + 1);
      }
    },
  },
  ...(['relay', 'tabs', 'server'] as const).map((link) => ({
    name: `locked crates (#15), co-op over ${link}: friends watch the same reel over his bench, once, and get nothing from it`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      const at = crackerSpot(a.sim.city)!;
      for (const h of [a, b]) {
        if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
        h.cheatTeleport(at.x, at.z, at.y);
      }
      room.tick(0.5);
      a.sim.career.cleanCash = CRACKER_FEE;
      const hands = b.sim.getLocalAgent().slots.join(), cash = b.sim.career.cleanCash;
      a.cheatGiveItem('crate_vault');
      a.sim.lockedCrates.forcedSeed = seedFor('crate_vault', 'mythic');
      const roll = a.sim.lockedCrates.open()!;
      room.recount(a); // the fee and the crate were staged
      room.tick(1);
      const seen = b.sim.lockedCrates.showing()!;
      expect(seen && JSON.stringify(seen.roll) === JSON.stringify(roll), 'b should see the very same reel');
      const behind = (b.sim.elapsedSec - seen.startSec) - (a.sim.elapsedSec - a.sim.lockedCrates.reveal!.startSec);
      expect(Math.abs(behind) < 0.3, `and at the same moment of it: ${behind.toFixed(2)} s apart`);
      expect(!b.sim.lockedCrates.atBench(b.sim.getLocalAgent()), 'he does one crate at a time');
      expect(!b.observe().prompt?.includes('Opening the'), 'it is not theirs to wait for');
      room.tick(2);
      expect(b.sim.lockedCrates.showing() === seen, 'the reel should not start over');
      room.tick(REEL_SHOWN_SEC);
      expect(!b.sim.lockedCrates.showing() && b.sim.getLocalAgent().slots.join() === hands && b.sim.career.cleanCash === cash, 'it ends, and b has what they had');
    }),
  })),
];
