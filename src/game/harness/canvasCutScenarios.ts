import { bladeAt, CANVAS_VALUE, canvasQuality, CanvasCutting, cutProgress, FRAME_REACH_M, RIP_SEC, slashOf, startCanvasCut, stepCanvasCut, type CanvasCutInput, type CanvasCutState, type CanvasFrame } from '../sim/canvasCut';
import { createEmptyPlayerInput } from '../sim/botAI';
import type { AgentHarness } from './agentHarness';

/** Cutting a canvas from its frame (#859), driven by fixed input. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DT = 1 / 60;
const REST: CanvasCutInput = { cut: false, rip: false, steerX: 0, steerY: 0, push: 0 };
const INWARD = [[0, 1], [-1, 0], [0, -1], [1, 0]];

/** Someone who sees the blade `lag` seconds late and moves the mouse towards the edge at up to `hand` pixels a second */
function cutWith(s: CanvasCutState, { push, lag, hand, taut = false }: { push: number; lag: number; hand: number; taut?: boolean }): { sec: number; scraped: number } {
  const seen: number[] = [];
  let sec = 0, scraped = 0;
  while (!s.done && sec < 240) {
    seen.push(s.off);
    const late = seen[Math.max(0, seen.length - 1 - Math.round(lag / DT))];
    const want = Math.max(-hand, Math.min(hand, (0.004 - late) * 12_000)) * DT;
    const [ix, iy] = INWARD[Math.min(3, Math.floor(s.along))];
    stepCanvasCut(s, { cut: true, rip: false, steerX: ix * want, steerY: iy * want, push: Math.sign(Math.round((push - s.push) * 50)), taut }, DT);
    if (s.scraping) scraped += DT;
    sec += DT;
  }
  return { sec, scraped };
}
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const CAREFUL = { push: 0.15, lag: 0.22, hand: 260 };
const tally = (who: Parameters<typeof cutWith>[1]) => {
  const runs = SEEDS.map((seed) => { const s = startCanvasCut(1.6, 1.1, seed); const { sec } = cutWith(s, who); return { q: canvasQuality(s), sec, done: s.done, harm: s.harm }; });
  return { runs, count: (q: string) => runs.filter((r) => r.q === q).length, sec: runs.reduce((a, r) => a + r.sec, 0) / runs.length, harm: runs.reduce((a, r) => a + r.harm, 0) / runs.length };
};
const said = (t: ReturnType<typeof tally>) => `${t.count('pristine')} pristine, ${t.count('scuffed')} scuffed, ${t.count('slashed')} slashed, ${t.sec.toFixed(0)} s`;

const FRAME: CanvasFrame = { id: 'test', x: 0, y: 1.6, z: 0, yaw: 0, w: 1.6, h: 1.1 };

export const canvasCutScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'canvas cutting (#859): a slow, steady hand takes it pristine; pushing hard costs paint but saves time',
    run: () => {
      const slow = tally(CAREFUL), hard = tally({ ...CAREFUL, push: 1 });
      expect(slow.runs.every((r) => r.done) && hard.runs.every((r) => r.done), 'every cut should finish');
      expect(slow.count('pristine') >= 11, `slow: ${said(slow)}`);
      expect(hard.count('pristine') <= 3, `flat out: ${said(hard)}`);
      expect(hard.sec < slow.sec * 0.5, `flat out took ${hard.sec.toFixed(0)} s, slow ${slow.sec.toFixed(0)} s`);
      expect(slow.sec > 15 && slow.sec < 50, `slow: ${said(slow)}`);
    },
  },
  {
    name: 'canvas cutting (#859): letting the blade wander ruins it, and all three results can happen',
    run: () => {
      const drunk = tally({ push: 0.5, lag: 0, hand: 0 });
      expect(drunk.count('pristine') === 0, `no steering at all: ${said(drunk)}`);
      const seen = new Set([0.15, 0.4, 0.6, 0.8, 1].flatMap((push) => [0.22, 0.35].flatMap((lag) => tally({ push, lag, hand: 260 }).runs.map((r) => r.q))).concat(drunk.runs.map((r) => r.q)));
      expect(seen.size === 3, `only saw ${[...seen].join(', ')}`);
      expect(CANVAS_VALUE.pristine === 1 && CANVAS_VALUE.scuffed === 0.7 && CANVAS_VALUE.slashed === 0.35, 'full, 70% and 35%');
    },
  },
  {
    name: 'canvas cutting (#859): hugging the wood is safe for the paint but slow and noisy',
    run: () => {
      const s = startCanvasCut(1.6, 1.1, 3);
      let scraped = 0, sec = 0;
      while (!s.done && sec < 240) {
        const [ix, iy] = INWARD[Math.min(3, Math.floor(s.along))];
        stepCanvasCut(s, { ...REST, cut: true, steerX: -ix * 5, steerY: -iy * 5, push: 1 }, DT);
        if (s.scraping) scraped += DT;
        sec += DT;
      }
      const slow = tally(CAREFUL);
      expect(canvasQuality(s) === 'pristine', 'the frame keeps the blade off the paint');
      expect(scraped > sec * 0.8, `scraped for ${scraped.toFixed(1)} of ${sec.toFixed(1)} s`);
      expect(sec > slow.sec, `took ${sec.toFixed(0)} s, a careful cut ${slow.sec.toFixed(0)} s`);
    },
  },
  {
    name: 'canvas cutting (#859): letting go keeps the cut exactly, and mends nothing',
    run: () => {
      const s = startCanvasCut(1.6, 1.1, 5);
      for (let i = 0; i < 240; i++) stepCanvasCut(s, { ...REST, cut: true }, DT);
      const kept = JSON.stringify({ ...s, cutting: false, scraping: false });
      for (let i = 0; i < 600; i++) stepCanvasCut(s, { ...REST, steerX: 30, steerY: -30 }, DT);
      expect(JSON.stringify(s) === kept, 'the blade, the harm and the line should all wait');
      expect(cutProgress(s) > 0.05 && !s.done, 'part way round');
      // plain data: a save or a friend can carry it on
      const copy = JSON.parse(JSON.stringify(s)) as CanvasCutState;
      cutWith(s, CAREFUL);
      cutWith(copy, CAREFUL);
      expect(s.done && JSON.stringify(s) === JSON.stringify(copy), 'the same input should give the same cut');
    },
  },
  {
    name: 'canvas cutting (#859): the blade runs round without a jump, corners included',
    run: () => {
      const s = startCanvasCut(1.6, 1.1, 8);
      let last = bladeAt(s), deepest = 0;
      while (!s.done) {
        // well into the picture at every corner
        const [ix, iy] = INWARD[Math.floor(s.along)], in10cm = s.off < 0.1 ? 3 : -3;
        stepCanvasCut(s, { ...REST, cut: true, steerX: ix * in10cm, steerY: iy * in10cm, push: 1 }, DT);
        const at = bladeAt(s);
        expect(Math.hypot(at.x - last.x, at.y - last.y) < 0.014, `jumped at ${s.along.toFixed(2)}`);
        if (s.along > 1) deepest = Math.max(deepest, s.off);
        last = at;
      }
      expect(deepest > 0.08, `only ${deepest.toFixed(3)} m in`);
    },
  },
  {
    name: 'canvas cutting (#859): ripping takes a held second, always slashes it, and is loud',
    run: () => {
      const s = startCanvasCut(1.6, 1.1, 2);
      for (let t = 0; t < RIP_SEC * 0.8; t += DT) stepCanvasCut(s, { ...REST, rip: true }, DT);
      stepCanvasCut(s, REST, DT);
      expect(!s.done && s.rip === 0, 'letting go early leaves it on the wall');
      let sec = 0;
      while (!s.done && sec < 5) { stepCanvasCut(s, { ...REST, rip: true }, DT); sec += DT; }
      expect(Math.abs(sec - RIP_SEC) < 0.05 && RIP_SEC === 1, `took ${sec.toFixed(2)} s`);
      expect(canvasQuality(s) === 'slashed', 'always slashed');
      const nearly = startCanvasCut(1.6, 1.1, 2);
      for (let i = 0; i < 60 * 12; i++) stepCanvasCut(nearly, { ...REST, cut: true }, DT);
      while (!nearly.done) stepCanvasCut(nearly, { ...REST, rip: true }, DT);
      expect(canvasQuality(nearly) === 'slashed', 'even part way round');
    },
  },
  {
    name: 'canvas cutting (#859): a friend holding it taut steadies the blade',
    run: () => {
      const who = { push: 0.75, lag: 0.28, hand: 260 };
      const alone = tally(who), helped = tally({ ...who, taut: true });
      expect(helped.harm < alone.harm * 0.6, `harm ${helped.harm.toFixed(5)} with help, ${alone.harm.toFixed(5)} without`);
      expect(helped.count('pristine') > alone.count('pristine'), `helped: ${said(helped)}; alone: ${said(alone)}`);
    },
  },
  {
    name: 'canvas cutting (#859): at the wall: [E] starts, the mouse and W/S go to the blade, [E] steps away, and it can be carried on',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      const c = new CanvasCutting();
      c.hang(FRAME);
      const heard: string[] = [];
      const report = (t: string) => { heard.push(t); };
      const input = createEmptyPlayerInput();
      const standAt = (out: number) => { me.pos = { ...FRAME, y: 0, z: FRAME.z + out }; };
      standAt(3);
      expect(c.prompt(me) === null && !c.step(me, { ...input, interact: true }, DT, report), 'out of reach');
      standAt(-1);
      expect(c.prompt(me) === null, 'not from behind the wall');
      standAt(FRAME_REACH_M - 0.3);
      expect(c.prompt(me)?.startsWith('[E]'), `prompt: ${c.prompt(me)}`);
      c.step(me, { ...input, interact: true }, DT, report);
      expect(c.active, '[E] starts');
      const cut = { ...input, fireHeld: true, fireSidearm: true, throttle: 1, strafe: 1, lookDeltaX: 4 };
      for (let i = 0; i < 120; i++) c.step(me, cut, DT, report);
      const s = c.active!.cut;
      expect(cutProgress(s) > 0, 'holding left click cuts');
      const left = c.steer(cut);
      expect(!left.fireSidearm && !left.fireHeld && !left.throttle && !left.strafe && !left.lookDeltaX && !left.jump, 'nobody walks off or shoots while cutting');
      const at = cutProgress(s);
      c.step(me, { ...input, interact: true }, DT, report);
      expect(!c.active, '[E] steps away');
      expect(/carry on/i.test(c.prompt(me) ?? ''), `prompt: ${c.prompt(me)}`);
      c.step(me, { ...input, interact: true }, DT, report);
      expect(cutProgress((c as CanvasCutting).active!.cut) === at, 'carries on from the same place');
      // knocked down or dragged off: the cut waits as well
      standAt(5);
      c.step(me, input, DT, report);
      expect(!c.active && cutProgress(c.cutOf(FRAME.id)!) === at, 'moved away');
      standAt(1);
      c.step(me, { ...input, interact: true }, DT, report);
      for (let i = 0; i < 90; i++) c.step(me, { ...input, aim: true }, DT, report);
      expect(c.taken.length === 1 && c.taken[0].quality === 'slashed', `taken: ${JSON.stringify(c.taken)}`);
      for (let i = 0; i < 400; i++) c.step(me, input, DT, report);
      expect(!c.active && c.prompt(me) === null, 'an empty frame offers nothing');
    },
  },
  {
    name: 'canvas cutting (#859): in the game: the prompt shows, nobody shoots or walks off, and the world keeps going',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      h.wait(0.5);
      const me = h.sim.getLocalAgent();
      const { x, y, z } = me.pos;
      h.sim.canvases.hang({ id: 'here', x: x + Math.sin(me.yaw) * 1.4, y: y + 1.55, z: z + Math.cos(me.yaw) * 1.4, yaw: me.yaw + Math.PI, w: 1.6, h: 1.1 });
      expect(h.observe().prompt === '[E] Cut the canvas out', `prompt: ${h.observe().prompt}`);
      h.press('interact');
      const clock = h.sim.elapsedSec, yaw = me.yaw;
      h.hold({ fire: true, throttle: 1, mouseX: 180 }, 2);
      const cut = h.sim.canvases.active?.cut;
      expect(cut && cutProgress(cut) > 0.03 && cut.push > 0.9, `cut ${cut && cutProgress(cut)}`);
      expect(Math.hypot(me.pos.x - x, me.pos.z - z) < 0.05 && me.yaw === yaw, 'should stand still and keep facing it');
      expect(h.sim.elapsedSec > clock + 1.9, 'the world goes on');
      h.press('interact');
      expect(!h.sim.canvases.active, '[E] steps away');
      h.hold({ throttle: -1 }, 1);
      expect(Math.hypot(me.pos.x - x, me.pos.z - z) > 0.5, 'and you can walk again');
    },
  },
  {
    name: 'canvas cutting (#859): shot down or knocked over, you drop away from the painting, and the cut waits for you',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      h.wait(0.5);
      const me = h.sim.getLocalAgent(), { canvases, knockdown } = h.sim;
      canvases.hang({ id: 'here', x: me.pos.x + Math.sin(me.yaw) * 1.4, y: me.pos.y + 1.55, z: me.pos.z + Math.cos(me.yaw) * 1.4, yaw: me.yaw + Math.PI, w: 1.6, h: 1.1 });
      const start = () => { h.press('interact'); h.hold({ fire: true, throttle: 1 }, 2); expect(canvases.active, 'cutting first'); return cutProgress(canvases.cutOf('here')!); };
      const before = start();
      knockdown.knock(me, { ...me.pos, y: me.pos.y + 1.2 }, { x: 0.5, y: 0, z: 0 }, false);
      h.wait(0.1);
      expect(!canvases.active && cutProgress(canvases.cutOf('here')!) === before, 'knocked over: off the painting, the cut kept');
      while (knockdown.down) h.wait(0.1);
      start();
      h.cheatInjured('police');
      h.wait(0.1);
      expect(h.sim.career.critical && !canvases.active, 'critically injured: off the painting');
    },
  },
  {
    name: 'canvas cutting (#859): a slashed canvas has a slash across the picture, and it stays where it was made',
    run: () => {
      for (const seed of SEEDS) {
        const s = startCanvasCut(1.6, 1.1, seed);
        let first = '';
        while (!s.done) {
          const [ix, iy] = INWARD[Math.floor(s.along)];
          const deeper = s.off < 0.06 ? 3 : -3;
          stepCanvasCut(s, { ...REST, cut: true, steerX: ix * deeper, steerY: iy * deeper, push: 1 }, DT);
          const slash = slashOf(s);
          expect(Boolean(slash) === (canvasQuality(s) === 'slashed'), 'only a slashed one has it');
          if (!slash) continue;
          first ||= JSON.stringify(slash);
          expect(JSON.stringify(slash) === first, `seed ${seed}: the slash moved`);
          const long = Math.hypot(slash[5].x - slash[0].x, slash[5].y - slash[0].y);
          expect(long > 0.4 && slash.every((p) => Math.abs(p.x) < 0.8 && Math.abs(p.y) < 0.55), `seed ${seed}: ${long.toFixed(2)} m, ${JSON.stringify(slash)}`);
        }
        expect(first, `seed ${seed}: ${canvasQuality(s)}`);
      }
    },
  },
  {
    name: 'canvas cutting (#859): only a friend standing at the frame holds it taut',
    run: () => {
      const c = new CanvasCutting();
      c.hang(FRAME);
      const at = (x: number, z: number, inVehicle = false) => c.held(FRAME, [{ pos: { x, y: 0, z }, inVehicle }]);
      expect(at(1, 0.8), 'beside the picture');
      expect(!at(4, 0.8) && !at(0, 4) && !at(1, -0.8) && !at(1, 0.8, true) && !c.held(FRAME, []), 'not from across the room, behind the wall or a car');
    },
  },
];
