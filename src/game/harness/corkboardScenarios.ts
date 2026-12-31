import { cutWires } from './alarmBox';
import { FISH_IDS } from '../data/fishConfig';
import { getHideoutListing, hideoutBackYaw } from '../data/hideoutCatalog';
import { GEM_ID } from '../data/jewelryHeist';
import { placementSize } from '../data/placementSize';
import type { BuildingDef } from '../data/types';
import { createInitialCareerState, migrateCareerSave } from '../modes/economy';
import { corkNotes, type CorkNote } from '../sim/corkboard';
import { giveItemToAgent, loadOrUnloadVehicleTrunk } from '../sim/itemSystem';
import { fitsHideout } from '../sim/placement';
import { wallSpot } from '../sim/wallPlacement';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';
import { deliverFixture } from './storeFixture';

/** The Hideout's Corkboard: hanging it, its screen and the records on it (#793). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const board = (h: AgentHarness) => h.sim.career.placedHideoutItems.find((p) => p.kind === 'corkboard');
const lines = (h: AgentHarness, id: CorkNote['id']) => corkNotes(h.sim.career).find((n) => n.id === id)!.lines.map((l) => `${l.label} ${l.value}`).join(', ');

/** On foot in the middle of your Hideout, looking at its back wall or `turn` radians from it */
function atHome(h: AgentHarness, turn = 0): BuildingDef {
  const { sim } = h;
  if (sim.getLocalAgent().vehicleId) h.press('enter_exit');
  const home = sim.city.buildings.find((b) => b.id === sim.career.activeHideoutId)!;
  h.cheatTeleport(home.x, home.z, home.baseY);
  sim.getLocalAgent().yaw = hideoutBackYaw(home.interior!.doorSide) + turn;
  h.wait(0.05);
  return home;
}

function hang(h: AgentHarness): void {
  h.cheatCash(1000, 0);
  deliverFixture(h.sim, 'corkboard');
  atHome(h, 0.3);
  const inv = h.sim.career.placeableInventory.find((i) => i.kind === 'corkboard');
  expect(inv && h.sim.hideoutStartPlacementFromInventory(inv.id), 'the board should be ready to hang');
  h.wait(0.1);
  expect(h.sim.placementPreview?.valid, `the back wall should have room: ${JSON.stringify(h.sim.placementPreview)}`);
  expect(h.sim.hideoutConfirmPlacement() && board(h), 'it should hang');
}

export const corkboardScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'corkboard (#793): buy it, hang it on a wall, open it with [E], reload, and take it down',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 7 });
      hang(h);
      const c = h.sim.career;
      expect(c.cleanCash === 850, `it costs $150 Clean Cash: ${c.cleanCash}`);
      const home = atHome(h), at = { ...board(h)! };
      expect(at.y > home.baseY + 1 && Math.max(Math.abs(at.x - home.x) / home.width, Math.abs(at.z - home.z) / home.depth) > 0.4, 'it should be up on the wall');
      h.sim.screens.close();
      h.sim.placeOrder('corkboard');
      expect(!c.order, 'one is enough');
      h.dispose();

      h = new AgentHarness({ seed: 7 });
      const back = board(h);
      expect(back && back.x === at.x && back.y === at.y && back.z === at.z && back.yaw === at.yaw, 'it should hang where it did after a reload');
      const item = h.sim.items.find((i) => i.placedHideoutItemId === back.id);
      h.wait(1);
      expect(item && item.pos.y === at.y, 'and stay up');
      h.cheatStation('corkboard');
      h.screen('close');
      const prompt = h.observe().prompt;
      expect(prompt === '[E] Corkboard', `prompt: ${prompt}`);
      h.press('interact');
      expect(h.sim.getSnapshot().screen?.id === 'corkboard', '[E] opens it');
      h.wait(0.4);
      h.press('interact');
      expect(!h.sim.getSnapshot().screen && board(h), '[E] again steps back and leaves it up');
      h.wait(0.4);
      h.press('interact');
      h.screen('pack');
      expect(!board(h) && !h.sim.getSnapshot().screen && !h.sim.items.some((i) => i.kind === 'corkboard' && !i.consumed), 'taking it down clears the wall');
      expect(h.sim.career.placeableInventory.filter((i) => i.kind === 'corkboard').length === 1, 'and keeps the board');
      h.dispose();
    }),
  },
  {
    name: 'corkboard (#793): every Hideout has a wall for it, and it never covers what is already there',
    run: (h) => {
      const homes = h.sim.city.buildings.filter((b) => getHideoutListing(b));
      expect(homes.length > 20, `${homes.length} homes`);
      const [w, , d] = placementSize('corkboard');
      for (const b of homes) {
        const base = hideoutBackYaw(b.interior!.doorSide);
        let found = 0;
        for (let turn = 0; turn < Math.PI * 2; turn += 0.1) {
          const s = wallSpot(b, 'corkboard', { pos: b, yaw: base + turn }, true, () => false);
          const inX = Math.abs(s.x - b.x) + (Math.abs(Math.cos(s.yaw)) * w + Math.abs(Math.sin(s.yaw)) * d) / 2;
          expect(inX < b.width / 2 && s.y === b.baseY + 1.1, `${b.id}: off the wall`);
          if (s.clear && fitsHideout(b, 'corkboard', s.x, s.y, s.z, s.yaw)) found++;
        }
        expect(found > 0, `${b.id} has nowhere to hang it`);
        expect(!wallSpot(b, 'corkboard', { pos: b, yaw: base + Math.PI }, true, () => false).clear, `${b.id}: not over the door`);
      }
    },
  },
  {
    name: 'corkboard (#793): it hangs over a low bed but not behind a tall locker',
    run: (h) => {
      hang(h);
      const { sim } = h, c = sim.career, at = board(h)!;
      const again = (kind: 'bed_mid' | 'tool_locker') => {
        c.placedHideoutItems = c.placedHideoutItems.filter((p) => p.id !== 't_below' && p.kind !== 'corkboard');
        c.placedHideoutItems.push({ id: 't_below', kind, value: 0, hideoutId: at.hideoutId, x: at.x, y: 0.02, z: at.z, yaw: at.yaw });
        c.placeableInventory = [{ id: 't_cork', kind: 'corkboard', value: 150 }];
        atHome(h, 0.3);
        sim.hideoutStartPlacementFromInventory('t_cork');
        const p = sim.placementPreview!, same = p.valid && Math.hypot(p.x - at.x, p.z - at.z) < 0.02;
        sim.hideoutCancelPlacement();
        return same;
      };
      expect(again('bed_mid'), 'a bed fits under it');
      expect(!again('tool_locker'), 'a locker is in the way');
    },
  },
  {
    name: 'corkboard (#793): five records, with a friendly line for each one nobody has set',
    run: () => {
      const c = createInitialCareerState(1);
      const none = corkNotes(c);
      expect(none.length === 5 && none.every((n) => !n.lines.length && n.empty.length > 10), 'a new career has five empty notes');
      c.fishRecords = { bass: 9.44, mullet: 2 };
      c.notoriety = { bestJumpM: 41, highestHeatEscaped: 4, biggestScore: 9000, seq: 0, dispatches: [], cleanGemTake: 17900, bestReturnStreak: 3 };
      const shown = corkNotes(c).map((n) => n.lines.map((l) => l.value).join('+')).join(' | ');
      expect(shown === '2.0 lb+9.4 lb | 41 m | $17,900 | Heat 4 | 3 loads', shown);
      expect(FISH_IDS.length === 4, 'a new fish shows up by itself');
    },
  },
  {
    name: 'corkboard (#793): old and damaged saves load, and good records survive',
    run: () => {
      expect(migrateCareerSave({}).notoriety === undefined, 'a save from before records has none');
      const old = migrateCareerSave({ notoriety: { bestJumpM: 30, highestHeatEscaped: 2, biggestScore: 5000, seq: 1, dispatches: [{ id: 1, text: 'SCANNER', day: 1 }] } });
      expect(old.notoriety?.bestJumpM === 30 && old.notoriety.dispatches.length === 1 && corkNotes(old)[4].lines.length === 0, 'one from before streaks keeps what it had');
      const hurt = migrateCareerSave({ notoriety: { bestJumpM: 'far', highestHeatEscaped: 3, cleanBankTake: -5, bestReturnStreak: null, dispatches: 'x' } });
      expect(hurt.notoriety?.highestHeatEscaped === 3 && hurt.notoriety.bestJumpM === 0 && Array.isArray(hurt.notoriety.dispatches), 'damage costs only the damaged part');
      expect(corkNotes(hurt).filter((n) => n.lines.length).length === 1, 'and never shows as a record');
      expect(migrateCareerSave({ notoriety: 7 }).notoriety === undefined, 'nonsense is dropped');
    },
  },
  {
    name: 'corkboard (#793): return loads in a row count up, and any other load ends the run',
    run: (h) => {
      const s = h.sim, me = s.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const vanId = h.cheatGiveVehicle('van'), van = s.vehicles.find((v) => v.id === vanId)!;
      const deliver = (chained: boolean) => {
        me.vehicleId = null;
        van.driverId = null;
        h.menu('freight:0');
        const job = s.career.activeFreightJob!;
        if (chained) job.returnLoadBonus = 1.15;
        const [pallet] = s.items.filter((i) => i.freightJobId === job.id);
        van.trunkOpen = true;
        expect(giveItemToAgent(me, pallet), 'lift the pallet');
        me.activeSlot = me.slots.indexOf(pallet.id);
        expect(loadOrUnloadVehicleTrunk(me, van, s.items).ok, 'load the pallet');
        me.vehicleId = van.id;
        van.driverId = me.id;
        for (const id of [job.pickupNodeId, job.dropoffNodeId]) {
          const n = s.city.freightNodes.find((x) => x.id === id)!;
          h.cheatTeleport(n.x, n.z, n.baseY);
          h.wait(0.15);
        }
        expect(!s.career.activeFreightJob, 'the load should be delivered');
      };
      deliver(false);
      expect(lines(h, 'freight') === '', 'a plain load is no streak');
      deliver(true);
      deliver(true);
      expect(lines(h, 'freight') === 'In a row 2 loads', lines(h, 'freight'));
      deliver(false);
      deliver(true);
      expect(lines(h, 'freight') === 'In a row 2 loads' && s.career.notoriety?.returnStreak === 1, 'the best run stays up while a new one starts');
    },
  },
  ...[true, false].map((quiet) => ({
    name: `corkboard (#793): the bank vault with the alarm ${quiet ? 'jammed is a clean take' : 'ringing is not'}`,
    run: (h: AgentHarness) => {
      const { sim } = h, me = sim.getLocalAgent(), node = sim.city.heistNodes.find((n) => n.id === 'heist_bank_vault')!;
      if (me.vehicleId) h.press('enter_exit');
      h.cheatTeleport(node.x, node.z, node.baseY);
      if (node.requiredTool) h.cheatGiveTool(node.requiredTool);
      me.utilityBelt.jammer = quiet;
      me.masked = true;
      h.press('interact');
      h.wait(node.durationSec + 0.3);
      expect(sim.career.notoriety?.biggestScore === node.rewardValue, 'the vault should be cracked');
      expect(lines(h, 'score') === (quiet ? 'Bank vault $26,000' : ''), `clean take: ${lines(h, 'score')}`);
    },
  })),
  ...(['quiet', 'rung', 'watched'] as const).map((how) => ({
    name: `corkboard (#793): a Gem Exchange robbery ${{ quiet: 'with the wires cut counts what left the store, once it closes', rung: 'with the bell rung is no clean take', watched: 'you took nothing from is not yours' }[how]}`,
    run: (h: AgentHarness) => {
      const { sim } = h, { store } = sim.robbery, me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const shell = sim.city.buildings.find((b) => b.id === GEM_ID)!;
      h.cheatTeleport(shell.x, shell.z, shell.baseY);
      store.state.crew = [];
      const who = how === 'watched' ? 'a_friend' : sim.roomSync.peerId;
      if (how !== 'rung') cutWires(store, (a) => store.act(who, a));
      const tray = store.state.cases.findIndex((c) => c.tray);
      for (const act of ['smash', 'small', 'tray'] as const) store.act(who, { do: act, i: tray });
      // a second big tray is dropped on the floor and stays behind
      const left = store.state.cases.findIndex((c) => c.tray);
      for (const act of ['smash', 'tray'] as const) store.act('a_friend', { do: act, i: left });
      store.act('a_friend', { do: 'drop', pos: { x: shell.x, y: 0, z: shell.z }, value: 4000 });
      h.wait(how === 'rung' ? 13 : 1);
      expect(store.ringing === (how === 'rung'), 'the bell');
      atHome(h);
      expect(lines(h, 'score') === '', 'nothing counts until the store has closed');
      store.state.empty = how === 'rung' ? 178 : 58; // seconds with nobody inside
      h.wait(4);
      expect(store.state.closed > 0, 'the store should have closed');
      expect(lines(h, 'score') === (how === 'quiet' ? 'Gem Exchange $4,900' : ''), `clean take: ${lines(h, 'score')}`);
    },
  })),
];
