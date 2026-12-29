import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CrewHost } from '../../../server/crewHost';
import { DiskSaveStore } from '../../../server/diskStore';
import { answerNote, garagesCommand } from '../../../server/garages';
import type { ServerMessage } from '../../../server/types';

/** A town's 8 garages and giving one back (#716) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const CODE = 'HARBOR-86';

async function withTown(run: (town: { host: CrewHost; join: (n: number, name?: string) => { heard: ServerMessage[]; bay?: number; leave: () => void }; command: (...args: string[]) => Promise<string>; restart: () => void }) => Promise<void>): Promise<void> {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-garages-'));
  const store = new DiskSaveStore(path.join(data, 'crews'));
  const open = () => new CrewHost(CODE, store, undefined, () => {});
  const town = { host: open() };
  const log = console.log;
  console.log = () => {};
  try {
    await run({
      get host() { return town.host; },
      join: (n, name = `Player ${n}`) => {
        const heard: ServerMessage[] = [];
        const caller = town.host.connect({ send: (m) => heard.push(m), close() {} });
        caller.receive(JSON.stringify({ type: 'hello', protocol: 1, code: CODE, key: n.toString(16).padStart(32, '0'), name }));
        const hi = heard.find((m) => m.type === 'welcome');
        return { heard, bay: hi?.type === 'welcome' ? hi.bayIndex : undefined, leave: () => caller.gone() };
      },
      command: async (...args) => {
        const answer = garagesCommand(args, data, store, CODE, 60);
        answerNote(data, town.host.room);
        return (await answer).join('\n');
      },
      restart: () => { town.host.close(); town.host = open(); },
    });
  } finally {
    console.log = log;
    fs.rmSync(data, { recursive: true, force: true });
  }
}

export const garageScenarios: { name: string; run: () => Promise<void> }[] = [
  {
    name: 'garages (#716): a full town says what to do, and has room again once the host frees a garage',
    run: () => withTown(async (town) => {
      for (let n = 1; n <= 8; n++) town.join(n).leave();
      const late = town.join(9);
      const no = late.heard.find((m) => m.type === 'error');
      expect(late.bay === undefined && no?.type === 'error' && /garages/.test(no.message) && /free one/.test(no.message), `the ninth should hear why, got ${JSON.stringify(late.heard)}`);
      expect(/ 3 {2}Player 3, last came or left in the last hour/.test(await town.command()), await town.command());
      expect(/Garage 3 is free/.test(await town.command('free', '3')), 'should be freed');
      expect(/ 3 {2}free/.test(await town.command()), await town.command());
      town.restart();
      expect(town.join(9).bay === 3, 'the ninth gets garage 3, also after a restart');
      expect(town.join(4).bay === 4, 'everyone else keeps theirs');
      expect(town.join(3).bay === undefined, 'whoever had it is new in town, and it is full again');
    }),
  },
  {
    name: 'garages (#716): nobody loses the garage they are playing in, and nonsense changes nothing',
    run: () => withTown(async (town) => {
      const a = town.join(1, 'Vin\u001b[2Jnie');
      expect(/not freed/.test(await town.command('free', '1')), 'a is playing');
      expect(!(await town.command()).includes('\u001b'), 'a name must not steer the terminal');
      a.leave();
      for (const args of [['free'], ['free', '0'], ['free', '9'], ['free', '1.5'], ['free', 'x'], ['burn', '1'], ['free', '1', '2']]) expect(/Use "garages"/.test(await town.command(...args)), args.join(' '));
      expect(/already free/.test(await town.command('free', '2')), 'nobody has garage 2');
      expect(!town.host.room.freeBay(1, 'p_somebody_else'), 'a note about an earlier owner is too late');
      expect(town.join(1).bay === 1, 'a still has garage 1');
    }),
  },
  {
    name: 'garages (#716): a freed garage gives back its home and any loot still on the way, and friends hear of it',
    run: () => withTown(async (town) => {
      const a = town.join(1), b = town.join(2);
      const { room } = town.host;
      const save = room.getSnapshot();
      const [idA] = Object.keys(save.players);
      const item = { id: 'bag-1', kind: 'cash_dirty', label: 'Dirty Cash', value: 500, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0 };
      save.hideoutReservations.loft = idA;
      save.loot!.hands.push({ to: idA, item });
      a.leave();
      b.heard.length = 0;
      expect(/is free/.test(await town.command('free', '1')), 'should be freed');
      expect(!save.hideoutReservations.loft && !save.players[idA], 'nothing of theirs is left');
      expect(save.loot!.ground.length === 1 && !save.loot!.hands.length, 'the money is back on the ground');
      expect(b.heard.some((m) => m.type === 'hideout_updated' && m.ownerId === null) && b.heard.some((m) => m.type === 'loot_added'), `b heard ${b.heard.map((m) => m.type)}`);
    }),
  },
];
