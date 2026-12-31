import { validateClientMessage } from '../../../server/validators';
import { GARBAGE_BINS } from '../data/garbageRoute';
import { CELL_HALF, cellDoorId } from '../data/policeStation';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState } from '../data/types';
import { advanceWorkDay, bankFrozen, cleanFunds, depositWallet, migrateCareerSave, payClean, withdrawFromBank } from '../modes/economy';
import { mendCareer } from '../modes/saveGuard';
import { ownMarkers } from '../render/ownMarkers';
import { BREAK_OUT } from '../sim/breakOut';
import { BOND_MIN, bondFor, SERVICE_LITTER, SERVICE_PIN } from '../sim/custody';
import { allCollectableLitter } from '../sim/garbageHustle';
import { SavedSession } from '../sim/savedSession';
import { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';
import { leaveCell } from './leaveCell';
import { withSavedCareer } from './saveFixture';

/** The cell, the bond and community service (#804). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const me = (h: AgentHarness) => h.sim.getLocalAgent();
const arrest = (h: AgentHarness) => (h.sim as unknown as { triggerBusted(a: AgentState): void }).triggerBusted(me(h));
const broke = (h: AgentHarness, wallet = 0, bank = 0) => Object.assign(h.sim.career, { cleanCash: wallet, bankCash: bank });
const TICK = 1 / 60;
const last = (h: AgentHarness) => h.sim.sandbox.eventLog[0]?.text ?? '';
const cellOf = (h: AgentHarness, a = me(h)) => [1, 2, 3].find((n) => {
  const c = resolveCityPlacementVec3(h.sim.city, `police_cell_${n}`);
  return Math.abs(a.pos.x - c.x) < CELL_HALF.x && Math.abs(a.pos.z - c.z) < CELL_HALF.z;
}) ?? 0;
const service = (h: AgentHarness) => {
  h.wait(1);
  h.press('drop');
  expect(h.sim.career.custody?.service && !h.sim.career.custody.cell, `should be on community service: ${last(h)}`);
};

/** Out through the open cell door and the precinct's front doors, on foot */
function walkOut(h: AgentHarness): number {
  const { city } = h.sim;
  const n = cellOf(h);
  const cell = resolveCityPlacementVec3(city, `police_cell_${n}`);
  const { approach } = city.sites.find((s) => s.id === 'bldg_police_hq')!.nodes[`cell_${n}`];
  let sec = 0;
  for (const p of [{ x: cell.x, z: cell.z }, ...[...(approach!.via ?? [])].reverse()]) {
    const away = () => Math.hypot(p.x - me(h).pos.x, p.z - me(h).pos.z);
    for (let t = 0; away() > 0.5; t += 0.1) {
      expect(t < 20, `on the way out: stuck at ${JSON.stringify(me(h).pos)}, going to ${p.x},${p.z}`);
      me(h).yaw = Math.atan2(p.x - me(h).pos.x, p.z - me(h).pos.z);
      h.hold({ throttle: 1 }, 0.1);
      sec += 0.1;
    }
  }
  return sec;
}

/** The autopilot walks straight at a point; where a house is in the way it goes round one side or the other */
function walkTo(h: AgentHarness, to: { x: number; z: number }, radius: number): number {
  let sec = 0;
  for (const aside of [0, 18, -18, 32, -32]) {
    const from = me(h).pos;
    const far = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    if (aside) sec += h.goto(`${(from.x + (aside * (to.z - from.z)) / far).toFixed(2)},${(from.z - (aside * (to.x - from.x)) / far).toFixed(2)}`, { radius: 1.5, timeoutSec: 12 }).simSeconds;
    const r = h.goto(`${to.x.toFixed(2)},${to.z.toFixed(2)}`, { radius, timeoutSec: 90 });
    sec += r.simSeconds;
    if (r.status === 'arrived') return sec;
  }
  throw new Error(`stuck at ${JSON.stringify(me(h).pos)} on the way to ${to.x},${to.z}`);
}

/** The nearest litter still lying in town: what a player who looks round would walk to */
function nextLitter(h: AgentHarness): { id: string; x: number; z: number } {
  const gone = h.sim['collectedLitterIds'] as Set<string>;
  const { x, z } = me(h).pos;
  return allCollectableLitter(h.sim.city).filter((p) => !gone.has(p.id)).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0];
}

/** Finds the litter, then follows the pin to the bin. Returns the seconds it took. */
function doService(h: AgentHarness): number {
  let sec = 0;
  for (let i = h.sim.career.custody!.service!.picked; i < SERVICE_LITTER; i++) {
    expect(h.sim.career.pinnedWaypoint?.label !== SERVICE_PIN, 'nothing points at the litter');
    sec += walkTo(h, nextLitter(h), 2.45);
    expect(h.observe().prompt?.startsWith('[E] Hold to pick up litter'), `litter: ${h.observe().prompt}`);
    h.hold({ interact: true }, 1.3);
    sec += 1.3;
    expect(h.sim.career.custody!.service!.picked === i + 1, `picked ${h.sim.career.custody!.service!.picked}`);
  }
  h.wait(0.1);
  const pin = h.sim.career.pinnedWaypoint;
  expect(pin?.label === SERVICE_PIN, `the bin is pinned: ${pin?.label}`);
  sec += walkTo(h, pin, 3);
  expect(h.observe().prompt === '[E] Drop the bag in the bin', `bin: ${h.observe().prompt}`);
  h.press('interact');
  return sec;
}

/** A game that keeps its save, so it can be closed and opened again */
function savedGame(run: (g: { h: AgentHarness; reload: (killed?: boolean, awayMs?: number) => void }) => void): () => void {
  return () => withSavedCareer(() => {
    let clock = Date.UTC(1986, 5, 1);
    let session!: SavedSession;
    const g = {
      h: null as unknown as AgentHarness,
      reload(killed = false, awayMs = 30_000) {
        if (!killed) session.leave();
        g.h.dispose();
        clock += awayMs;
        open();
      },
    };
    const open = () => {
      g.h = new AgentHarness();
      session = new SavedSession(g.h.sim, () => clock);
      session.start();
      g.h.wait(0.1);
    };
    open();
    try {
      run(g);
    } finally {
      g.h.dispose();
    }
  });
}

export const custodyScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'custody (#804): you wake up inside a cell, on foot, from a car and as a passenger, and can only choose',
    run: (h) => {
      const c = h.sim.career;
      const how: [string, () => void][] = [
        ['in a car', () => expect(h.sim.getLocalVehicle(), 'should start in the car')],
        ['on foot', () => h.cheatTeleport(-54, 60, 0)],
        ['as a passenger', () => { me(h).vehicleId = 'peer:friend_car'; }],
      ];
      for (const [name, prepare] of how) {
        prepare();
        c.heat = 2;
        arrest(h);
        h.wait(0.2);
        expect(cellOf(h) === 1 && !me(h).vehicleId && me(h).insideBuildingId === 'bldg_police_hq', `${name}: in ${cellOf(h)} at ${JSON.stringify(me(h).pos)}`);
        const { custody } = h.sim.getSnapshot();
        expect(custody?.stage === 'cell' && custody.bond >= BOND_MIN, `${name}: the choice is on screen`);
        // walls, bars and the shut door hold in every direction
        for (const yaw of [0, 1, 2, 3, 4, 5, 6]) {
          me(h).yaw = yaw;
          h.hold({ throttle: 1, sprint: true }, 2);
          expect(cellOf(h) === 1, `${name}: got out at yaw ${yaw}: ${JSON.stringify(me(h).pos)}`);
        }
        h.press('enter_exit');
        h.cheatTeleport(0, 0, 0);
        h.wait(0.1);
        expect(cellOf(h) === 1, `${name}: back behind bars`);
        leaveCell(h);
        h.wait(1);
        arrest(h); // again, with the door standing open
        me(h).yaw = Math.PI;
        h.wait(TICK);
        const before = me(h).pos.z;
        h.hold({ throttle: 1, sprint: true }, 2);
        const door = h.sim.doors.find((d) => d.def.id === cellDoorId(1))!;
        expect(door.open === 0 && Math.abs(me(h).pos.z - door.def.z) > 0.2 && me(h).pos.z !== before && cellOf(h) === 1, `${name}: the door is shut again`);
        leaveCell(h);
        walkOut(h);
        expect(!me(h).insideBuildingId, `${name}: outside, at ${JSON.stringify(me(h).pos)}`);
      }
    },
  },
  {
    name: 'custody (#804): the bond follows Heat and goods, always costs more than a hospital bill, and is paid from the Wallet, then the Bank',
    run: (h) => {
      const c = h.sim.career;
      expect(bondFor(0) === BOND_MIN && BOND_MIN > 750 && bondFor(5250) === 5250, 'the floor, and above it the old fine');
      const debt = c.loanSharkDebt;
      c.heat = 0;
      arrest(h);
      broke(h, 300, 1000);
      h.press('interact');
      expect(c.custody?.cell, 'the key you were pressing does not choose for you');
      const { bond } = c.custody.cell;
      expect(bond >= BOND_MIN, `${bond}`);
      c.bankCash = bond;
      h.wait(1);
      h.press('interact');
      expect(!c.custody && Number(c.cleanCash) === 0 && Number(c.bankCash) === 300 && c.loanSharkDebt === debt, `wallet ${c.cleanCash}, bank ${c.bankCash}, debt ${c.loanSharkDebt}`);
      expect(last(h).includes('from your Wallet and Bank') && !bankFrozen(c), last(h));
    },
  },
  {
    name: 'custody (#804): short of the bond, only community service gets you out, and nothing is taken',
    run: (h) => {
      const c = h.sim.career;
      c.heat = 3;
      arrest(h);
      broke(h, 100, 100);
      h.wait(1);
      const view = h.sim.getSnapshot().custody;
      expect(view?.stage === 'cell' && !view.canPay && view.funds === 200, JSON.stringify(view));
      h.press('interact');
      expect(c.custody?.cell && cleanFunds(c) === 200 && last(h).includes("can't cover"), last(h));
      service(h);
      walkOut(h);
    },
  },
  {
    name: 'custody (#804): community service holds your vehicle keys and freezes the Bank until the bag is in a bin',
    run: (h) => {
      const c = h.sim.career;
      const own = h.sim.vehicles.find((v) => v.ownerId === me(h).id && v.isPersonalOwned && v.archetype === 'sedan')!;
      h.press('enter_exit');
      h.cheatTeleport(own.pos.x + 60, own.pos.z, 0);
      arrest(h);
      broke(h, 50, 9000);
      service(h);

      const beside = (v: typeof own) => {
        h.cheatTeleport(v.pos.x + 2.2, v.pos.z, v.pos.y);
        h.wait(0.1);
      };
      beside(own);
      h.press('enter_exit');
      expect(!me(h).vehicleId && last(h).includes('police have your keys'), `my own car: ${last(h)}`);
      expect(cleanFunds(c) === 50 && !payClean(c, 100) && Number(c.bankCash) === 9000, 'the Bank pays for nothing');
      expect(!depositWallet(c, 50).ok && !withdrawFromBank(c, 500).ok && Number(c.bankCash) === 9000, 'no deposit and no withdrawal');
      expect(payClean(c, 20) && c.cleanCash === 30, 'the Wallet still works');

      const hot = h.sim.vehicles.find((v) => v.isStolen && !v.driverId)!;
      beside(hot);
      h.press('enter_exit');
      expect(me(h).vehicleId === hot.id, `a street car still works: ${last(h)}`);
      h.press('enter_exit');

      const money = c.cleanCash + c.bankCash;
      c.custody!.service!.picked = SERVICE_LITTER;
      const bin = GARBAGE_BINS[0];
      h.cheatTeleport(bin.x + 1.5, bin.z, 0);
      h.wait(0.1);
      h.press('interact');
      expect(!c.custody && !bankFrozen(c) && c.cleanCash + c.bankCash === money, `done, and it pays nothing: ${last(h)}`);
      beside(own);
      h.press('enter_exit');
      expect(me(h).vehicleId === own.id, 'the keys are back');
    },
  },
  {
    name: 'custody (#804): the whole bag on foot from the cell takes 1 to 3 minutes, in a vest, and nothing points at the litter',
    run: (h) => {
      h.press('enter_exit');
      arrest(h);
      broke(h);
      h.sim.career.pinnedWaypoint = null;
      service(h);
      const out = walkOut(h);
      const marks = () => ownMarkers(h.sim.city, h.sim.getSnapshot());
      expect(me(h).serviceVest && !marks().some((m) => m.label === SERVICE_PIN), 'in the vest, with no litter on the map');
      const sec = out + doService(h);
      expect(!me(h).serviceVest, 'the vest is off');
      expect(!h.sim.career.custody && !h.sim.career.pinnedWaypoint, `finished: ${last(h)}`);
      expect(sec > 50 && sec < 180, `took ${sec.toFixed(0)} s`);
    },
  },
  {
    name: 'custody (#804): picked-up litter stays gone, and a town picked clean only asks for the bin',
    run: (h) => {
      const gone = h.sim['collectedLitterIds'] as Set<string>;
      const all = allCollectableLitter(h.sim.city);
      for (const p of all.slice(1)) gone.add(p.id);
      arrest(h);
      broke(h);
      me(h).slots = ['a', 'b', 'c']; // full hands are no problem
      service(h);
      expect(gone.size === all.length - 1, 'starting service puts nothing back');
      h.cheatTeleport(all[0].x + 1, all[0].z, 0);
      h.hold({ interact: true }, 1.4);
      const view = h.sim.getSnapshot().custody;
      expect(view?.stage === 'service' && view.picked === 1 && view.bin, `the last piece in town: ${JSON.stringify(view)}`);
      h.cheatTeleport(view.bin.x + 1.5, view.bin.z, 0);
      h.wait(0.1);
      h.press('interact');
      expect(!h.sim.career.custody, `one piece will do: ${last(h)}`);
    },
  },
  {
    name: 'custody (#804): a friend nearby can put litter in your bag, once a piece, and only while you owe one',
    run: () => {
      for (const kind of ['server', 'relay'] as const) coop(kind, (room: CoopRoom) => {
        const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
        room.tick(0.5);
        room.click(b, () => b.press('enter_exit'));
        const picked = () => a.sim.career.custody?.service?.picked;
        const gone = (h: AgentHarness) => h.sim['collectedLitterIds'] as Set<string>;
        room.click(a, () => { broke(a); arrest(a); });
        room.tick(1.2);
        room.click(a, () => a.press('drop'));
        room.tick(0.3);
        const [one, two] = allCollectableLitter(a.sim.city);
        room.click(a, () => a.cheatTeleport(one.x + 8, one.z, 0));
        room.click(b, () => { b.cheatTeleport(one.x + 1, one.z, 0); me(b).slots = [null, null, null]; });
        room.tick(0.6);
        expect(b.observe().prompt === `[E] Hold to pick up litter for ${me(a).name}`, `${kind}: ${b.observe().prompt}`);
        const peer = b.sim.roomSync.peers.get(a.sim.roomSync.peerId);
        expect(peer?.serviceVest && !peer.serviceFull && !me(b).serviceVest, `${kind}: b sees a's vest and wears none`);
        room.tick(1.5, [[b, { interact: true, interactHeld: true }]]);
        room.tick(0.4);
        expect(picked() === 1 && gone(a).has(one.id) && gone(b).has(one.id), `${kind}: in a's bag, ${picked()}`);
        // said again, from too far, or about nothing: no more in the bag
        for (const id of [one.id, two.id, 'nothing']) room.click(b, (sim) => sim.roomSync.sendLitterHelp(a.sim.roomSync.peerId, id));
        room.tick(0.4);
        expect(picked() === 1, `${kind}: still one: ${picked()}`);
        room.click(a, () => { a.sim.career.custody!.service!.picked = SERVICE_LITTER; });
        room.click(b, () => b.cheatTeleport(two.x + 1, two.z, 0));
        room.tick(0.6);
        expect(!b.observe().prompt?.includes(' for '), `${kind}: a full bag takes no more: ${b.observe().prompt}`);
        [a, b].forEach((h) => room.recount(h));
      })();
      for (const bad of [{ to: 'b' }, { to: '../b', litter: 'litter_1' }, { to: 'b', litter: 7 }, { to: 'b', litter: 'x'.repeat(200) }]) {
        expect(!validateClientMessage({ type: 'litter_help', ...bad }).ok, `turned down: ${JSON.stringify(bad)}`);
      }
    },
  },
  {
    name: 'custody (#804): a friend with a lockpick or a crowbar breaks you out of the cell, and you are both wanted',
    run: () => {
      for (const [kind, tool] of [['server', 'lockpick'], ['relay', 'crowbar']] as const) coop(kind, (room: CoopRoom) => {
        const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
        const tag = `${kind}, ${tool}`;
        room.tick(0.5);
        room.click(b, () => { b.press('enter_exit'); b.sim.setPinnedWaypoint(null); });
        room.click(a, () => { broke(a, 100); a.sim.career.heat = 2; arrest(a); });
        room.tick(1.2);
        const view = () => a.sim.getSnapshot().custody;
        let v = view();
        expect(v?.stage === 'cell' && !v.waiting && v.crew.join() === me(b).name, `${tag}: b could come: ${JSON.stringify(v)}`);
        room.click(a, () => a.press('hand_off'));
        room.tick(0.5);
        v = view();
        expect(v?.stage === 'cell' && v.waiting, `${tag}: a waits`);
        expect(b.sim.sandbox.eventLog.some((e) => e.text.includes(`${me(a).name} is in a police cell`)), `${tag}: b hears of it`);
        expect(b.sim.career.pinnedWaypoint?.label.includes('CELL'), `${tag}: and it is on b's map`);

        const n = cellOf(a);
        const door = (h: AgentHarness) => h.sim.doors.find((d) => d.def.id === cellDoorId(n))!;
        const { def } = door(b);
        room.click(b, () => { Object.assign(me(b).utilityBelt, { lockpick: false, crowbar: false }); b.cheatTeleport(def.x, def.z - 1.2, 0); });
        room.tick(0.5);
        expect(b.observe().prompt?.includes('bring a Lockpick'), `${tag}: empty hands: ${b.observe().prompt}`);
        room.tick(3, [[b, { interact: true, interactHeld: true }]]);
        expect(a.sim.career.custody?.cell && door(b).open === 0, `${tag}: bare hands open nothing`);
        v = view();
        expect(v?.stage === 'cell' && v.atDoor === me(b).name, `${tag}: a sees b at the door`);

        me(b).utilityBelt[tool] = true;
        room.tick(0.1);
        const need = tool === 'lockpick' ? BREAK_OUT.pickSec : BREAK_OUT.prySec;
        room.tick(need - 1, [[b, { interact: true, interactHeld: true }]]);
        expect(a.sim.career.custody?.cell, `${tag}: not yet`);
        expect(b.sim.career.heat === (tool === 'crowbar' ? BREAK_OUT.heat : 0), `${tag}: only a crowbar is heard: ${b.sim.career.heat}`);
        room.tick(0.2); // let go: from the start again
        room.tick(2, [[b, { interact: true, interactHeld: true }]]);
        expect(a.sim.career.custody?.cell, `${tag}: letting go starts it over`);
        room.tick(0.2);
        room.tick(need + 0.2, [[b, { interact: true, interactHeld: true }]]);
        room.tick(0.5);
        expect(!a.sim.career.custody && a.sim.career.cleanCash === 100, `${tag}: free, with no bond and no service`);
        expect(a.sim.career.heat >= BREAK_OUT.heat && b.sim.career.heat >= BREAK_OUT.heat, `${tag}: both wanted: ${a.sim.career.heat}, ${b.sim.career.heat}`);
        expect(!b.sim.career.pinnedWaypoint, `${tag}: the pin on the cell is gone`);
        expect(!a.sim.quickCab.cab, `${tag}: no cab waits for a fugitive`);
        for (const h of [a, b]) expect(door(h).open > 0.9, `${tag}: the door stands open for both`);
        walkOut(a);
        [a, b].forEach((h) => room.recount(h));
      })();
    },
  },
  {
    name: 'custody (#804): a break-out needs a friend at your door; alone or from afar nothing opens, and old service stays owed',
    run: () => {
      const alone = new AgentHarness();
      try {
        broke(alone);
        arrest(alone);
        alone.wait(1);
        alone.press('hand_off');
        const v = alone.sim.getSnapshot().custody;
        expect(v?.stage === 'cell' && !v.waiting && !v.crew.length && last(alone).startsWith('Nobody'), `alone: ${last(alone)}`);
        alone.press('drop');
        expect(alone.sim.career.custody?.service, 'and the other ways out still work');
      } finally {
        alone.dispose();
      }
      coop('server', (room: CoopRoom) => {
        const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
        room.tick(0.5);
        room.click(b, () => b.press('enter_exit'));
        room.click(a, () => { broke(a); a.sim.career.custody = { service: { picked: 2 } }; arrest(a); });
        room.tick(1);
        const call = () => room.click(b, (sim) => sim.roomSync.sendBreakOut(a.sim.roomSync.peerId));
        call();
        room.tick(0.4);
        expect(a.sim.career.custody?.cell, 'said from across town: nothing opens');
        const { def } = b.sim.doors.find((d) => d.def.id === cellDoorId(cellOf(a)))!;
        room.click(b, () => b.cheatTeleport(def.x, def.z - 1.2, 0));
        room.tick(0.5);
        call();
        room.tick(0.4);
        const c = a.sim.career.custody;
        expect(c && !c.cell && c.service?.picked === 2, `out, with the earlier service still owed: ${JSON.stringify(c)}`);
        [a, b].forEach((h) => room.recount(h));
      })();
      for (const bad of [{}, { to: '../b' }, { to: 7 }]) expect(!validateClientMessage({ type: 'break_out', ...bad }).ok, `turned down: ${JSON.stringify(bad)}`);
    },
  },
  {
    name: 'custody (#804): a new day keeps the keys held and leaves a frozen Bank alone',
    run: savedGame((g) => {
      arrest(g.h);
      broke(g.h, 0, 9000);
      service(g.h);
      g.reload(false, 5 * 60 * 60 * 1000); // too long ago to pick up where you were: a new login at home
      g.h.wait(0.2);
      const c = g.h.sim.career;
      expect(c.custody?.service, 'still on service');
      expect(!me(g.h).vehicleId, 'not at the wheel of your own car');
      for (let i = 0; i < 3; i++) advanceWorkDay(c, g.h.sim.city, () => {}, () => 1);
      expect(c.bankCash === 9000, `Bank ${c.bankCash}`);
    }),
  },
  {
    name: 'custody (#804): dying in the cell, or another arrest there, changes nothing; another arrest on service puts you back in',
    run: (h) => {
      const c = h.sim.career;
      arrest(h);
      broke(h);
      h.wait(0.2);
      const { bond } = c.custody!.cell!;
      me(h).health = 0;
      h.wait(0.5);
      expect(cellOf(h) && me(h).health > 0 && me(h).alive && c.custody?.cell?.bond === bond, `after dying: cell ${cellOf(h)}, health ${me(h).health}`);
      c.heat = 5;
      arrest(h);
      h.wait(0.2);
      expect(c.custody?.cell?.bond === bond && c.heat === 0, 'the same bond, and no Heat in here');
      service(h);
      c.custody!.service!.picked = 4;
      h.cheatTeleport(-54, 60, 0);
      arrest(h);
      h.wait(0.2);
      expect(cellOf(h) && c.custody?.cell && c.custody.service?.picked === 4, 'back in a cell, with the bag you had');
      const view = h.sim.getSnapshot().custody;
      expect(view?.stage === 'cell' && view.frozen && !me(h).serviceVest, 'the choice says the Bank is frozen');
      // paying this bond does not buy off the earlier service
      broke(h, c.custody.cell.bond, 5000);
      h.wait(1);
      h.press('interact');
      expect(!c.custody.cell && c.custody.service?.picked === 4 && bankFrozen(c), 'the first bag is still owed');
      c.heat = 0;
      arrest(h);
      broke(h);
      service(h);
      expect(c.custody.service.picked < 1, 'choosing service again is a new bag');
    },
  },
  {
    name: 'custody (#804): a reload or a crash keeps you in the cell, then on your service, and an old save loads free',
    run: savedGame((g) => {
      me(g.h).slots = [null, null, null]; // no duffel
      arrest(g.h);
      broke(g.h);
      g.h.wait(0.5);
      for (const killed of [false, true]) {
        g.reload(killed);
        g.h.wait(0.2);
        expect(cellOf(g.h) && g.h.sim.career.custody?.cell, `killed ${killed}: in a cell at ${JSON.stringify(me(g.h).pos)}`);
      }
      broke(g.h, 0, 700);
      service(g.h);
      g.h.wait(0.2);
      g.reload(true);
      expect(!g.h.sim.career.custody?.cell && g.h.sim.career.custody?.service?.picked === 0, 'out, and on service');
      // closed while still standing in the cell: the door lets you out
      if (cellOf(g.h)) walkOut(g.h);
      const spot = nextLitter(g.h);
      g.h.cheatTeleport(spot.x + 0.5, spot.z, 0);
      g.h.hold({ interact: true }, 1.3);
      expect(g.h.sim.career.custody!.service!.picked > 0, 'one in the bag');
      g.reload();
      expect(Number(g.h.sim.career.custody?.service?.picked) === 1 && bankFrozen(g.h.sim.career), 'the bag and the freeze are saved');

      const old = migrateCareerSave({ cleanCash: 100 });
      expect(old && !old.custody && !bankFrozen(old), 'an old save has no custody');
      const bad = mendCareer({ custody: { cell: { n: 9, bond: 'x' }, service: { picked: -4 } } }, {}) as { custody?: { cell?: unknown; service?: unknown } };
      expect(!bad.custody?.cell && !bad.custody?.service, `damaged custody lets you go: ${JSON.stringify(bad.custody)}`);
    }),
  },
  {
    name: 'custody (#804): two friends get a cell each, a third and fourth share, and a disconnect does not let anyone out',
    run: coop('server', (room: CoopRoom) => {
      const names = ['a', 'b', 'c', 'd'];
      const all = names.map((n) => room.join(n, { delayMs: 40 }));
      room.tick(0.5);
      for (const h of all) {
        room.click(h, () => { broke(h); arrest(h); });
        room.tick(0.6);
      }
      const cells = all.map((h) => cellOf(h));
      expect(cells.slice(0, 3).join() === '1,2,3' && cells[3] > 0, `cells ${cells}`);
      const [p, q] = [all[cells.indexOf(cells[3])], all[3]].map((h) => me(h).pos);
      expect(Math.hypot(p.x - q.x, p.z - q.z) > 0.7, 'side by side, not in each other');

      // one of the two sharing gets out; the other stays behind the same door
      const [a, , , d] = all;
      room.click(d, () => d.press('drop'));
      room.tick(1.2);
      room.click(d, () => d.press('drop'));
      room.tick(0.3);
      expect(d.sim.career.custody?.service && a.sim.career.custody?.cell, 'd is out, a is not');
      for (const yaw of [0, 1.57, 3.14, 4.71]) {
        me(a).yaw = yaw;
        room.tick(1.5, [[a, { throttle: 1 }]]);
      }
      expect(cellOf(a) === cells[0], 'a is still in');
      room.drop(a);
      room.tick(2);
      expect(a.sim.career.custody?.cell && cellOf(a), 'no connection, still in');
      room.back(a);
      room.tick(1);
      room.click(a, () => a.press('drop'));
      room.tick(0.5);
      expect(a.sim.career.custody?.service && a.sim.doors.find((x) => x.def.id === cellDoorId(cells[0]))!.open > 0, 'and out by the same door');
      all.forEach((h) => room.recount(h));
    }) as () => void,
  },
];
