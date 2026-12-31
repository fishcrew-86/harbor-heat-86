import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { CrewRoom, type RoomClient } from '../../../server/crewRoom';
import { DiskSaveStore, MemorySaveStore } from '../../../server/diskStore';
import type { ServerMessage } from '../../../server/types';
import { normalizeCrewCode, validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';

interface ServerScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

const vec = (x: number, y: number, z: number) => ({ x, y, z });

function makeClient(sessionId: string): { client: RoomClient; inbox: ServerMessage[] } {
  const inbox: ServerMessage[] = [];
  return {
    inbox,
    client: {
      sessionId,
      send: (msg) => {
        inbox.push(msg);
      },
    },
  };
}

export const serverScaffoldScenarios: ServerScenario[] = [
  {
    name: 'crew server (#807): only current riders can request a cargo swap and only the driver receives it',
    run: () => {
      const room = new CrewRoom('HARBOR-87', new MemorySaveStore());
      room.onCreate();
      const a = makeClient('sess-a'), b = makeClient('sess-b'), c = makeClient('sess-c');
      room.onJoin(a.client, 'player_alex', 'Alex');
      room.onJoin(b.client, 'player_sam', 'Sam');
      room.onJoin(c.client, 'player_lee', 'Lee');
      const base = { peerId: 'player_alex', name: 'Alex', archetype: 'van', inVehicle: true, pos: vec(1, 0, 2), yaw: 0, pitch: 0, roll: 0, speed: 4, heldItemLabel: null, heat: 0 };
      const cargo = { revision: 7, labels: ['A', 'B'] };
      room.onMessage(a.client, { type: 'state', payload: { ...base, car: { color: 1, accent: 2, ram: false, steer: 0, damaged: false, cargo } } });
      const swap = { type: 'cargo_swap', driverId: 'player_alex', peerId: 'player_lee', revision: 7, from: 0, to: 1 };
      room.onMessage(b.client, swap);
      room.onMessage(b.client, { type: 'state', payload: { ...base, peerId: 'player_sam', name: 'Sam', inVehicle: false, riding: { driverId: 'player_alex', seat: 0 } } });
      room.onMessage(b.client, { ...swap, revision: 6 });
      room.onMessage(b.client, { ...swap, to: 2 });
      room.onMessage(b.client, swap);
      const requests = a.inbox.filter(m => m.type === 'cargo_swap');
      expect(requests.length === 1 && requests[0].peerId === 'player_sam', 'only a valid swap, stamped with actual sender');
      expect(!c.inbox.some(m => m.type === 'cargo_swap'), 'do not forward requests to bystanders');
      expect(!validateClientMessage({ ...swap, to: -1 }).ok, 'negative index rejected');
    },
  },
  {
    name: 'server scaffold (#25): crew-code normalization and strict message validation',
    run: () => {
      expect(normalizeCrewCode('  fish-86 ') === 'FISH-86', 'crew code should trim and uppercase');
      expect(normalizeCrewCode('ab') === null, 'crew code <4 chars should be rejected');
      expect(normalizeCrewCode('../etc/passwd') === null, 'path traversal crew code must be rejected');

      const good = validateClientMessage({
        type: 'state',
        payload: {
          peerId: 'p1',
          name: 'Alex',
          archetype: 'van',
          inVehicle: true,
          pos: vec(10, 0, -20),
          yaw: 1.2,
          pitch: 0,
          roll: 0,
          speed: 14,
          heldItemLabel: null,
          heat: 2,
        },
      });
      expect(good.ok, 'valid state message should pass');

      const nanPos = validateClientMessage({
        type: 'state',
        payload: {
          peerId: 'p1',
          name: 'Alex',
          archetype: 'van',
          inVehicle: true,
          pos: vec(Number.NaN, 0, 0),
          yaw: 0,
          pitch: 0,
          roll: 0,
          speed: 0,
          heldItemLabel: null,
          heat: 0,
        },
      });
      expect(!nanPos.ok, 'NaN coordinates must be rejected');

      const hugeChat = validateClientMessage({
        type: 'chat_event',
        text: 'x'.repeat(400),
      });
      expect(!hugeChat.ok, 'oversized chat message must be rejected');
    },
  },
  {
    name: 'server scaffold (#227): what a player wears, carries, rides and drives reaches the others, and bad details are dropped',
    run: () => {
      const room = new CrewRoom('HARBOR-87', new MemorySaveStore());
      room.onCreate();
      const a = makeClient('sess-a'), b = makeClient('sess-b');
      room.onJoin(a.client, 'player_alex', 'Alex');
      room.onJoin(b.client, 'player_sam', 'Sam');
      const base = { peerId: 'player_alex', name: 'Alex', archetype: 'van', inVehicle: true, pos: vec(1, 0, 2), yaw: 0, pitch: 0, roll: 0, speed: 4, heldItemLabel: null, heat: 0 };
      const seen = (extra: object) => {
        b.inbox.length = 0;
        room.onMessage(a.client, { type: 'state', payload: { ...base, ...extra } });
        const got = b.inbox.find((m) => m.type === 'peer_state');
        expect(got?.type === 'peer_state', 'the position itself must always get through');
        return got.payload as unknown as Record<string, unknown>;
      };
      const extra = {
        masked: true, aiming: false, carryingBulk: true, heldKind: 'vault_duffel', heldSuppressed: false, keycard: true, labBadge: false, activeHideoutId: 'hideout_pier_warehouse',
        riding: { driverId: 'player_sam', seat: 2 }, car: { color: 0x123456, accent: 0xabcdef, ram: true, steer: -0.4, damaged: false },
        pin: { x: base.pos.x, z: base.pos.z }, maskUp: { to: true, sec: 2.4 },
      };
      const full = seen(extra);
      for (const [key, value] of Object.entries(extra)) expect(JSON.stringify(full[key]) === JSON.stringify(value), `${key} arrived as ${JSON.stringify(full[key])}`);
      const bad = seen({ masked: 'yes', heldKind: '<img>', heldSuppressed: 1, activeHideoutId: '../etc', riding: { driverId: 'player_sam', seat: -1 }, car: { ...extra.car, color: Number.NaN }, pin: { x: Number.NaN, z: base.pos.z }, maskUp: { to: true, sec: -1 }, admin: true });
      for (const key of ['masked', 'heldKind', 'heldSuppressed', 'activeHideoutId', 'riding', 'car', 'pin', 'maskUp', 'admin']) expect(!(key in bad), `a bad ${key} got through`);
      const older = seen({});
      expect(!('riding' in older) && !('car' in older), 'an older game sends none of these');
    },
  },
  {
    name: 'server scaffold (#227): 8-bay persistent ownership and offline Hideout reservation across reloads',
    run: () => {
      const store = new MemorySaveStore();
      const room1 = new CrewRoom('HARBOR-86', store);
      room1.onCreate();

      const a = makeClient('sess-a');
      const joinA = room1.onJoin(a.client, 'player_alex', 'Alex');
      expect(joinA.ok && joinA.bayIndex === 1, `first player should get bay 1, got ${JSON.stringify(joinA)}`);

      room1.onMessage(a.client, { type: 'claim_hideout', hideoutId: 'hideout_pier_warehouse' });
      room1.onMessage(a.client, { type: 'glass', ids: ['pane_bank_1'] });
      room1.onLeave(a.client);
      room1.onDispose();

      // Reload into a brand-new CrewRoom instance from persisted store
      const room2 = new CrewRoom('HARBOR-86', store);
      room2.onCreate();

      const b = makeClient('sess-b');
      const joinB = room2.onJoin(b.client, 'player_noah', 'Noah');
      expect(joinB.ok && joinB.bayIndex === 2, `second player should get bay 2 while player 1 is offline`);

      // Welcome packet must include broken glass history and offline player's hideout reservation
      const welcomeB = b.inbox.find((m) => m.type === 'welcome');
      expect(
        welcomeB?.type === 'welcome' &&
          welcomeB.brokenGlassIds.includes('pane_bank_1') &&
          welcomeB.hideoutReservations['hideout_pier_warehouse'] === 'player_alex',
        'welcome packet must sync persisted glass history and offline hideout reservation'
      );

      // Player B cannot steal offline Player A's hideout
      room2.onMessage(b.client, { type: 'claim_hideout', hideoutId: 'hideout_pier_warehouse' });
      const errB = b.inbox.find((m) => m.type === 'error' && m.code === 'hideout_already_owned');
      expect(Boolean(errB), 'offline hideout reservation must block other crew members');

      // Player A rejoins and gets Bay 1 back
      const a2 = makeClient('sess-a2');
      const rejoinA = room2.onJoin(a2.client, 'player_alex', 'Alex');
      expect(rejoinA.ok && rejoinA.bayIndex === 1, 'returning player must keep their original bay 1');

      // Fill bays 3..8, then confirm 9th unique player is rejected
      for (let i = 3; i <= 8; i++) {
        const c = makeClient(`sess-${i}`);
        const r = room2.onJoin(c.client, `player_${i}`, `P${i}`);
        expect(r.ok && r.bayIndex === i, `player ${i} should get bay ${i}`);
      }
      const ninth = makeClient('sess-9');
      const r9 = room2.onJoin(ninth.client, 'player_9', 'P9');
      expect(!r9.ok && r9.error === 'room_full', '9th unique player must be rejected when all 8 bays are owned');

      // Leaving broadcasts peer_leave to remaining online clients
      b.inbox.length = 0;
      room2.onLeave(a2.client);
      expect(
        b.inbox.some((m) => m.type === 'peer_leave' && m.peerId === 'player_alex'),
        'disconnect must broadcast peer_leave to online peers'
      );
    },
  },
  {
    name: 'server scaffold (#25): DiskSaveStore atomic write and reload round-trip',
    run: () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh86-server-'));
      try {
        const store = new DiskSaveStore(dir);
        const room = new CrewRoom('CREW-99', store);
        room.onCreate();
        const a = makeClient('sess-disk-1');
        room.onJoin(a.client, 'player_disk', 'DiskRunner');
        room.onMessage(a.client, { type: 'claim_hideout', hideoutId: 'hideout_docks' });
        room.onMessage(a.client, { type: 'save_career', careerJson: '{"cleanCash":1234}' });
        room.onDispose();

        const loaded = store.load('CREW-99');
        expect(loaded !== null, 'saved crew file should reload from disk');
        expect(loaded.bayOwners[1] === 'player_disk', 'bay 1 owner should survive disk round-trip');
        expect(loaded.hideoutReservations['hideout_docks'] === 'player_disk', 'hideout reservation should survive disk round-trip');
        expect(loaded.players['player_disk']?.careerJson === '{"cleanCash":1234}', 'player career snapshot should survive disk round-trip');
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  },
];
