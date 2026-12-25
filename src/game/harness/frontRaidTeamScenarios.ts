import { raidStatus } from '../modes/frontRaid';
import { saveCareerToStorage } from '../modes/economy';
import { isRaidCrew, raidPlan } from '../sim/frontRaidTeam';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const ID = 'front_laundromat';

/** Owns the laundromat with $5,000 in its safe and a raid starting now; the player is at the hideout, out of the way */
function raided(h: AgentHarness, safe = 5000) {
  const c = h.sim.career;
  Object.assign(c, { ownedFrontIds: [], frontSafes: {}, launderedTodayByFront: {}, activeRaid: null, heat: 0, dirtyCash: 0, bankCash: 0 });
  h.cheatFrontRaid(ID, safe);
  h.wait(0.1);
  const front = h.sim.city.frontBusinesses.find((f) => f.id === ID)!;
  const officers = () => h.sim.agents.filter((a) => isRaidCrew(a.id));
  const cruiser = () => h.sim.vehicles.find((v) => isRaidCrew(v.id));
  const said = (re: RegExp) => h.sim.sandbox.eventLog.some((e) => re.test(e.text));
  /** Waits (up to `max` s) until `done` holds; returns the seconds it took */
  const until = (done: () => boolean, max: number, what: string): number => {
    for (let t = 0; t <= max; t += 0.5) {
      if (done()) return t;
      h.wait(0.5);
    }
    throw new Error(`${what} didn't happen in ${max} s (raid ${JSON.stringify(c.activeRaid)})`);
  };
  return { c, front, officers, cruiser, said, until };
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'front raid (#517): every Front has a curb and a safe for the police in its Site',
    run: (h) => {
      for (const f of h.sim.city.frontBusinesses) {
        const plan = raidPlan(h.sim.city, f);
        expect(plan && plan.walkIn.length >= 3 && plan.roadIn.length >= 2, `${f.id} needs raid_curb and raid_safe nodes`);
      }
    },
  },
  {
    name: 'front raid (#517): police drive up, walk in to the safe, and take the cash after 120 s at it',
    run: (h) => {
      const { c, front, officers, cruiser, said, until } = raided(h);
      const plan = raidPlan(h.sim.city, front)!;
      expect(cruiser() && officers().length === 2 && officers().every((a) => a.isPolice && a.vehicleId === cruiser()!.id), 'a cruiser with two officers sets off');
      expect(raidStatus(c.activeRaid!, c).startsWith('POLICE ON THE WAY'), `the HUD says they're coming: ${raidStatus(c.activeRaid!, c)}`);
      const drive = until(() => c.activeRaid?.stage !== 'coming', 60, 'the cruiser arriving');
      const car = cruiser()!;
      expect(Math.hypot(car.pos.x - plan.curb.x, car.pos.z - plan.curb.z) < 8 && drive > 3, `it parks at the curb after a drive (${drive} s, ${car.pos.x.toFixed(1)},${car.pos.z.toFixed(1)})`);
      expect(officers().every((a) => !a.vehicleId), 'both officers get out');
      until(() => c.activeRaid?.stage === 'at_safe', 40, 'an officer reaching the safe');
      const b = h.sim.city.buildings.find((x) => x.id === front.buildingId)!;
      const inside = (p: { x: number; z: number }) => Math.abs(p.x - b.x) < b.width / 2 && Math.abs(p.z - b.z) < b.depth / 2;
      expect(officers().every((a) => inside(a.pos)), 'both officers are inside the laundromat');
      expect(raidStatus(c.activeRaid!, c).includes('POLICE AT THE SAFE') && raidStatus(c.activeRaid!, c).includes('$5,000'), `the HUD shows the clock and the stake: ${raidStatus(c.activeRaid!, c)}`);
      h.wait(60);
      expect(c.activeRaid && c.frontSafes[ID]?.dirty === 5000, 'half way, nothing is taken yet and nothing launders');
      until(() => !c.activeRaid, 70, 'the officer opening the safe');
      expect(!c.frontSafes[ID] && c.dirtyCash === 0 && said(/^RAID LOST at Spin-Cycle Laundromat: police seized \$5,000 from the safe/), 'the safe is seized and the player is told');
      expect(h.sim.frontRaid.seized.get(ID) === 5000, 'the counter remembers what was taken');
      // they leave: walk out, drive off, and are gone once out of sight
      until(() => !cruiser() && officers().length === 0, 120, 'the raid team leaving');
    },
  },
  {
    name: 'front raid (#517): the counter shows SEIZED after a lost raid, and standing at the Front no longer ends a raid',
    run: (h) => {
      const { c, front, until } = raided(h, 3000);
      h.press('enter_exit');
      h.cheatTeleport(front.x, front.z + 1);
      h.wait(12); // the old rule: 8 s within 14 m ended the raid
      expect(c.activeRaid, 'just standing there no longer beats a raid');
      until(() => !c.activeRaid, 200, 'the raid ending');
      h.press('interact');
      const shown = h.sim.getSnapshot().screen?.front;
      expect(shown?.seized === 3000 && !shown.raid, `the register shows what the police took: ${JSON.stringify(shown)}`);
    },
  },
  {
    name: 'front raid (#517): the officers push the door open as they come to it, going in and coming out',
    run: (h) => {
      const { c, officers, cruiser } = raided(h);
      const door = h.sim.doors.find((d) => d.def.buildingId === 'bldg_front_laundromat' && d.def.kind === 'swing')!;
      const { def } = door;
      let crossings = 0, out = false;
      const watch = () => {
        for (const a of officers()) {
          if (a.vehicleId) continue;
          const dx = a.pos.x - def.x, dz = a.pos.z - def.z;
          const across = dx * def.nx + dz * def.nz, along = -dx * def.nz + dz * def.nx;
          if (Math.abs(across) > 0.3 || Math.abs(along) > def.width / 2) continue;
          crossings++;
          expect(Math.abs(door.open) > 0.5, `the door should be open as ${a.name} steps through it (open ${door.open.toFixed(2)}, ${across.toFixed(2)} m from it)`);
        }
      };
      for (let t = 0; t < 90 && c.activeRaid?.stage !== 'at_safe'; t += 1 / 60) { h.wait(1 / 60); watch(); }
      expect(crossings > 0, 'both officers should have walked in through the door');
      const inward = crossings;
      c.activeRaid = null; // called off: they walk back out to the cruiser
      for (let t = 0; t < 60 && !out; t += 1 / 60) { h.wait(1 / 60); watch(); out = officers().every((a) => a.vehicleId) || !cruiser(); }
      expect(crossings > inward, 'and back out through it');
    },
  },
  {
    name: 'front raid (#517): cash already laundered into the Bank is untouched',
    run: (h) => {
      const { c, until } = raided(h, 2000);
      c.bankCash = 9000;
      c.dirtyCash = 700;
      until(() => !c.activeRaid, 220, 'the raid ending');
      expect(c.bankCash === 9000 && c.dirtyCash === 700 && !c.frontSafes[ID], `only the safe is taken (bank ${c.bankCash}, pockets ${c.dirtyCash})`);
    },
  },
  {
    name: 'front raid (#517): emptying the safe first and getting away beats the raid',
    run: (h) => {
      const { c, front, officers, cruiser, said, until } = raided(h, 4500);
      h.press('enter_exit');
      h.cheatTeleport(front.x, front.z + 1);
      h.press('interact');
      const view = h.sim.getSnapshot().screen;
      expect(view?.main?.action === 'empty' && view.front?.raid?.stage === 'coming', `the register offers to empty the safe: ${JSON.stringify(view?.main)}`);
      h.use();
      expect(c.dirtyCash === 4500 && !c.frontSafes[ID] && c.activeRaid?.emptied, `the cash is on the player (${c.dirtyCash})`);
      expect(raidStatus(c.activeRaid!, c).includes('GET AWAY'), `the HUD says to get away: ${raidStatus(c.activeRaid!, c)}`);
      h.wait(2);
      expect(c.activeRaid, 'still on while the player is at the Front');
      h.cheatTeleport(front.x + 30, front.z + 40);
      h.wait(1);
      expect(!c.activeRaid && said(/^RAID BEATEN: you got away/) && c.dirtyCash === 4500 && c.heat === 0, 'getting away beats it and keeps the cash');
      until(() => !cruiser() && officers().length === 0, 150, 'the raid team leaving');
    },
  },
  {
    name: 'front raid (#517): downing the officer at the safe stops the clock, the other carries on; downing both beats it for Heat',
    run: (h) => {
      const { c, officers, said, until } = raided(h, 5000);
      const corner = h.sim.city.roadGraph.find((n) => n.id === 'n_mc')!; // in town: the Outskirts would cool the Heat
      h.cheatTeleport(corner.x, corner.z);
      until(() => c.activeRaid?.stage === 'at_safe' && c.activeRaid.working === true, 90, 'an officer at the safe');
      h.wait(10);
      const left = c.activeRaid!.timeRemainingSec;
      expect(left < 112 && left > 105, `the clock runs while they work (${left})`);
      const [first, second] = officers();
      first.health = 0;
      first.alive = false;
      h.wait(0.5);
      expect(c.heat === 1 && !c.activeRaid!.working && raidStatus(c.activeRaid!, c).startsWith('SAFE TIMER STOPPED'), `downing them stops the clock for Heat (heat ${c.heat})`);
      const paused = c.activeRaid!.timeRemainingSec;
      until(() => c.activeRaid?.working === true, 15, 'the other officer taking over');
      expect(Math.abs(c.activeRaid!.timeRemainingSec - paused) < 0.6 && said(/^Another officer is going for the safe/), 'the clock carries on from where it stopped');
      second.health = 0;
      second.alive = false;
      h.wait(0.5);
      expect(!c.activeRaid && h.sim.career.heat === 2 && c.frontSafes[ID]?.dirty === 5000 && said(/^RAID BEATEN at Spin-Cycle Laundromat: the raiding officers are down, and \$5,000 is still in the safe/),
        `beaten: the cash stays in the safe (heat ${h.sim.career.heat}, safe ${c.frontSafes[ID]?.dirty})`);
      h.wait(5);
      expect((c.frontSafes[ID]?.loadSec ?? 0) > 0 || c.bankCash > 0, 'laundering carries on');
    },
  },
  {
    name: 'front raid (#517): a reload clears the raid team, keeps the safe, and a raid still in the save picks up at the safe',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 7 });
      const { c, until } = raided(h, 5000);
      until(() => c.activeRaid?.stage === 'at_safe', 90, 'an officer at the safe');
      h.wait(5);
      const left = c.activeRaid!.timeRemainingSec;
      saveCareerToStorage(c);
      h.dispose();
      h = new AgentHarness({ seed: 7 });
      const after = h.sim.career;
      expect(after.frontSafes[ID]?.dirty === 5000, 'the safe keeps its cash over a reload');
      expect(!h.sim.agents.some((a) => isRaidCrew(a.id)) && !h.sim.vehicles.some((v) => isRaidCrew(v.id)) || after.activeRaid, 'no raid team is left behind without a raid');
      // the save rule is #503's: if the raid is still there (as it is once #503 lands), the officers are back at the safe at once
      after.activeRaid ??= { ...c.activeRaid!, timeRemainingSec: left };
      h.wait(0.5);
      expect(after.activeRaid?.stage === 'at_safe' && after.activeRaid.working, `the officers are back at the safe: ${JSON.stringify(after.activeRaid)}`);
      expect(h.sim.agents.filter((a) => isRaidCrew(a.id)).length === 2, 'two officers, not four');
      const took = (() => { for (let t = 0; t < 130; t += 0.5) { if (!after.activeRaid) return t; h.wait(0.5); } return Infinity; })();
      expect(Math.abs(took - left) < 2 && !after.frontSafes[ID], `it finishes on the clock it had (${took} s for ${left.toFixed(1)} s)`);
      h.dispose();
    }),
  },
];
