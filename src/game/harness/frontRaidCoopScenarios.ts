import { GUNS } from '../data/gunConfig';
import type { AgentState, VehicleState } from '../data/types';
import { FriendOfficers, SharedOfficers } from '../sim/friendOfficers';
import { isRaidCrew, raidPlan } from '../sim/frontRaidTeam';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { SavedSession } from '../sim/savedSession';
import { SharedPolice } from '../sim/sharedPolice';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/** Friends are part of a Front Raid (#517): they see the police in the shop and can stop them, and the owner's game keeps the score. */

const ID = 'front_laundromat';
const SAFE = 5000;

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const distXZ = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const crew = (h: AgentHarness) => h.sim.agents.filter((a) => isRaidCrew(a.id));
const cruiser = (h: AgentHarness) => h.sim.vehicles.find((v) => v.id === h.sim.frontRaid.carId);
/** What `h` sees of `owner`'s raid */
const seenOfficer = (h: AgentHarness, owner: string, id: string) => h.sim.friendOfficers.people.find((p) => p.id === FriendOfficers.key(owner, id));
const seenCruiser = (h: AgentHarness, owner: string, id: string) => h.sim.friendCruisers.cars.find((v) => v.id === `cop_${owner}_${id}`);
/** Every police car of `owner`'s raid that `h` sees: the precinct's own cruisers answer a raid too */
const raidCars = (h: AgentHarness, owner: string) => h.sim.friendCruisers.cars.filter((v) => v.id.startsWith(`cop_${owner}_raid_`)).length;
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));

function onFoot(h: AgentHarness, at: { x: number; z: number }, yaw = 0): void {
  const car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0 });
  me(h).vehicleId = null;
  h.cheatTeleport(at.x, at.z, 0, yaw);
}

/** `a` owns the laundromat with $5,000 in its safe; the police have just parked there, or are at the safe already. `a` is at home, far away. */
function raid(room: CoopRoom, a: AgentHarness, stage: 'coming' | 'inside' | 'at_safe') {
  a.sim.setPlayerName('Vinnie');
  onFoot(a, me(a).pos); // looking away from town
  const c = a.sim.career;
  Object.assign(c, { ownedFrontIds: [], frontSafes: {}, launderedTodayByFront: {}, heat: 0, dirtyCash: 0 });
  room.click(a, () => a.cheatFrontRaid(ID, SAFE));
  c.activeRaid!.stage = stage;
  room.recount(a);
  room.tick(0.5);
  const plan = raidPlan(a.sim.city, a.sim.city.frontBusinesses.find((f) => f.id === ID)!)!;
  const [door, turn, safe] = plan.walkIn.slice(-3);
  return { c, plan, safe, office: { x: door.x + (turn.x - door.x) * 0.6, z: door.z + (turn.z - door.z) * 0.6 } };
}

/** `h` shoots the officer `id` of `owner`'s raid until they fall there */
function shootDown(room: CoopRoom, h: AgentHarness, owner: AgentHarness, id: string, from: { x: number; z: number }): void {
  const agent = me(h), name = room.player(owner).name;
  onFoot(h, from);
  agent.masked = true;
  agent.slots = [null, null, null];
  agent.activeSlot = 0;
  const gun = createItem('sidearm', agent.pos);
  h.sim.items.push(gun);
  giveItemToAgent(agent, gun);
  const alive = () => owner.sim.agents.some((a) => a.id === id && a.alive);
  for (let shots = 0; shots < 12 && alive(); shots++) {
    gun.ammo = GUNS.sidearm.magazine;
    room.tick(0.3);
    const target = seenOfficer(h, name, id);
    expect(target, `${room.player(h).name} should see ${id}`);
    const dx = target.pos.x - agent.pos.x, dz = target.pos.z - agent.pos.z;
    agent.yaw = Math.atan2(dx, dz);
    agent.pitch = Math.atan2(target.pos.y + 1.1 - (agent.pos.y + 1.55), Math.hypot(dx, dz));
    h.press('fire');
    room.tick(0.2);
  }
  expect(!alive(), `${id} should be down in ${name}'s game`);
}

export const frontRaidCoopScenarios: { name: string; run: () => void }[] = [
  {
    name: 'front raid co-op (#517): friends hear of a raid, and see the cruiser and both officers walk in through the door to the safe',
    run: coop('server', (room) => {
      const [a, b, c] = ['a', 'b', 'c'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(0.5);
      const { plan, safe, office } = raid(room, a, 'coming');
      expect([b, c].every((h) => said(h, "raid Vinnie's Spin-Cycle Laundromat")), 'friends should be told of the raid');
      const real = cruiser(a)!, officers = crew(a);
      for (const h of [b, c]) {
        const car = seenCruiser(h, 'a', real.id);
        expect(car?.sirenActive && distXZ(car.pos, real.pos) < 3, `${room.player(h).name} should see the cruiser coming, siren on`);
      }
      // on to the forecourt (the drive itself is the single-player scenario's)
      onFoot(b, office);
      Object.assign(real, { pos: { ...plan.curb }, yaw: plan.curb.yaw, speed: 0, vel: { x: 0, y: 0, z: 0 } });
      room.tick(0.5);
      expect(officers.length === 2 && officers.every((o) => !o.vehicleId), 'both officers are out');
      const door = (h: AgentHarness) => h.sim.doors.find((d) => d.def.buildingId === 'bldg_front_laundromat' && d.def.kind === 'swing')!;
      const { def } = door(b);
      let through = 0;
      for (let t = 0; t < 40 && !a.sim.career.activeRaid!.working; t += 0.1) {
        room.tick(0.1);
        for (const h of [b, c]) for (const o of officers) {
          const seen = seenOfficer(h, 'a', o.id);
          expect(seen?.alive && seen.isPolice && distXZ(seen.pos, o.pos) < 0.8, `${room.player(h).name} should have ${o.name} where a has them`);
          const dx = seen.pos.x - def.x, dz = seen.pos.z - def.z;
          if (Math.abs(dx * def.nx + dz * def.nz) > 0.3 || Math.abs(dz * def.nx - dx * def.nz) > def.width / 2) continue;
          through++;
          expect(Math.abs(door(h).open) > 0.5, `the door should be open in ${room.player(h).name}'s game as ${o.name} steps through it (${door(h).open.toFixed(2)})`);
        }
      }
      expect(through > 0, 'friends see them go through the door');
      room.tick(1);
      for (const h of [b, c]) {
        expect(officers.every((o) => distXZ(seenOfficer(h, 'a', o.id)!.pos, safe) < 1.5), `${room.player(h).name} should see both at the safe`);
        expect(distXZ(seenCruiser(h, 'a', real.id)!.pos, real.pos) < 0.5, 'and the cruiser waiting outside');
        expect(!crew(h).length && !h.sim.career.activeRaid, 'the raid itself is run in one game only');
      }
      room.recount(a);
    }),
  },
  ...(['server', 'relay'] as const).map((link) => ({
    name: `front raid co-op (#517): a friend takes both officers down, the owner's safe keeps its cash, and the raid is over for both (${link})`,
    run: coop(link, (room) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
      b.sim.setPlayerName('Marisol');
      room.tick(0.5);
      const { c, office } = raid(room, a, 'at_safe');
      room.tick(2);
      const friendHeat = b.sim.career.heat;
      const real = cruiser(a)!, [first, second] = crew(a);
      const left = c.activeRaid!.timeRemainingSec;
      expect(left < 119, `the officer should be working on the safe, ${left} s left`);
      shootDown(room, b, a, first.id, office);
      expect(c.activeRaid && seenOfficer(b, 'a', second.id)?.alive, 'one down: the raid is still on, for both');
      room.tick(0.3);
      expect(!seenOfficer(b, 'a', first.id)?.alive, 'b sees the one who fell');
      expect(said(a, 'Marisol took down a raiding officer!') && c.heat === 0, `the owner is told who did it, and gets no Heat for it (${c.heat})`);
      // a bat works on them as it does on your own
      const bat = createItem('bat', me(b).pos);
      b.sim.items.push(bat);
      me(b).slots = [null, null, null];
      giveItemToAgent(me(b), bat);
      for (let i = 0; i < 30 && second.alive; i++) {
        const seen = seenOfficer(b, 'a', second.id)!;
        onFoot(b, { x: seen.pos.x, z: seen.pos.z + 1.2 }, Math.PI);
        b.press('fire');
        room.tick(0.3);
      }
      expect(!second.alive, `the bat should take down the other one too, ${second.health} HP left`);
      room.tick(0.5);
      expect(!c.activeRaid && c.frontSafes[ID]?.dirty > SAFE - 100 && said(a, 'RAID BEATEN'), `the owner keeps the cash: ${JSON.stringify(c.frontSafes)}`);
      expect(c.heat === 0, `no Heat for the owner from the second one either (${c.heat})`);
      expect(b.sim.career.heat > friendHeat, 'the friend has their own Heat for it, from their own game');
      expect(said(b, "Vinnie's Spin-Cycle Laundromat is safe"), 'and the friend hears it worked');
      // the cruiser doesn't vanish in front of the friend, however far away its owner is
      onFoot(b, { x: real.pos.x + 8, z: real.pos.z });
      room.tick(3);
      expect(seenCruiser(b, 'a', real.id), 'the empty cruiser is still at the door while b looks at it');
      onFoot(b, { x: real.pos.x + 400, z: real.pos.z });
      room.tick(8);
      expect(!crew(a).length && !cruiser(a) && !b.sim.friendOfficers.people.length && !raidCars(b, 'a'), 'then the scene is cleared, for both');
      room.recount(a);
      room.recount(b);
    }),
  })),
  {
    name: 'front raid co-op (#517): nobody stops them: friends see the officers walk out and drive off, and hear the cash is gone',
    run: coop('server', (room) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(0.5);
      const { c, plan, office } = raid(room, a, 'at_safe');
      onFoot(b, office);
      c.activeRaid!.timeRemainingSec = 2;
      room.tick(3);
      expect(!c.activeRaid && !c.frontSafes[ID], 'the police took the cash');
      expect(said(b, "opened the safe at Vinnie's Spin-Cycle Laundromat and took the cash"), 'b hears so');
      const real = cruiser(a)!;
      room.tick(3);
      expect(crew(a).every((o) => !o.vehicleId && distXZ(seenOfficer(b, 'a', o.id)!.pos, o.pos) < 0.8), 'b sees them walk out');
      for (let t = 0; t < 60 && !crew(a).every((o) => o.vehicleId); t += 0.5) room.tick(0.5);
      room.tick(6);
      expect(!b.sim.friendOfficers.people.length, 'both are in the cruiser');
      const seen = seenCruiser(b, 'a', real.id);
      expect(!seen || distXZ(seen.pos, plan.curb) > 10, 'which b sees drive off');
      room.recount(a);
    }),
  },
  {
    name: 'front raid co-op (#517): who joins mid-raid sees it as it stands, and when the owner leaves it goes with them and comes back with them, once',
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 40 });
      const session = room.click(a, (sim) => new SavedSession(sim));
      room.click(a, () => session.start());
      room.tick(0.5);
      const { c, office, safe } = raid(room, a, 'at_safe');
      room.tick(5);
      const sees = (h: AgentHarness, owner: AgentHarness) => crew(owner).length === 2 && crew(owner).every((o) => distXZ(seenOfficer(h, 'a', o.id)?.pos ?? { x: 0, z: 0 }, safe) < 1.5)
        && h.sim.friendOfficers.people.length === 2 && raidCars(h, 'a') === 1;
      const b = room.join('b', { delayMs: 40 });
      onFoot(b, office);
      room.tick(1);
      expect(sees(b, a), 'the newcomer should see the cruiser and both officers at the safe');
      // the owner closes the game
      const left = c.activeRaid!.timeRemainingSec;
      room.click(a, () => session.leave());
      room.recount(a);
      const storage = room.leave(a);
      room.tick(0.5);
      expect(!b.sim.friendOfficers.people.length && !b.sim.friendCruisers.cars.length, 'no police stay behind without their raid');
      // and comes back at once: the raid goes on where it was, with one crew
      const again = room.join('a', { delayMs: 40, storage });
      expect(room.click(again, (sim) => new SavedSession(sim).start()), 'the session should resume');
      room.recount(again);
      room.tick(1);
      const now = again.sim.career.activeRaid;
      expect(now?.working && Math.abs(now.timeRemainingSec - left) < 3, `the raid should go on: ${JSON.stringify(now)}`);
      expect(again.sim.vehicles.filter((v) => isRaidCrew(v.id)).length === 1 && sees(b, again), `b should see one cruiser and two officers, sees ${raidCars(b, 'a')} and ${b.sim.friendOfficers.people.length}`);
      // away longer than the officers need, with b still in town: the safe is empty and nobody is raiding it
      const later = room.join('a', { delayMs: 40, storage: room.leave(again) });
      room.click(later, (sim) => new SavedSession(sim, () => Date.now() + 10 * 60 * 1000).start());
      room.recount(later);
      room.tick(1);
      expect(!later.sim.career.activeRaid && !later.sim.career.frontSafes[ID] && !crew(later).length, `the police have been: ${JSON.stringify(later.sim.career.activeRaid)}`);
      expect(!b.sim.friendOfficers.people.length && !raidCars(b, 'a'), 'and b sees no police either');
    }),
  },
  {
    name: 'front raid co-op (#517): when the owner crashes, friends do not keep seeing officers nobody runs',
    run: coop('server', (room) => {
      const [again, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(0.5);
      const { office } = raid(room, again, 'at_safe');
      onFoot(b, office);
      room.tick(1);
      expect(b.sim.friendOfficers.people.length === 2, 'b sees them while the owner is there');
      // their line dies: friends don't keep seeing officers nobody runs
      room.recount(again);
      room.crash(again);
      room.tick(45);
      expect(!b.sim.friendOfficers.people.length && !b.sim.friendCruisers.cars.length, 'gone with a crashed owner too');
    }),
  },
  {
    name: "front raid co-op (#517): with the owner chased by police elsewhere, the raid's own crew still makes the news",
    run: () => {
      const spot = (x: number) => ({ x, y: 0, z: 0 });
      const at = spot(0), far = spot(500);
      const cop = (id: string, pos = at) => ({ id, pos, vel: at, yaw: 0, isPolice: true, isBot: true, alive: true, vehicleId: null }) as unknown as AgentState;
      const chasing = [0, 1, 2, 3, 4].map((n) => cop(`cop_${n}`));
      const raiders = [cop('raid_officer_1_0', far), cop('raid_officer_1_1', far)];
      const { officers } = new SharedOfficers().news(cop('me'), [...chasing, ...raiders], 1, () => true);
      expect(officers?.length === 4 && raiders.every((r) => officers.some((o) => o.id === r.id)), `told of ${officers?.map((o) => o.id)}`);
      const car = (id: string, pos = at) => ({ id, pos, archetype: 'police', driverId: null, sirenActive: true, yaw: 0, pitch: 0, roll: 0, speed: 0, health: 100, maxHealth: 100 }) as unknown as VehicleState;
      const { police } = new SharedPolice().news(cop('me'), [], [0, 1, 2, 3, 4].map((n) => car(`car_${n}`)).concat(car('raid_cruiser_1', far)), 1, () => true);
      expect(police?.length === 4 && police.some((p) => p.id === 'raid_cruiser_1'), `told of ${police?.map((p) => p.id)}`);
    },
  },
];
