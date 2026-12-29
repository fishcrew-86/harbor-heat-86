import { validateClientMessage } from '../../../server/validators';
import { CREW_SAY_MAX, PING_SEC, cleanSay } from '../sim/crewChat';
import type { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const logged = (h: AgentHarness, start: string): string[] => h.sim.sandbox.eventLog.map((e) => e.text).filter((t) => t.startsWith(start));
const sentOf = (room: { sent: { msg: { type: string } }[] }, type: string) => room.sent.filter((s) => s.msg.type === type).length;

const LINKS = ['server', 'tabs'] as const;

export const crewChatScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...LINKS.map((link) => ({
    name: `crew chat (#760): a typed line reaches each friend once, under the sender's name (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b'), c = room.join('c');
      room.tick(1);
      expect(room.click(a, (sim) => sim.crewChat.say('  meet at the   docks ')), 'a can send a line');
      room.tick(0.5);
      for (const h of [b, c]) {
        const lines = logged(h, 'Bay 1:');
        expect(lines.length === 1 && lines[0] === 'Bay 1: meet at the docks', `${h === b ? 'b' : 'c'} got ${JSON.stringify(lines)}`);
        const [line] = h.sim.crewChat.lines;
        expect(line?.label === 'Bay 1' && line.color === '#c08bff' && !line.mine, `the chat box names them in their map colour: ${JSON.stringify(line)}`);
      }
      expect(logged(a, 'You: meet at the docks').length === 1 && !logged(a, 'Bay 1:').length, 'the sender sees it once, as theirs');
      // the same message again, as if it came by a second link: still one line
      const n = a.sim.crewChat['n'];
      b.sim.crewChat.hearSay('a', 'meet at the docks', n);
      expect(logged(b, 'Bay 1:').length === 1, 'a copy of a message shows once');
      b.sim.crewChat.hearSay('a', 'meet at the docks', n + 1);
      expect(logged(b, 'Bay 1:').length === 2, 'the same words in a new message do show');
    }),
  })),
  {
    name: 'crew chat (#760): empty, blank and too-long lines are not sent, and nor is a flood',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(1);
      const before = sentOf(room, 'crew_say');
      for (const bad of ['', '   ', '\n\t', 'x'.repeat(CREW_SAY_MAX + 1)]) {
        expect(!room.click(a, (sim) => sim.crewChat.say(bad)), `"${bad.slice(0, 12)}" should not send`);
      }
      expect(sentOf(room, 'crew_say') === before && !a.sim.crewChat.lines.length, 'nothing went out');
      expect(cleanSay('x'.repeat(CREW_SAY_MAX)) === 'x'.repeat(CREW_SAY_MAX), 'the longest line is fine');
      expect(cleanSay('one\ntwo\u0007') === 'one two', 'a line is kept to one line of printable text');
      expect(room.click(a, (sim) => sim.crewChat.say('one')) && !room.click(a, (sim) => sim.crewChat.say('two')), 'two at once: the second waits');
      room.tick(0.6);
      expect(room.click(a, (sim) => sim.crewChat.say('two')), 'a moment later it goes');
      room.tick(0.5);
      expect(logged(b, 'Bay 1:').join('|') === 'Bay 1: two|Bay 1: one', JSON.stringify(logged(b, 'Bay 1:')));
      // a friend's game that sends rubbish anyway
      b.sim.crewChat.hearSay('a', '', 999);
      b.sim.crewChat.hearSay('a', 42, 1000);
      b.sim.crewChat.hearSay('a', 'ok', 'x');
      expect(b.sim.crewChat.lines.length === 2, 'rubbish from a friend is not shown');
    }),
  },
  ...LINKS.map((link) => ({
    name: `crew chat (#760): a quick call reaches friends at the spot, then goes away (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(1);
      const spot = { ...a.sim.getLocalAgent().pos };
      spot.x += 12;
      expect(room.click(a, (sim) => sim.crewChat.ping('danger', spot)), 'a can ping');
      room.tick(0.5);
      const [ping, ...more] = b.sim.crewChat.pings;
      expect(ping && !more.length && ping.call === 'danger' && ping.label === 'Bay 1', JSON.stringify(b.sim.crewChat.pings));
      expect(Math.hypot(ping.at.x - spot.x, ping.at.z - spot.z) < 1e-6, 'at the spot they pinged');
      expect(logged(b, 'Bay 1 pinged: Danger').length === 1 && b.sim.sandbox.eventLog.find((e) => e.text.startsWith('Bay 1 pinged'))!.tone === 'alert',
        'the log says it, in red');
      expect(a.sim.crewChat.pings[0]?.mine && !logged(a, 'Bay 1 pinged').length, 'the sender sees their own ping');
      // a new call replaces their last one
      room.tick(1.1);
      expect(room.click(a, (sim) => sim.crewChat.ping('ride', spot)), 'another call');
      room.tick(0.5);
      expect(b.sim.crewChat.pings.length === 1 && b.sim.crewChat.pings[0].call === 'ride', 'one call each at a time');
      room.tick(PING_SEC - 1);
      expect(b.sim.crewChat.pings.length === 1, 'still up just before it ends');
      room.tick(1.5);
      expect(!b.sim.crewChat.pings.length && !a.sim.crewChat.pings.length, 'gone after its time');
      expect(!room.click(a, (sim) => sim.crewChat.ping('nope' as 'here', spot)) && !room.click(a, (sim) => sim.crewChat.ping('here', { x: NaN, y: 0, z: 0 })),
        'a bad call or spot is not sent');
    }),
  })),
  {
    name: 'crew chat (#760): the crew server refuses bad lines and calls, and says who sent the good ones',
    run: coop('server', (room) => {
      const at = { x: 1, y: 2, z: 3 }; // synthetic fixture
      const ok = (msg: unknown) => validateClientMessage(msg).ok;
      expect(ok({ type: 'crew_say', text: 'hi', n: 1 }) && ok({ type: 'crew_ping', call: 'here', at, n: 2 }), 'good ones pass');
      const said = validateClientMessage({ type: 'crew_say', text: '  hi  ', n: 1 });
      expect(said.ok && said.msg.type === 'crew_say' && said.msg.text === 'hi', 'the text is trimmed');
      const bad = [
        { type: 'crew_say', text: '', n: 1 },
        { type: 'crew_say', text: '    ', n: 1 },
        { type: 'crew_say', text: 'x'.repeat(CREW_SAY_MAX + 1), n: 1 },
        { type: 'crew_say', text: 'two\nlines', n: 1 },
        { type: 'crew_say', text: 7, n: 1 },
        { type: 'crew_say', text: 'hi' },
        { type: 'crew_say', text: 'hi', n: -1 },
        { type: 'crew_say', text: 'hi', n: 1.5 },
        { type: 'crew_ping', call: 'shout', at, n: 1 },
        { type: 'crew_ping', call: 'here', n: 1 },
        { type: 'crew_ping', call: 'here', at: { x: 1, y: 2 }, n: 1 },
        { type: 'crew_ping', call: 'here', at: { x: 1e9, y: 0, z: 0 }, n: 1 }, // synthetic fixture
        { type: 'crew_ping', call: 'here', at: { x: 'a', y: 0, z: 0 }, n: 1 }, // synthetic fixture
        { type: 'crew_ping', call: 'here', at, n: 'x' },
      ];
      for (const msg of bad) expect(!ok(msg), `should be refused: ${JSON.stringify(msg).slice(0, 80)}`);
      const ping = validateClientMessage({ type: 'crew_ping', call: 'here', at: { ...at, extra: 1 }, n: 3, peerId: 'someone' });
      expect(ping.ok && JSON.stringify(ping.msg) === JSON.stringify({ type: 'crew_ping', call: 'here', at, n: 3 }), 'only what it needs is kept');

      // a game that tries to speak for someone else: the server says who it really was
      const a = room.join('a'), b = room.join('b');
      room.tick(1);
      room.click(a, (sim) => sim.roomSync['transmit']({ type: 'crew_say', peerId: 'b', text: 'not me', n: 5 }));
      room.tick(0.5);
      expect(logged(b, 'Bay 1: not me').length === 1, `it comes from a: ${JSON.stringify(b.sim.sandbox.eventLog.map((e) => e.text))}`);
    }),
  },
];
