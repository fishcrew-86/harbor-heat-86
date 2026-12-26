import { DECRYPTER_KEY } from '../data/itemConfig';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { ItemEntity, LockedCrateKind } from '../data/types';
import {
  CRATE_LOOT,
  CRATE_ODDS,
  expectedCrateValue,
  LOCKED_CRATE_KINDS,
  RARITIES,
  REEL_SPIN_SEC,
  rollCrate,
} from '../sim/lockedCrates';
import { CRATE_SPOTS, DECRYPTING_LABEL } from '../sim/lockedCratesModule';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';
import { deliverFixture } from './storeFixture';

interface LockedCrateScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

/** Per tier: expected value as a multiple of the key's cost. Under 1 (the house wins over time), and better the further out the crate is. */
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
      const key = DECRYPTER_KEY.costDirty;
      const rows: string[] = [];
      for (const tier of LOCKED_CRATE_KINDS) {
        // Each item within a rarity is equally likely. A break-even roll is not a loss.
        const lossChance = RARITIES.reduce((sum, rarity) => {
          const pool = CRATE_LOOT[rarity];
          return sum + CRATE_ODDS[tier][rarity] * pool.filter(item => item.value < key).length / pool.length;
        }, 0);
        expect(lossChance >= 0.51, tier + ' should lose the key cost more often than it breaks even or wins');
        expect(expectedCrateValue(tier) < key, tier + ' should pay back less than the key on average, so the house wins over time');
        const ev = expectedCrateValue(tier);
        const [lo, hi] = EV_BANDS[tier];
        rows.push(`${tier}: EV $${Math.round(ev).toLocaleString()} = ${(ev / key).toFixed(2)}x key ($${key}) · profit $${Math.round(ev - key).toLocaleString()}`);
        expect(ev >= key * lo && ev <= key * hi, `${tier} EV $${Math.round(ev)} should be ${lo}-${hi}x the $${key} key`);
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
    name: 'locked crates (#15): crates wait at their placements; no key, no crack; a key is used up and the crate becomes a real item that sells',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      // a crate of each tier waits at its placement
      for (const spot of CRATE_SPOTS) {
        const at = resolveCityPlacementVec3(sim.city, spot.placement);
        const crate = sim.items.find((i) => i.kind === spot.kind && !i.consumed);
        expect(crate && Math.hypot(crate.pos.x - at.x, crate.pos.z - at.z) < 0.5, `a ${spot.kind} should wait at ${spot.placement}`);
      }
      // pick up the Dockside Crate
      const dock = resolveCityPlacementVec3(sim.city, 'crate_dockside');
      h.cheatTeleport(dock.x + 1, dock.z, dock.y);
      h.wait(0.2);
      expect(h.observe().prompt?.includes('Dockside Crate'), `standing by the crate should offer it: ${h.observe().prompt}`);
      h.press('interact');
      const revealNow = () => sim.lockedCrates.reveal;
      const held = () => me.slots.map((id) => sim.items.find((i) => i.id === id)).filter((i): i is ItemEntity => !!i && !i.consumed);
      const crate = held().find((i) => i.kind === 'crate_dockside');
      expect(crate, `the crate should be in hand: ${h.observe().player.hands}`);
      h.wait(0.5);
      expect(!sim.items.some((i) => i.kind === 'crate_dockside' && !i.consumed && !i.holderId), 'the spot is empty until it respawns');

      // without a key [E] does not open it
      me.activeSlot = me.slots.indexOf(crate.id);
      h.wait(0.1);
      expect(h.observe().prompt?.includes('needs a Decrypter Key'), `holding a crate with no key should say so: ${h.observe().prompt}`);
      h.press('interact');
      expect(!crate.consumed && me.slots.includes(crate.id) && !revealNow(), 'no key: the crate stays locked');
      expect(sim.lockedCrates.crack(sim['getModuleContext'](), sim.localPlayerId).ok === false, 'crack() refuses without a key');

      // buy a Decrypter Key through the laptop storefront (the real checkout and dead-drop handoff)
      sim.career.dirtyCash = 5000;
      deliverFixture(sim, 'decrypter_key');
      expect(sim.career.dirtyCash === 5000 - DECRYPTER_KEY.costDirty, `the key costs $${DECRYPTER_KEY.costDirty} dirty, cash now ${sim.career.dirtyCash}`);
      const key = held().find((i) => i.kind === 'decrypter_key');
      expect(key, `the key should be delivered into a hand: ${h.observe().player.hands}`);

      // the crate in the active hand with a key elsewhere: switch to the key
      h.wait(0.1);
      expect(h.observe().prompt?.includes('Switch to your Decrypter Key'), `should ask to switch to the key: ${h.observe().prompt}`);
      h.press(`slot_${me.slots.indexOf(key.id) + 1}` as 'slot_1');
      expect(h.observe().prompt?.startsWith('[E] Crack the Dockside Crate'), `holding the key should offer the crack: ${h.observe().prompt}`);

      // crack, staged to a Chrome roll: key and crate are used up, a Chrome cyber-tech item is in hand
      const seed = seedFor('crate_dockside', 'chrome');
      sim.lockedCrates.forcedSeed = seed;
      const crateSlot = me.slots.indexOf(crate.id);
      h.press('interact');
      const reveal = revealNow();
      expect(reveal && reveal.roll.seed === seed && reveal.roll.rarity === 'chrome', `the crack should roll the staged seed: ${JSON.stringify(reveal?.roll.rarity)}`);
      expect(key.consumed && !me.slots.includes(key.id), 'the Decrypter Key is used up');
      expect(crate.consumed && !me.slots.includes(crate.id), 'the crate is gone');
      expect(reveal.crateLabel === 'Dockside Crate', `the reel names the crate cracked: ${reveal.crateLabel}`);
      expect(h.observe().prompt === 'Cracking the Dockside Crate…', `the prompt follows the reel: ${h.observe().prompt}`);
      const loot = sim.items.find((i) => i.id === me.slots[crateSlot]);
      expect(loot && loot.kind === 'cyber_stash' && loot.value === reveal.roll.loot.value && loot.label === DECRYPTING_LABEL,
        `the loot should land in hand as a real item: ${loot?.kind} ${loot?.label} ${loot?.value}`);
      // the result is announced when the reel stops, not before
      expect(!h.observe().events.some((e) => e.includes('CHROME!')), 'no spoiler before the reel stops');
      h.wait(REEL_SPIN_SEC + 0.2);
      expect(loot.label === reveal.roll.loot.label, `the hands show the prize once the reel stops: ${loot.label}`);
      expect(h.observe().events.some((e) => e.includes('CHROME!') && e.includes(loot.label)), `the reel's end announces the prize: ${h.observe().events.slice(-3)}`);

      // sell it to the Fence like any Cyber-Tech Stash
      const fence = resolveCityPlacementVec3(sim.city, 'fence');
      h.cheatTeleport(fence.x, fence.z, fence.y);
      h.wait(0.3);
      const before = sim.career.dirtyCash;
      h.press('interact'); // opens the Fence's screen (ADR-026)
      h.wait(0.3);
      h.press('interact'); // its main action: sell
      expect(sim.career.dirtyCash === before + loot.value && loot.consumed, `the Fence should pay $${loot.value}: ${before} -> ${sim.career.dirtyCash}`);
    },
  },
  {
    name: 'locked crates (#15): a taken crate respawns at its spot; Scrap lands as an E-Waste load and Street as dirty cash',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const ctx = sim['getModuleContext']();
      const crateAt = () => sim.items.find((i) => i.kind === 'crate_dockside' && !i.consumed && !i.holderId);
      const first = crateAt()!;
      first.consumed = true;
      h.wait(1);
      expect(!crateAt(), 'a taken crate is not replaced at once');
      h.wait(CRATE_SPOTS[0].respawnSec);
      expect(crateAt() && crateAt() !== first, 'a fresh crate turns up after the respawn time');

      // cracking a Vault Crate right beside a loose Dockside Crate: reel and prompt both name the Vault Crate
      const loose = crateAt()!;
      h.cheatTeleport(loose.pos.x + 1, loose.pos.z, loose.pos.y - 0.14);
      me.slots = [null, null, null];
      h.cheatGiveItem('crate_vault');
      const vaultKey = h.cheatGiveItem('decrypter_key')!;
      me.activeSlot = me.slots.indexOf(vaultKey);
      h.wait(0.1);
      expect(h.observe().prompt === '[E] Crack the Vault Crate with your Decrypter Key', `ready prompt names the held crate: ${h.observe().prompt}`);
      h.press('interact');
      expect(sim.lockedCrates.reveal?.crateLabel === 'Vault Crate' && sim.lockedCrates.reveal.roll.tier === 'crate_vault', 'the reel names and rolls the Vault Crate');
      for (const at of [1, REEL_SPIN_SEC + 0.5]) {
        h.wait(at === 1 ? 1 : REEL_SPIN_SEC - 0.5);
        const prompt = h.observe().prompt ?? '';
        expect(prompt.includes('Vault Crate') && !prompt.includes('Dockside'), `${at}s in, the prompt must name the Vault Crate, not the loose one: ${prompt}`);
      }
      expect(!loose.consumed && !loose.holderId, 'the loose crate is untouched');

      for (const [rarity, kind] of [['scrap', 'garbage_bag'], ['street', 'cash_dirty']] as const) {
        me.slots = [null, null, null];
        h.cheatGiveItem('crate_vault');
        const keyId = h.cheatGiveItem('decrypter_key')!;
        me.activeSlot = me.slots.indexOf(keyId);
        sim.lockedCrates.forcedSeed = seedFor('crate_vault', rarity);
        sim.lockedCrates.reveal = null;
        const res = sim.lockedCrates.crack(ctx, sim.localPlayerId);
        expect(res.ok && res.roll.rarity === rarity && res.loot.kind === kind, `${rarity} should land as ${kind}: ${JSON.stringify(res.ok && res.loot.kind)}`);
        if (kind === 'garbage_bag') expect(res.ok && res.loot.trashCount === 1, 'the E-Waste bag carries one load for Recycling');
      }
    },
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
];
