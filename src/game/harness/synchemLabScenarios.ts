import { createEmptyPlayerInput } from '../sim/botAI';
import { LAB_ID, LAB_STATIONS } from '../data/synchemLab';
import { buildSolidColliders } from '../sim/math';
import { badgePlace } from '../sim/labStations';
import type { PeerStatePacket, RoomSyncMessage } from '../net/roomSync';
import type { AgentHarness } from './agentHarness';

/** SynChem Research Lab: every way in, the keycard doors, the stations, the sample cases and the vault. */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Path = [number, number][];
/** On foot at local metres (east +x, south +z), driven through the real simulation so the doors work */
function visit(h: AgentHarness) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const me = h.sim.getLocalAgent();
  const shell = h.sim.city.buildings.find(({ id }) => id === LAB_ID)!;
  const place = (lx: number, lz: number, y = 0) => {
    me.pos = { x: shell.x + lx, y, z: shell.z + lz };
    me.vel = { x: 0, y: 0, z: 0 };
    h.wait(0.1);
  };
  const face = (x: number, z: number) => { me.yaw = Math.atan2(x - me.pos.x, z - me.pos.z); };
  /** Walks straight from point to point; false where something stops them */
  const walk = (path: Path): boolean => {
    for (const [lx, lz] of path) {
      const to = { x: shell.x + lx, z: shell.z + lz };
      let tick = 0;
      for (; tick < 600 && Math.hypot(to.x - me.pos.x, to.z - me.pos.z) > 0.3; tick++) {
        face(to.x, to.z);
        h.sim.step({ ...createEmptyPlayerInput(), throttle: 1 }, 1 / 60);
      }
      if (tick === 600) return false;
    }
    h.wait(0.3);
    return true;
  };
  const go = (label: string, path: Path) => {
    expect(walk(path), `${label}: stalled at (${(me.pos.x - shell.x).toFixed(1)}, ${(me.pos.z - shell.z).toFixed(1)}, y ${me.pos.y.toFixed(2)})`);
  };
  /** Presses [E] at a station; returns everything the player has been told */
  const use = (id: string): string => {
    stand(id);
    h.press('interact');
    return h.sim.sandbox.eventLog.map((e) => e.text).join('|');
  };
  const colliders = buildSolidColliders(h.sim.city);
  /** Stands within reach of a station, on whichever side is open floor, looking at it */
  const stand = (id: string) => {
    const s = LAB_STATIONS.find((x) => x.id === id)!;
    for (const r of [1.1, 1.4, 1.7]) for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const p = { x: s.pos.x + Math.sin(a) * r, y: s.pos.y, z: s.pos.z + Math.cos(a) * r };
      if (colliders.some((c) => p.x > c.minX - 0.5 && p.x < c.maxX + 0.5 && p.z > c.minZ - 0.5 && p.z < c.maxZ + 0.5 && p.y + 1.6 > c.minY && p.y + 0.1 < c.maxY)) continue;
      me.pos = p;
      me.vel = { x: 0, y: 0, z: 0 };
      h.wait(0.05);
      face(s.pos.x, s.pos.z);
      if (h.sim.lab.inReach(me)?.id === id) return;
    }
    throw new Error(`nowhere to stand to use ${id}`);
  };
  const door = (id: string) => h.sim.doors.find((d) => d.def.id === id)!;
  return { me, shell, place, walk, go, use, stand, face, door };
}

const AIRLOCK: Path = [[-9, -1], [-9, -8.3], [-2.6, -8.3]];

export const synchemLabScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'synchem lab: a keycard opens the way from the front and side doors to the vault, and nothing opens without one',
    run: (h) => {
      const { me, place, walk, go } = visit(h);
      place(-17, 0);
      go('front door', [[-10, 0], [-9, -1], [-9, -8.3]]);
      expect(me.insideBuildingId === LAB_ID, 'the front door should lead inside');
      expect(!walk([[-2.6, -8.3]]), 'the airlock should stay shut without a keycard');
      expect(/^LOCKED.*Cloned Keycard, sold on your laptop/.test(h.sim.getSnapshot().contextPrompt ?? ''), `the locked airlock should say so: ${h.sim.getSnapshot().contextPrompt}`);
      h.cheatGiveTool('keycard');
      place(-17, 0);
      go('front', [[-10, 0], ...AIRLOCK, [3.7, -8]]);
      place(-9, -15);
      go('side', [[-9, -8.3], [-2.6, -8.3], [3.7, -8]]);
      expect(!walk([[8, -8]]), 'a keycard alone should not open the vault');
    },
  },
  {
    name: 'synchem lab: the vault can only be cracked from inside, never through a wall',
    run: (h) => {
      const { me, shell, place } = visit(h);
      h.cheatGiveTool('keycard');
      me.masked = true;
      const panel = h.sim.city.heistNodes.find(({ id }) => id === 'heist_synchem_lab')!;
      const offered = () => (h.sim.getSnapshot().contextPrompt ?? '').includes(panel.name);
      let outside = 0;
      for (let i = 0; i < 48; i++) {
        const a = (i * Math.PI) / 24;
        for (const r of [2, 3, 4, 4.4]) {
          place(panel.x + Math.sin(a) * r - shell.x, panel.z + Math.cos(a) * r - shell.z);
          if (me.insideBuildingId === LAB_ID || Math.hypot(me.pos.x - panel.x, me.pos.z - panel.z) >= 4.5) continue;
          outside++;
          expect(!offered(), `offered from outside at (${me.pos.x.toFixed(1)}, ${me.pos.z.toFixed(1)})`);
          h.press('interact');
          expect(!h.sim.activeHeist, 'and [E] out there should not start it');
        }
      }
      expect(outside > 0, 'some spot outside should be within reach, or this checks nothing');
      place(panel.x - shell.x, panel.z - shell.z);
      expect(offered(), 'the panel itself should offer it');
      h.press('interact');
      expect(h.sim.activeHeist?.nodeId === panel.id, 'and start it');
    },
  },
  {
    name: 'synchem lab: dock and roof reach the control room, whose release opens the lab without a keycard',
    run: (h) => {
      const { me, shell, place, walk, go, use, door } = visit(h);
      place(17, 7);
      expect(!walk([[9, 7]]), 'the loading dock should be shut');
      me.yaw = -Math.PI / 2;
      h.press('interact');
      h.wait(2);
      go('dock', [[10, 7], [9.4, 10.4], [-4.95, 10.4], [-6.6, 10.4], [-6.6, 0], [-7.4, -3], [-7.4, -8]]);
      expect(Math.abs(me.pos.y - 4.5) < 0.1, `the hall stair should reach the upper floor: y ${me.pos.y.toFixed(2)}`);
      go('catwalk', [[-7.4, -3], [-6.6, 0], [-6.6, 3], [11, 3]]);
      expect(Math.abs(me.pos.y - 4.5) < 0.1, 'the catwalk should be level with the upper floor');

      place(10.2, -22);
      go('fire stair', [[10.2, -14.2], [-4.1, -14.2], [-5.5, -14.2], [-5.5, -17.4], [-4.1, -17.4], [8.1, -17.4], [10.2, -17.4], [10.2, -10.8], [-9.1, -10.8]]);
      expect(Math.abs(me.pos.y - shell.height) < 0.1, `the fire stair should reach the roof: y ${me.pos.y.toFixed(2)}`);
      go('hatch', [[-9.1, -8.4]]);
      h.wait(1); // the drop
      expect(Math.abs(me.pos.y - 4.5) < 0.1 && me.insideBuildingId === LAB_ID, `the hatch should drop into the control room: y ${me.pos.y.toFixed(2)}`);
      expect(use('release').includes('LAB DOORS RELEASED'), 'the release should answer');
      h.wait(1);
      expect(door('syn_door_airlock').open === 1 && door('syn_door_hall').open === 1, 'both lab doors should stand open');
      expect(door('syn_door_vault').open === 0, 'the release must not open the vault');
      place(1, 5);
      go('released door', [[1, 0]]);
      h.wait(60);
      expect(door('syn_door_hall').open === 0, 'the doors should lock again');
      go('leaving', [[1, 5]]);
    },
  },
  {
    name: 'synchem lab: every station answers [E], and the visitor log leads to a spare badge that opens the doors for a day',
    run: (h) => {
      const { me, place, walk, go, use, stand } = visit(h);
      for (const s of LAB_STATIONS) {
        if (s.kind === 'sample') continue;
        stand(s.id);
        const prompt = h.sim.getSnapshot().contextPrompt;
        expect(prompt === `[E] ${s.action}`, `${s.id} should offer itself: ${prompt}`);
        const seen = h.sim.sandbox.eventLog.length;
        h.press('interact');
        expect(h.sim.sandbox.eventLog.length >= seen && h.sim.sandbox.eventLog.length > 0, `${s.id} should say something`);
        if (s.kind === 'run') expect(h.sim.lab.running(s.id, h.sim.elapsedSec), `${s.id} should be running`);
      }
      const career = h.sim.career;
      expect(career.labVisit?.badge, 'searching everywhere should turn up the badge');
      const first = badgePlace(career.day);
      place(-9, -8.3);
      go('badge', [[-2.6, -8.3]]);
      career.day += 1;
      expect(badgePlace(career.day) !== first, 'the badge should move each day');
      place(-9, -8.3);
      h.wait(61); // let the released doors lock again
      place(-9, -8.3);
      expect(!walk([[-2.6, -8.3]]), "yesterday's badge should be cancelled");
      expect(use('visitor_log').includes('Spare badge is back in'), 'the log should say where the badge is');
      use(badgePlace(career.day));
      expect(career.labVisit.badge && me.insideBuildingId === LAB_ID, 'the badge should be where the log said');
    },
  },
  {
    name: "synchem lab: a friend's own keycard or badge opens the lab doors, and the door release is shared (#513)",
    run: (h) => {
      const { shell, place, use, door } = visit(h);
      const net = h.sim.roomSync;
      const wire = net as unknown as { handleIncoming(m: RoomSyncMessage): void; transmit(m: RoomSyncMessage): void };
      const [airlock, hall] = [door('syn_door_airlock'), door('syn_door_hall')];
      const at = (id: string) => door(`syn_door_${id}`).open;
      place(-17, 0); // well away from every keycard door
      /** The friend stands at local metres; then a second passes */
      const friend = (lx: number, lz: number, access: Partial<PeerStatePacket> = {}) => {
        wire.handleIncoming({ type: 'state', payload: { peerId: 'peer_sam', name: 'Sam', archetype: 'sedan', bayIndex: 2, inVehicle: false,
          pos: { x: shell.x + lx, y: 0, z: shell.z + lz }, yaw: Math.PI / 2, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, ts: Date.now(), ...access } });
        h.wait(1);
      };
      const shut = () => {
        net.peers.clear();
        h.wait(4);
        expect(at('airlock') === 0 && at('hall') === 0, 'the lab doors should shut once the friend has gone');
      };

      friend(-6.5, -8.3);
      expect(at('airlock') === 0, 'a friend with no keycard must not open the airlock');
      for (const access of [{ keycard: true }, { labBadge: true }]) {
        friend(-6.5, -8.3, access);
        expect(at('airlock') === 1, `the airlock should open for a friend with ${JSON.stringify(access)}`);
        shut();
        friend(4, -8, access);
        expect(at('vault') === 0, 'neither opens the vault');
        shut();
      }
      friend(-3.5, -8.3);
      expect(at('airlock') === 1, 'anyone inside can leave');
      shut();

      const sent: RoomSyncMessage[] = [];
      const transmit = wire.transmit;
      wire.transmit = (m) => { sent.push(m); };
      expect(use('release').includes('LAB DOORS RELEASED'), 'the release should answer');
      h.sim.career.utilityBelt.keycard = true;
      h.wait(0.2);
      wire.transmit = transmit;
      const states = sent.filter((m) => m.type === 'state');
      expect(states.at(-1)?.payload.keycard === true, 'your keycard should be sent to friends');
      const released = sent.filter((m) => m.type === 'door');
      expect(released.map((m) => m.doorId).sort().join() === 'syn_door_airlock,syn_door_hall', `the release should tell friends about both doors: ${JSON.stringify(released)}`);

      // the same messages, arriving from a friend
      h.sim.career.utilityBelt.keycard = false;
      place(-17, 0);
      airlock.hold = hall.hold = 0;
      shut();
      for (const m of released) wire.handleIncoming({ ...m, peerId: 'peer_sam' });
      h.wait(30);
      expect(at('airlock') === 1 && at('hall') === 1 && at('vault') === 0, "a friend's release should hold both doors open here too");
      h.wait(35);
      expect(at('airlock') === 0 && at('hall') === 0, 'and they should lock again after a minute');
    },
  },
  {
    name: 'synchem lab: cracking the vault with full hands says the crate is on the floor',
    run: (h) => {
      const { me, place, use } = visit(h);
      h.cheatGiveTool('keycard');
      h.press('toggle_mask');
      for (const s of ['freezer_a', 'freezer_b']) use(s); // with the pistol, that fills all three hands
      expect(me.slots.every(Boolean), 'all three hand slots should be full');
      place(3.7, -8);
      me.yaw = Math.PI / 2;
      h.press('interact');
      h.wait(10);
      const crate = h.sim.items.find((i) => i.kind === 'cyber_stash' && !i.consumed);
      expect(crate && !crate.holderId, 'the crate should be left on the floor');
      expect(h.sim.sandbox.eventLog.some((e) => e.text.includes('at your feet')), 'the message should say where the crate is');
    },
  },
  {
    name: 'synchem lab: cracking the vault opens it; sample cases need a mask, go once a day and sell at the fence',
    run: (h) => {
      const { me, shell, place, go, use, door } = visit(h);
      const career = h.sim.career;
      const held = () => h.sim.items.filter((i) => i.holderId === me.id && !i.consumed && i.kind === 'lab_sample').length;
      for (const it of h.sim.items) if (it.holderId === me.id) it.consumed = true;
      me.slots = [null, null, null];
      h.cheatGiveTool('keycard');
      use('freezer_a');
      expect(held() === 0, 'a civilian should not be able to take a case');
      h.press('toggle_mask');
      const heat = career.heat;
      use('freezer_a');
      expect(held() === 1 && career.heat === heat + 1, `the first theft should raise the alarm: ${held()} held, heat ${career.heat}`);
      use('freezer_a');
      expect(held() === 1, 'an empty freezer should stay empty');
      place(3.7, -8);
      me.yaw = Math.PI / 2;
      h.press('interact');
      expect(h.observe().heist, 'the vault heist should start at its panel');
      h.wait(10);
      expect(door('syn_door_vault').open === 1, 'cracking the vault should open its door');
      go('vault', [[7.6, -8]]);
      use('vault_a');
      expect(held() === 2 && career.heat <= 5, `the vault racks should hold more cases: ${held()}`);
      career.heat = 0; // no police: this is about the door and the fence
      h.wait(50);
      place(8, -8);
      go('leaving the vault', [[3.7, -8]]);
      const paid = career.cleanCash;
      const fence = h.sim.city.sites.find((s) => s.id === h.sim.city.placements.fence.siteId)!.nodes[h.sim.city.placements.fence.nodeId];
      me.pos = { x: fence.x, y: fence.baseY, z: fence.z };
      h.wait(0.1);
      h.use();
      expect(career.cleanCash === paid + 16000 + 3000, `the fence should buy the crate and both cases: ${career.cleanCash - paid}`);
      expect(shell.interior?.dressing === 'synchem_lab', 'the lab should be hand-dressed');
    },
  },
];
