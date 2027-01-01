import { buildIn } from '../../../server/buildId';
import { MAX_CONNECTIONS, playerIdFor, WRONG_CODE_MS } from '../../../server/crewHost';
import { takesBrotli } from '../../../server/compressed';
import { validateClientMessage } from '../../../server/validators';
import { FrameReader, MAX_MESSAGE_BYTES } from '../../../server/webSocket';
import { HARBOR_CITY } from '../data/harborCity';
import { saveCareerToStorage } from '../modes/economy';
import { cleanCode, findCrewServer, knownCode, saveCode, spareCode } from '../modes/joining';
import { JoinError } from '../net/crewLink';
import { GameSimulation } from '../sim/simulation';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/** Getting into the crew's town and staying there (#25): the server's CrewHost with whole games on the other end. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const seenBy = (h: AgentHarness) => [...h.sim.roomSync.peers.keys()].sort().join();
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));
const bayOf = (h: AgentHarness) => h.sim.career.bayIndex;
const scenario = (name: string, run: (room: CoopRoom) => void) => ({ name: `crew server (#25): ${name}`, run: coop('server', run) as () => void });
const stranger = (name: string) => ({ name, delayMs: 20, offline: false, asleep: false, storage: new Map<string, string>() }) as Parameters<CoopRoom['knock']>[0];

/** Bytes as a browser sends them: masked, `size` announced the long way when asked */
function browserFrame(opcode: number, body: Buffer, { last = true, masked = true } = {}): Buffer {
  const n = body.length;
  const size = n < 126 ? Buffer.from([n]) : n < 65536 ? Buffer.from([126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([127]), Buffer.from(n.toString(16).padStart(16, '0'), 'hex')]);
  const head = Buffer.concat([Buffer.from([(last ? 0x80 : 0) | opcode]), size]);
  if (!masked) return Buffer.concat([head, body]);
  head[1] |= 0x80;
  const mask = Buffer.from([7, 99, 200, 31]);
  return Buffer.concat([head, mask, Buffer.from(body.map((b, i) => b ^ mask[i & 3]))]);
}

function readFrames(chunks: Iterable<Buffer>) {
  const got = { texts: [] as string[], replies: [] as Buffer[], pongs: 0, closed: 0 };
  const reader = new FrameReader({
    text: (t) => got.texts.push(t), reply: (b) => got.replies.push(b), pong: () => got.pongs++, end: (b) => { got.closed = b.readUInt16BE(2); },
  });
  for (const c of chunks) reader.push(c);
  return got;
}

export const crewServerScenarios: { name: string; run: () => void }[] = [
  scenario('only the crew code gets you in, and a wrong one is answered slowly', (room) => {
    const a = room.join('a');
    room.tick(0.3);
    const from = Date.now();
    const no = room.knock(stranger('x'), 'WRONG-1');
    expect(no instanceof JoinError && no.code === 'wrong_code' && no.message.length > 10, `should be refused, got ${JSON.stringify(no)}`);
    expect(Date.now() - from >= WRONG_CODE_MS, 'guessing must be slow');
    expect(room.server!.online === 1 && seenBy(a) === '', 'nobody came in');
    expect(!(room.knock(stranger('y'), ' harbor-86 ') instanceof JoinError), 'small letters and spaces are fine');
  }),
  scenario('an old invite link does not lock out a browser that has the right code', (room) => {
    const a = room.join('a');
    const old = '#code=OLD-CODE';
    expect(room.click(a, () => spareCode('OLD-CODE', old)) === null, 'nothing saved, nothing to try');
    room.click(a, () => saveCode('HARBOR-86'));
    expect(room.click(a, () => knownCode(old)) === 'OLD-CODE', 'a new link still goes first: it may be to another town');
    const no = room.knock(stranger('x'), 'OLD-CODE');
    expect(no instanceof JoinError && no.code === 'wrong_code', 'the old one is refused');
    const spare = room.click(a, () => spareCode('OLD-CODE', old));
    expect(spare === 'HARBOR-86' && !(room.knock(stranger('y'), spare) instanceof JoinError), `the saved one gets them in, got ${spare}`);
    expect(room.click(a, () => spareCode('HARBOR-86', old)) === null, 'and it is tried only once');
    expect(room.click(a, () => spareCode('TYPED-1', old)) === null, 'a code typed by hand is just wrong');
  }),
  {
    name: 'crew server (#25): news that came in while the town was being built is not lost',
    run: () => {
      const pane = new GameSimulation('news').glass.windows[0].id;
      const errors: unknown[] = [];
      const log = console.error;
      console.error = (...what) => errors.push(what);
      const sim = new GameSimulation('news', {
        peerId: 'b', crewCode: 'HARBOR-86', bayIndex: 2, connected: true, send() {}, poll() {}, close() {},
        start(tell) {
          tell({ type: 'host_world', hostId: 'server', blockedBridgeIds: [] });
          tell({ type: 'glass', peerId: 'server', forPeer: 'b', ids: [pane] });
          tell({ type: 'chat_event', peerId: 'server', text: 'Vinnie is in town' });
        },
      });
      console.error = log;
      expect(!errors.length, `the game choked on it: ${String((errors[0] as unknown[])?.[1])}`);
      expect(sim.glass.broken.has(pane), 'the broken window should be broken here too');
      expect(sim.sandbox.eventLog.some((e) => e.text === 'Vinnie is in town'), 'the message should show');
    },
  },
  scenario('a line that dies without a word is noticed, and what was dropped meanwhile arrives (#715)', (room) => {
    const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 });
    room.tick(1);
    room.player(a).offline = true; // nothing arrives any more, and nobody closes the connection
    room.tick(6);
    expect(!said(a, 'Lost the crew server'), 'a few seconds are only a slow network');
    const me = a.sim.getLocalAgent();
    if (me.vehicleId) a.press('enter_exit');
    const gun = a.sim.items.find((i) => i.holderId === me.id)!;
    a.press('drop');
    expect(!gun.holderId, 'a should have put the gun down');
    room.tick(9);
    expect(said(a, 'Lost the crew server') && !a.sim.roomSync.wsConnected, 'a should know by now');
    room.back(a);
    room.tick(5);
    expect(said(a, 'Back with the crew') && seenBy(a) === 'b' && seenBy(b) === 'a', `a sees "${seenBy(a)}", b sees "${seenBy(b)}"`);
    expect(b.sim.items.some((i) => i.townLootId && i.kind === gun.kind && !i.consumed), 'b should find the gun');
    room.recount(a);
  }),
  scenario('a quiet town and a tab in the background are not a dead line (#715)', (room) => {
    const a = room.join('a', { delayMs: 60 });
    room.tick(1);
    // in the menu the game sends nothing, so nothing comes back but the server's own word
    for (let i = 0; i < 40 * 60; i++) room.idle(a);
    expect(!said(a, 'Lost the crew server') && a.sim.roomSync.wsConnected, 'alone in the menu is no reason to reconnect');
    const p = room.player(a);
    p.offline = p.asleep = true; // a laptop that was shut for half a minute, with the connection intact
    room.tick(30);
    p.offline = p.asleep = false;
    room.tick(6);
    expect(!said(a, 'Lost the crew server'), 'time asleep does not count');
  }),
  scenario('everyone gets their own bay, and it is still theirs after others joined', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n));
    expect(bayOf(a) === 1 && bayOf(b) === 2, `bays ${bayOf(a)} and ${bayOf(b)}`);
    a.sim.setPlayerName('Vinnie');
    room.tick(0.3);
    expect(room.server!.room.getSnapshot().players.a.name === 'Vinnie', 'a name typed after joining is kept');
    const storage = room.leave(a);
    const c = room.join('c');
    expect(bayOf(c) === 3, `bay 1 is taken while its owner is away, c got ${bayOf(c)}`);
    const again = room.join('a', { storage });
    room.tick(0.3);
    expect(bayOf(again) === 1 && seenBy(again) === 'b,c', `a is back in bay ${bayOf(again)}`);
  }),
  scenario('a home you bought is still yours when you come back', (room) => {
    const b = (room.join('a'), room.join('b'));
    const home = b.sim.city.buildings.find((x) => x.garageBayNumber === undefined && x.id !== b.sim.career.activeHideoutId && /hideout|warehouse|loft/i.test(x.id))!;
    room.click(b, (sim) => {
      sim.career.activeHideoutId = home.id;
      sim.career.ownedHideoutIds = [home.id];
      saveCareerToStorage(sim.career);
    });
    const back = room.join('b', { storage: room.leave(b) });
    expect(back.sim.career.activeHideoutId === home.id, `should live in ${home.id}, but lives in ${back.sim.career.activeHideoutId}`);
  }),
  {
    name: 'crew server (#25): a server that is slow to answer is asked again, and only a real no means you play alone',
    run: async () => {
      const says = (...answers: (Response | null)[]) => {
        let asked = 0;
        const found = findCrewServer(async () => {
          const answer = answers[asked++];
          if (!answer) throw new Error('no answer');
          return answer;
        }, 0);
        return found.then((is) => `${is} after ${asked}`);
      };
      const yes = () => new Response('{"crew":1}');
      const tries = [
        [await says(yes()), 'true after 1', 'a crew server'],
        [await says(null, new Response('', { status: 502 }), yes()), 'true after 3', 'one that is still starting'],
        [await says(null, null, null), 'null after 3', 'one that never answers'],
        [await says(new Response('<!doctype html>')), 'false after 1', 'only the game itself'],
        [await says(new Response('', { status: 404 })), 'false after 1', 'nothing there'],
      ];
      for (const [got, want, what] of tries) expect(got === want, `${what}: expected ${want}, got ${got}`);
    },
  },
  scenario('the same browser in a second tab takes over, and the first one stops for good', (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.3);
    const crew = room.linkOf(b);
    let told = '';
    crew.onEnd = (message) => { told = message; };
    const second = room.knock(room.player(b));
    expect(!(second instanceof JoinError) && second.peerId === 'b' && second.bayIndex === 2, 'the second tab is the same player, in the same bay');
    room.tick(8);
    expect(told.includes('another tab') && !crew.connected, `the first tab should stop, it heard "${told}"`);
    expect(second.connected && room.server!.online === 2, 'and must not push the second one out again');
    expect(seenBy(a) === '', 'the second tab has not pressed Start yet');
  }),
  scenario('the server restarts: everyone comes back by themselves, to the same bays', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 30 }));
    room.tick(0.3);
    room.stopServer();
    room.tick(6);
    expect(seenBy(a) === '' && said(a, 'Lost the crew server'), 'a plays on alone, and is told');
    room.startServer();
    room.tick(4);
    expect(seenBy(a) === 'b' && seenBy(b) === 'a' && said(a, 'Back with the crew'), `a sees "${seenBy(a)}", b sees "${seenBy(b)}"`);
    const { bayOwners } = room.server!.room.getSnapshot();
    expect(bayOwners[1] === 'a' && bayOwners[2] === 'b', `bays ${JSON.stringify(bayOwners)}`);
  }),
  scenario('an updated server tells an old page once, and only when both say which build they are (#932)', (room) => {
    const restart = (build?: string) => {
      room.stopServer();
      room.build = build;
      room.startServer();
      room.tick(6);
    };
    room.build = room.pageBuild = 'one';
    const a = room.join('a'), old = room.linkOf(a);
    room.pageBuild = undefined; // npm run dev
    const b = room.join('b'), dev = room.linkOf(b);
    room.tick(0.3);
    expect(!old.outdated && !dev.outdated, 'the same build is nothing to tell');
    restart('one');
    expect(!old.outdated && old.connected, 'the same build again');
    restart(undefined);
    expect(!old.outdated && old.connected, 'a server that does not say');
    restart('two');
    expect(old.outdated && old.connected && seenBy(a) === 'b', 'a new build is told, and everyone plays on');
    expect(!dev.outdated && dev.connected, 'a page that does not say is left alone');
    restart(undefined);
    expect(old.outdated, 'it stays true until the page is reloaded, so nobody is told twice');
    room.build = room.pageBuild = 'two';
    const fresh = room.join('a', { storage: room.leave(a) });
    expect(!room.linkOf(fresh).outdated && bayOf(fresh) === 1, 'after the reload: the same garage, and nothing to tell');
  }),
  {
    name: 'crew server (#932): the build is read from the page, wherever it stands',
    run: () => {
      expect(buildIn('<head><meta charset="UTF-8"><meta name="build" content="3fa9c01b22de"></head>') === '3fa9c01b22de', 'as the build writes it');
      expect(buildIn('<head><meta name="viewport" content="width=device-width"></head>') === undefined, 'an older page has none');
    },
  },
  scenario("a save the disk refuses doesn't end the town, and is made up for once it can be", (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.3);
    const save = room.store.save.bind(room.store);
    const { error, log } = console;
    const told: string[] = [];
    const lines = () => told.length;
    console.error = (text: string) => void told.push(text);
    console.log = (text: string) => void told.push(text);
    try {
      room.store.save = () => { throw new Error('ENOSPC: no space left on device'); };
      const pane = a.sim.glass.windows.find((p) => p.id.endsWith('/front/1'))!;
      const side = (d: number) => ({ x: pane.x + d * Math.sin(pane.yaw), y: pane.y, z: pane.z + d * Math.cos(pane.yaw) });
      a.sim.glass.shoot(side(1), side(-1));
      room.tick(12);
      expect(b.sim.glass.broken.has(pane.id) && seenBy(a) === 'b' && seenBy(b) === 'a', 'both should play on');
      expect(lines() === 1, `whoever runs the server is told once, got ${lines()}`);
      const saved = () => room.store.load('HARBOR-86')!.brokenGlassIds.includes(pane.id);
      expect(!saved(), 'the disk was full');
      room.store.save = save;
      room.tick(6);
      expect(saved(), 'the window should be saved without anything else having to happen');
      expect(lines() === 2, 'and they are told that it is');
    } finally {
      Object.assign(console, { error, log });
    }
  }),
  scenario('windows stay broken while anyone is in town, and are mended once everybody left', (room) => {
    const a = room.join('a');
    const pane = a.sim.glass.windows.find((p) => p.id.endsWith('/front/1'))!;
    const side = (d: number) => ({ x: pane.x + d * Math.sin(pane.yaw), y: pane.y, z: pane.z + d * Math.cos(pane.yaw) });
    room.tick(0.3);
    a.sim.glass.shoot(side(1), side(-1));
    room.tick(0.3);
    const b = room.join('b');
    room.leave(a);
    room.tick(1);
    const c = room.join('c');
    expect(b.sim.glass.broken.has(pane.id) && c.sim.glass.broken.has(pane.id), 'c comes in after a left and still finds it broken');
    room.leave(b);
    room.leave(c);
    room.tick(0.3);
    expect(!room.join('d').sim.glass.broken.has(pane.id), 'the next visit starts with whole windows');
  }),
  scenario('strangers who fill the door do not get in the way of who is already playing', (room) => {
    const a = room.join('a'), b = room.join('b');
    const wires = Array.from({ length: MAX_CONNECTIONS + 5 }, () => {
      let open = true;
      const caller = room.server!.connect({ send: () => {}, close: () => { open = false; } });
      caller.receive('{"type":"state"');
      return { caller, isOpen: () => open };
    });
    expect(!wires.at(-1)!.isOpen(), 'past the limit they are sent away');
    room.tick(11);
    expect(wires.every((w) => !w.isOpen()), 'who says nothing is sent away too');
    expect(seenBy(a) === 'b' && seenBy(b) === 'a', 'the friends never noticed');
  }),
  scenario('friends rob the Gem Exchange together, and who joins later finds it as they left it', (room) => {
    const a = room.join('a');
    const b = room.join('b');
    room.tick(0.5);
    const smash = (h: AgentHarness, i: number) => (h.sim.robbery as unknown as { ask(act: { do: 'smash'; i: number }): void }).ask({ do: 'smash', i });
    const broken = (h: AgentHarness) => h.sim.robbery.state.cases.map((c) => (c.broken ? 'x' : '.')).join('');
    smash(a, 1);
    smash(b, 4);
    room.tick(0.6);
    expect(broken(a) === '.x..x.' && broken(b) === '.x..x.', `both cases for both: ${broken(a)}, ${broken(b)}`);
    const c = room.join('c');
    room.tick(0.6);
    expect(broken(c) === '.x..x.', `the newcomer sees ${broken(c)}`);
    expect(broken(a) === '.x..x.', `and nothing is undone: ${broken(a)}`);
  }),
  {
    name: 'crew server (#25): every window, door and bridge on the map gets past the checks',
    run: (h?: AgentHarness) => {
      const { sim } = h!;
      const refused = [
        ...sim.glass.windows.flatMap((p) => [p.id, `${p.id}/transom`]).filter((id) => !validateClientMessage({ type: 'glass', ids: [id] }).ok),
        ...sim.doors.map((d) => d.def.id).filter((id) => !validateClientMessage({ type: 'door', doorId: id, holdSec: 5 }).ok),
        ...HARBOR_CITY.bridges.map((b) => b.id).filter((id) => !validateClientMessage({ type: 'bridge_smashed', bridgeId: id }).ok),
      ];
      expect(sim.glass.windows.length > 5 && sim.doors.length > 5, 'the map should have some');
      expect(!refused.length, `refused: ${refused.slice(0, 5).join(', ')}`);
      const held = validateClientMessage({ type: 'door', doorId: 'x', holdSec: 1e9 });
      expect(held.ok && !('holdSec' in held.msg), 'a door held open forever is not passed on');
    },
  },
  {
    name: 'crew server (#25): messages arrive whole however the network cuts them up, and rule breakers are cut off',
    run: () => {
      const long = 'ø'.repeat(40_000); // needs the longest kind of header
      const middle = 'x'.repeat(300);
      const bytes = Buffer.concat([
        browserFrame(1, Buffer.from('{"a":1}')), browserFrame(9, Buffer.from('hi')), browserFrame(1, Buffer.from(middle)), browserFrame(1, Buffer.from(long)),
        browserFrame(1, Buffer.from('two '), { last: false }), browserFrame(10, Buffer.alloc(0)), browserFrame(0, Buffer.from('parts')),
      ]);
      const cuts = (n: number) => Array.from({ length: Math.ceil(bytes.length / n) }, (_, i) => bytes.subarray(i * n, i * n + n));
      for (const n of [bytes.length, 1000, 7]) {
        const got = readFrames(cuts(n));
        expect(got.texts.join('|') === ['{"a":1}', middle, long, 'two parts'].join('|'), `texts are wrong when cut every ${n} bytes`);
        expect(got.replies.length === 1 && got.replies[0].subarray(2).toString() === 'hi' && got.pongs === 1 && !got.closed, 'a ping gets its answer');
      }
      const closes = (b: Buffer) => readFrames([b]).closed;
      expect(closes(browserFrame(1, Buffer.from('x'), { masked: false })) === 1002, 'unmasked');
      expect(closes(browserFrame(0, Buffer.from('x'))) === 1002, 'the end of nothing');
      expect(closes(browserFrame(2, Buffer.from('x'))) === 1003, 'not text');
      expect(closes(browserFrame(8, Buffer.alloc(0))) === 1000, 'goodbye');
      expect(closes(browserFrame(1, Buffer.alloc(MAX_MESSAGE_BYTES + 1)).subarray(0, 20)) === 1009, 'too long is refused before it has arrived');
    },
  },
  {
    name: 'crew server (#25): invite links and codes are tidied, and a player id gives nothing away',
    run: () => {
      expect(knownCode('#code=fish-86') === 'FISH-86' && knownCode('#other') === '' && knownCode('') === '', 'the code in a link');
      expect(cleanCode(' ab<c>1-2 ') === 'ABC1-2', cleanCode(' ab<c>1-2 '));
      const key = '0123456789abcdef0123456789abcdef';
      expect(/^p_[a-f0-9]{16}$/.test(playerIdFor(key)) && !playerIdFor(key).includes(key.slice(0, 8)), playerIdFor(key));
    },
  },
  {
    name: 'crew server: the small copy of a file goes only to a browser that can unpack it',
    run: () => {
      for (const yes of ['br', 'gzip, deflate, br, zstd', 'gzip, BR;q=0.5']) expect(takesBrotli(yes), `${yes} should get it`);
      for (const no of [undefined, '', 'gzip, deflate', 'gzip, br;q=0', 'br; q=0.0', 'brotli']) expect(!takesBrotli(no), `${no} should not`);
    },
  },
];
