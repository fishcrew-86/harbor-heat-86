import { FISH, FISH_IDS, fightFish, fishPrice, LOANER_ROD, rollWeight, type CaughtFish, type FishId } from '../data/fishConfig';
import { BAIT_SHOPS } from '../sim/baitShop';
import { migrateCareerSave } from '../modes/economy';
import { FishFight, ROAM_M, TELL_SEC, WRAP_CLEAR_M, type FightInput, type FishMove } from '../sim/fishFight';
import { createEmptyPlayerInput } from '../sim/botAI';
import { saleValue } from '../sim/fishing';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const DT = 1 / 60;
const seeded = (seed: number) => {
  let a = Math.imul(seed, 0x9e3779b1);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
};
const still: FightInput = { reel: false, swing: 0, drag: 0, walked: 0 };

/** One strong fish with a single move, held at that move for a while */
function during(kind: FishMove, answer: (f: FishFight, m: NonNullable<FishFight['move']>) => Partial<FightInput>, seconds = 2) {
  const f = new FishFight({ power: 0.95, stamina: 40, moves: [kind], softMouth: 1 }, 18, () => 0.9);
  while (!f.move) f.step(still, DT);
  const before = { line: f.line, hook: f.hook, stamina: f.stamina, depth: f.depth };
  for (let t = 0; t < TELL_SEC + seconds && f.move && !f.end; t += DT) f.step({ ...still, ...answer(f, f.move) }, DT);
  return { f, before };
}

/** Plays the way a careful person would: sees a move a third of a second late, then answers it */
export function anglerInput(f: FishFight, walked: number): FightInput {
  const m = f.move && f.move.age > 0.35 ? f.move : null;
  const drag = m?.kind === 'run' ? 0.35 : m?.kind === 'dive' ? 0.7 : 0.6;
  return {
    reel: m?.kind !== 'run' && m?.kind !== 'headShake' && f.tension < 0.9 && !(f.fish.softMouth > 1 && f.tension > 0.5),
    swing: m?.kind === 'turn' ? (-m.side * 3) * DT : 0,
    drag: Math.max(-0.03, Math.min(0.03, drag - f.drag)),
    walked: m?.kind === 'wrap' ? walked + m.side * 2.5 * DT : walked,
  };
}
function play(c: CaughtFish, seed: number, input: (f: FishFight, walked: number) => FightInput) {
  const f = new FishFight(fightFish(c), 14, seeded(seed));
  let walked = 0;
  while (!f.end && f.age < 240) {
    const inp = input(f, walked);
    // the dock ends, as it does in the game
    inp.blocked = Math.abs(inp.walked) >= ROAM_M ? Math.sign(inp.walked) : 0;
    walked = inp.walked = Math.max(-ROAM_M, Math.min(ROAM_M, inp.walked));
    f.step(inp, DT);
  }
  return f;
}
const landed = (c: CaughtFish, input: (f: FishFight, walked: number) => FightInput) => {
  const runs = Array.from({ length: 60 }, (_, i) => play(c, i + 1, input));
  return { share: runs.filter((f) => f.end === 'landed').length / runs.length, sec: runs.reduce((s, f) => s + f.age, 0) / runs.length };
};

function atPier(h: AgentHarness) {
  const { sim } = h;
  if (sim.getLocalAgent().vehicleId) h.press('enter_exit');
  const spot = sim.fishing.spots[0];
  h.cheatTeleport(spot.x, spot.z, spot.y, 0);
  h.cheatGiveTool('rod');
  h.press('slot_2');
  return spot;
}
/** The line now: reading it through a call stops TypeScript assuming a press changed nothing */
const lineOf = (h: AgentHarness) => h.sim.fishing.line;
/** Casts, and waits for the float to go under */
function hook(h: AgentHarness, fish: FishId | null, lb = 0) {
  const { fishing } = h.sim;
  h.press('interact');
  expect(fishing.line?.phase === 'wait', 'a tap casts a short line');
  fishing.line.fish = fish && { fish, lb };
  while (!fishing.biting) h.wait(DT);
  h.press('interact');
  expect(lineOf(h)?.phase === 'fight', 'striking as the float goes under hooks the fish');
  return lineOf(h)!.fight!;
}
function reelIn(h: AgentHarness) {
  const { fishing } = h.sim;
  for (let i = 0; i < 60 * 40 && fishing.line?.phase === 'fight'; i++) h.hold({ fire: true }, DT);
}

export const fishingScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'fishing: critically injured or knocked over, you let go of the rod and the fish is gone',
    run: (h) => {
      atPier(h);
      const me = h.sim.getLocalAgent();
      h.press('interact');
      expect(lineOf(h)?.phase === 'wait', 'the line is out first');
      h.sim.knockdown.knock(me, { ...me.pos, y: me.pos.y + 1.2 }, { x: 0, y: 0, z: 0 }, false);
      h.wait(0.1);
      expect(!lineOf(h), 'knocked over: the line is gone');
      while (h.sim.knockdown.down) h.wait(0.1);
      atPier(h);
      hook(h, 'bass', 14);
      h.cheatInjured('police');
      h.wait(0.1);
      expect(h.sim.career.critical && !lineOf(h), 'critically injured: no fight goes on');
    },
  },
  {
    name: 'fishing (#811): a free loaner rod from the rack outside a bait shop is enough to fish, and the Harbor Rod is still the better one',
    run: (h) => {
      const { sim } = h, me = sim.getLocalAgent(), c = sim.career;
      const spot = sim.fishing.spots[0];
      h.press('enter_exit');
      me.slots = [null, null, null];
      c.cleanCash = c.dirtyCash = c.bankCash = 0;
      const toSpot = () => h.cheatTeleport(spot.x, spot.z, spot.y, 0);
      const carrying = () => Boolean(c.loanerRod);
      toSpot();
      h.press('interact');
      expect(!me.utilityBelt.rod && !sim.fishing.line, 'with no rod there is nothing to cast');
      expect(sim.fishing.racks.length === BAIT_SHOPS.length, `one rack for each bait shop, not ${sim.fishing.racks.length}`);
      for (const id of BAIT_SHOPS) {
        const door = sim.city.sites.find((s) => s.id === id)!.nodes.front_entry;
        const rack = sim.fishing.racks.find((r) => r.id === `rod_rack_${id}`);
        expect(rack && Math.hypot(rack.x - door.x, rack.z - door.z) < 5 && sim.city.props.some((p) => p.id.includes(rack.id) && p.solid), `${id}: a rack should stand by its front door`);
        // from the street side, facing it
        h.cheatTeleport(rack.x + Math.sin(rack.yaw) * 1.2, rack.z + Math.cos(rack.yaw) * 1.2, rack.baseY, rack.yaw + Math.PI);
        expect(!me.insideBuildingId && h.observe().prompt?.includes('Take a free Loaner Rod'), `${id}: the rack should offer it: ${h.observe().prompt}`);
        h.press('interact');
        expect(carrying() && h.observe().prompt?.includes('Put the Loaner Rod back'), `${id}: [E] takes one: ${h.observe().prompt}`);
        h.press('interact');
        expect(!carrying(), `${id}: and [E] puts it back`);
      }
      h.press('interact');
      expect(migrateCareerSave(JSON.parse(JSON.stringify(c)))?.loanerRod, 'a reload keeps it');
      toSpot();
      expect(h.observe().prompt?.includes('Hold to cast · Loaner Rod'), `the spot should let you cast it: ${h.observe().prompt}`);
      const fight = hook(h, 'mullet', 2);
      reelIn(h);
      expect(fight.end === 'landed' && c.catches.length === 1, `a mullet comes in on the loaner: ${fight.end}`);
      expect(!me.utilityBelt.rod && c.cleanCash === 0, 'it costs nothing and takes no belt slot');

      const reelSec = (reel: number) => {
        const f = new FishFight({ power: 0.3, stamina: 4, moves: [], softMouth: 1 }, 20, () => 0.5, reel);
        while (!f.end) f.step({ reel: true, swing: 0, drag: 0, walked: 0 }, DT);
        return f.age;
      };
      expect(reelSec(LOANER_ROD.reel) > reelSec(1) * 1.3, `it should reel clearly slower: ${reelSec(LOANER_ROD.reel).toFixed(1)} s against ${reelSec(1).toFixed(1)} s`);
      for (const fish of FISH_IDS) {
        const weights = Array.from({ length: 200 }, (_, i) => rollWeight(fish, () => (i + 0.5) / 200, LOANER_ROD.maxLb));
        expect(Math.max(...weights) <= LOANER_ROD.maxLb && Math.min(...weights) >= FISH[fish].lb[0], `${fish}: ${Math.min(...weights)} to ${Math.max(...weights)} lb`);
      }
      expect(Math.max(...Array.from({ length: 200 }, (_, i) => rollWeight('bass', () => (i + 0.5) / 200))) > 40, 'the giants still need the Harbor Rod');
    },
  },
  {
    name: 'fishing (#556): each move has a right answer, and ignoring it costs you',
    run: () => {
      const run = [during('run', () => ({ reel: false })), during('run', () => ({ reel: true, drag: 1 }))];
      expect(run[0].f.line === 1 && run[1].f.line < 0.8, `reeling on tight drag against a run wears the line (${run[1].f.line.toFixed(2)})`);
      const turn = [1, -1].map((k) => during('turn', (_, m) => ({ reel: true, swing: -m.side * k * 0.1 })));
      expect(turn[0].f.stamina < turn[0].before.stamina && turn[1].f.stamina > turn[0].f.stamina, 'leaning against a turn tires it; leaning with it does not');
      const wrap = [during('wrap', (_, m) => ({ walked: m.from + m.side * WRAP_CLEAR_M })), during('wrap', () => ({}), 4)];
      const post = new FishFight({ power: 0.5, stamina: 60, moves: ['wrap'], softMouth: 1 }, 40, () => 0.9);
      while (!post.move) post.step({ ...still, walked: ROAM_M }, DT);
      expect(post.move.side === -1, 'at the end of the dock it goes round a post on the side you can still walk');
      expect(post.answered({ reel: false, walked: ROAM_M, blocked: -1 }), 'and running out of dock counts as following it');
      expect(wrap[0].f.line > 0.95 && !wrap[0].f.move && wrap[1].f.line < 0.6, 'walking the dock clears the post; standing still frays the line');
      const dive = [during('dive', () => ({ reel: true, drag: 0.05 })), during('dive', () => ({ drag: -0.05 }), 2.9)];
      expect(dive[0].f.depth < 0.15 && dive[1].f.end === 'snagged', 'tight drag lifts a diving fish; a loose one reaches the rocks');
      const shake = [during('headShake', () => ({}), 1.6), during('headShake', () => ({ reel: true }), 1.6)];
      expect(shake[0].f.hook > 0.85 && shake[1].f.hook < 0.35, 'holding still rides out a head shake; reeling tears the hook');
    },
  },
  {
    name: 'fishing (#556): three ways to lose, each with its own cause',
    run: () => {
      const strong = { power: 1.2, stamina: 60, moves: ['run'] as FishMove[], softMouth: 1 };
      const tight = new FishFight(strong, 20, seeded(3));
      while (!tight.end) tight.step({ ...still, reel: true, drag: 1 }, DT);
      expect(tight.end === 'snapped', `locked drag snaps the line, got ${tight.end}`);
      const slack = new FishFight({ power: 0.2, stamina: 9, moves: [], softMouth: 1 }, 20, seeded(3));
      while (!slack.end && slack.age < 60) slack.step(still, DT);
      expect(slack.end === 'threw', `a line nobody reels loses the hook, got ${slack.end}`);
      const loose = new FishFight(strong, 30, seeded(3));
      while (!loose.end && loose.age < 120) loose.step({ ...still, reel: Math.floor(loose.age) % 3 === 0, drag: -1 }, DT);
      expect(loose.end === 'spooled', `loose drag runs out of line, got ${loose.end}`);
    },
  },
  {
    name: 'fishing (#556): small fish are easy, big fish reward reading them',
    run: () => {
      // holds the reel down from bite to end, at one drag setting
      const mashAt = (drag: number) => (f: FishFight, walked: number): FightInput => ({ ...still, reel: true, drag: drag - f.drag, walked });
      const mash = mashAt(0.5);
      const mullet = landed({ fish: 'mullet', lb: 2 }, mash);
      expect(mullet.share === 1 && mullet.sec < 7, `anyone lands a mullet: ${mullet.share}, ${mullet.sec.toFixed(1)}s`);
      for (const fish of ['bass', 'catfish'] as const) {
        const c = { fish, lb: FISH[fish].lb[1] };
        const good = landed(c, anglerInput);
        const bad = Math.max(...[0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((drag) => landed(c, mashAt(drag)).share));
        expect(good.share >= 0.9 && bad <= 0.7, `${fish}: careful ${good.share}, mashing at the best drag ${bad}`);
        expect(good.sec > 8 && good.sec < 40, `${fish} takes ${good.sec.toFixed(1)}s`);
      }
      const giant = landed({ fish: 'bass', lb: 52 }, anglerInput);
      expect(giant.share > 0.3 && giant.share < 0.9 && giant.sec < 90, `a giant can win: ${giant.share}, ${giant.sec.toFixed(1)}s`);
    },
  },
  {
    name: 'fishing (#556): cast, strike, land, keep and sell a weighed fish',
    run: (h) => {
      const { sim } = h;
      const { career, fishing } = sim;
      const spot = atPier(h);
      // a held cast flies further than a tap
      h.press('interact');
      const short = fishing.line!.distance;
      h.wait(1);
      h.press('interact');
      expect(!fishing.line, 'pressing before any nibble reels the line in');
      h.press('hold_interact');
      expect(fishing.line!.distance > short + 6, `holding casts further: ${short} then ${fishing.line!.distance}`);
      // striking at a nibble spooks it
      while (lineOf(h)!.age < (lineOf(h)!.nibbles[0] ?? 0)) h.wait(DT);
      if (lineOf(h)!.nibbles.length) {
        h.press('interact');
        expect(!fishing.line && !career.catches.length, 'striking at a nibble spooks the fish');
      }
      // too slow
      fishing.line = null;
      h.press('interact');
      h.wait(16);
      expect(!fishing.line, 'a missed take ends the cast');

      hook(h, 'mullet', 3);
      reelIn(h);
      expect(lineOf(h)?.phase === 'show' && lineOf(h)!.record, 'the catch is held up as a first record');
      expect((career.catches.length as number) === 1 && career.fishRecords.mullet === 3, 'it is kept with its weight');
      h.wait(1);
      h.press('interact');
      expect(!fishing.line, '[E] puts it away');
      hook(h, 'mullet', 2);
      h.press('give');
      expect(!fishing.showTension, '[F] is for giving things, not for the rod');
      reelIn(h);
      expect(!lineOf(h)!.record && career.fishRecords.mullet === 3, 'a smaller one is no record');
      h.wait(9);
      hook(h, null);
      reelIn(h);
      expect((career.catches.length as number) === 2, 'junk is not a fish');

      const total = saleValue(career);
      expect(total === fishPrice({ fish: 'mullet', lb: 3 }) + fishPrice({ fish: 'mullet', lb: 2 }) && fishPrice({ fish: 'mullet', lb: 2 }) === 90, 'price follows weight');
      const cash = career.cleanCash;
      h.wait(1);
      h.press('drop');
      h.press('drop');
      expect(career.cleanCash === cash + total && !career.catches.length, 'sold exactly once');
      h.cheatTeleport(spot.x, spot.z, spot.y, Math.PI);
      h.press('interact');
      expect(!fishing.line, 'no casting onto dry land');
    },
  },
  {
    name: 'fishing (#556): the fight takes the mouse and W/S, and walking off drops the line',
    run: (h) => {
      const { sim } = h;
      const spot = atPier(h);
      const f = hook(h, 'bass', 9);
      const me = sim.getLocalAgent();
      const { yaw, drag, z } = { yaw: me.yaw, drag: f.drag, z: me.pos.z };
      h.hold({ turnDeg: 40, throttle: 1 }, 0.3);
      expect(me.yaw === yaw && Math.abs(f.rod) > 0.3 && f.drag > drag + 0.1 && Math.abs(me.pos.z - z) < 0.2, 'mouse swings the rod and W tightens the drag, feet planted');
      h.press('give');
      expect(!sim.fishing.showTension, '[F] is not for fishing (#893)');
      const said = sim.sandbox.eventLog.length;
      h.press('suppressor');
      expect(sim.fishing.showTension && sim.sandbox.eventLog.length === said, '[Q] shows the tension meter and does nothing else');
      h.press('suppressor');
      expect(!sim.fishing.showTension, 'and hides it again');
      const x = me.pos.x;
      h.hold({ strafe: 1 }, 0.5);
      expect(Math.abs(me.pos.x - x) > 0.5 && sim.fishing.line, 'A and D still walk the dock');
      // the shore slopes to the water beside the spot: following a fish down it keeps the line
      for (const way of [1, -1]) {
        sim.fishing.line = null;
        h.cheatTeleport(spot.x, spot.z + 2, spot.y, way * 0.7);
        h.press('interact');
        expect(lineOf(h)?.phase === 'wait', 'casts at an angle');
        const slope = lineOf(h)!;
        slope.phase = 'fight';
        slope.fight = new FishFight({ power: 0.3, stamina: 60, moves: [], softMouth: 0.1 }, 40, () => 0.5);
        for (const strafe of [way, -way]) {
          h.hold({ strafe }, 4);
          expect(lineOf(h) === slope, `walking ${strafe} along the slope keeps the fish`);
        }
      }
      h.cheatTeleport(spot.x, spot.z - 30, spot.y);
      h.wait(0.1);
      expect(!sim.fishing.line, 'leaving drops the line');
    },
  },
  {
    name: 'fishing (#556): saves from before weights keep their fish and their value',
    run: () => {
      const c = migrateCareerSave({ fish: { mullet: 2, bass: 1, butterfly: 1 } });
      expect(c.catches.length === 4 && saleValue(c) === 2 * 90 + 180 + 750 && !('fish' in c), 'counts become fish worth the same');
      expect(migrateCareerSave(JSON.parse(JSON.stringify(c))).catches.length === 4, 'and only once');
    },
  },
];
