import * as THREE from 'three';
import { leanAtBelt } from './crewPose';
import type { AgentState, CareerEconomyState } from '../data/types';
import { playGameSfx } from '../audio/sfxPlayer';

import { CARD_SEC, chipsWorth, dealerHand, dealtAt, drawnAt, openSec, paysBack, paySec, playHand, resultOf, revealSec, SEATS, stackAt, total, type Blackjack, type BlackjackTable, type Card, type Friend, type Result } from '../sim/blackjack';
import { CHIP_H, CHIP_W, createChips, createTag, dollars, ease, FONT, jitter, marked, picture, printed, stackFor, YOURS } from './casinoChips';
import { createAgentRig, poseOnStool, reachFor, type AgentRig, TO_PALM } from './entityMeshes';
import { dressNpc } from './npcMeshes';
import { CARD, createCards } from './playingCards';

/**
 * The blackjack tables as the player sees them (#884): the dealer, the cards, everyone's chips and the camera over it
 * all. It only reads sim/blackjack.ts. The outcome is shown, not written: losing chips go to the dealer's rack, and the
 * dealer puts a win next to the bet.
 */
const TAU = Math.PI * 2;
const FLOOR = 0.06; // the carpet the table stands on
const FELT = 0.907;
const RANGE = 34;
const SHOE = { x: 0.56, y: FELT + 0.03, z: -0.335 }, TRAY = { x: -0.56, y: FELT + 0.07, z: -0.45 }, RACK = { x: 0, z: -0.46 };
/** The dealer's own cards */
const HOUSE = { x: -0.11, z: -0.262 };
/** Where the dealer stands, and the house's burgundy jacket */
const DEALER_Z = -0.84, JACKET = 0x6a1630, SHIRTS = [0xf1ede2, 0xf0ece1, 0xefece0];
/** How long the last card lies before the losing bets go, and before everything is cleared */
const CLEAR_AFTER = 2.5;
const MOST_CHIPS_DRAWN = 700;
const GOLD = '#e0b04c', CREAM = '#f3e8cf';

const PRINT = { x0: -1.05, x1: 1.05, z0: -0.33, z1: 0.43 };
function layoutPrint(): THREE.CanvasTexture {
  const k = 975;
  return picture(Math.round((PRINT.x1 - PRINT.x0) * k), Math.round((PRINT.z1 - PRINT.z0) * k), (g) => {
    const X = (x: number) => (x - PRINT.x0) * k, Z = (z: number) => (z - PRINT.z0) * k;
    g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
    // two curved lines of print between the dealer and the players
    const arc = (text: string, z: number, size: number, fill: string, gap: number) => {
      const r = 2.3;
      g.font = `bold ${size}px ${FONT}`; g.fillStyle = fill;
      const widths = [...text].map((ch) => g.measureText(ch).width / k + gap), all = widths.reduce((a, b) => a + b, 0);
      let at = -all / 2;
      [...text].forEach((ch, i) => { const a = (at + widths[i] / 2) / r; g.save(); g.translate(X(Math.sin(a) * r), Z(z - r + Math.cos(a) * r)); g.rotate(-a); g.fillText(ch, 0, 0); g.restore(); at += widths[i]; });
    };
    arc('BLACKJACK PAYS 3 TO 2', -0.13, 58, GOLD, 0.007);
    arc('DEALER STANDS ON 17', -0.078, 32, CREAM, 0.005);
    g.strokeStyle = 'rgba(243, 232, 207, 0.55)'; g.lineWidth = 4;
    g.beginPath(); g.roundRect(X(HOUSE.x - CARD.w / 2 - 0.012), Z(HOUSE.z - CARD.h / 2 - 0.008), (CARD.w * 2 + 0.03) * k, (CARD.h + 0.016) * k, 14); g.stroke();
    for (const { circle } of SEATS) {
      g.beginPath(); g.arc(X(circle.x), Z(circle.z), 0.052 * k, 0, TAU); g.fillStyle = 'rgba(12, 52, 36, 0.55)'; g.fill();
      g.strokeStyle = GOLD; g.lineWidth = 7; g.stroke();
    }
  });
}

/** One card on its way: from the shoe to its place, and off to the tray at the end */
interface Dealt { start: number; landed: boolean; away: number }
interface Spot { x: number; y: number; z: number; turn: number }
/** A player at a table as this game knows them */
interface Player { who: string; seat: number; colour: number; chips: readonly number[]; moves: string | null }
interface Gesture { move: string; at: number }

const spotOf = (seat: number, k: number, doubled: boolean): Spot => {
  const { cards } = SEATS[seat], side = doubled && k === 2;
  return { x: cards.x - 0.02 + k * 0.036 + (side ? 0.012 : 0), y: FELT + 0.0035 + k * 0.0016, z: cards.z + 0.012 - k * 0.014, turn: side ? Math.PI / 2 : jitter(seat * 5 + k) * 0.07 };
};
const houseSpot = (k: number): Spot => ({ x: HOUSE.x + k * (CARD.w + 0.006), y: FELT + 0.0035, z: HOUSE.z, turn: jitter(k + 31) * 0.05 });

export interface BlackjackView {
  career: CareerEconomyState;
  peers: ReadonlyMap<string, Friend>;
  me: AgentState;
  simSec: number;
  camera: THREE.Camera;
  dt: number;
}

export function createBlackjackRig(scene: THREE.Scene, blackjack: Blackjack) {
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => { owned.push(x); return x; };

  const build = (t: BlackjackTable, index: number, print: THREE.Material) => {
    const root = new THREE.Group();
    root.position.set(t.x, t.y + FLOOR, t.z);
    root.rotation.y = t.side > 0 ? 0 : Math.PI;
    const layout = new THREE.Mesh(own(new THREE.PlaneGeometry(PRINT.x1 - PRINT.x0, PRINT.z1 - PRINT.z0).rotateX(-Math.PI / 2)), print);
    layout.position.set((PRINT.x0 + PRINT.x1) / 2, FELT + 0.001, (PRINT.z0 + PRINT.z1) / 2);
    layout.receiveShadow = true;
    const dealer = createAgentRig(JACKET, SHIRTS[index]);
    dressNpc(dealer, JACKET, SHIRTS[index]);
    dealer.root.position.z = DEALER_Z;
    dealer.body.scale.setScalar(0.94);
    const glow = new THREE.Mesh(own(new THREE.RingGeometry(0.05, 0.062, 40).rotateX(-Math.PI / 2)), own(new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0, depthWrite: false })));
    root.add(layout, dealer.root, glow);
    scene.add(root);
    root.updateMatrixWorld(true);
    return { t, root, dealer, glow, hands: [new THREE.Vector3(), new THREE.Vector3()], lean: 0, id: '', sec: 0, lastStart: 0, dealt: new Map<string, Dealt>(), laid: new Map<string, { x: number; y: number; z: number; frame: number }>(), chips: 0, moves: new Map<string, string>() };
  };
  type Shown = ReturnType<typeof build>;
  let shown: Shown[] | null = null;
  let drawn: ReturnType<typeof createChips> | null = null;
  let cards: ReturnType<typeof createCards> | null = null;
  // your hand over the felt while you bet, your total, the dealer's, and what you are paid
  const pointer = new THREE.Mesh(own(new THREE.RingGeometry(0.014, 0.021, 28).rotateX(-Math.PI / 2)), own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false })));
  pointer.renderOrder = 5;
  pointer.visible = false;
  const [mineTag, houseTag, moneyTag] = [0, 1, 2].map(() => createTag(scene, own, 1, true));
  const start = () => {
    drawn = createChips(scene, own, MOST_CHIPS_DRAWN);
    cards = createCards(scene, own, 90);
    const print = printed(own, layoutPrint(), true);
    shown = blackjack.tables.map((t, i) => build(t, i, print));
    scene.add(pointer);
  };

  const gestures = new Map<string, Gesture>();
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), from = new THREE.Vector3(), aim = new THREE.Vector3(), goalAt = new THREE.Vector3(), rest = new THREE.Vector3();
  /** What the dealer's hands go for: the left one deals out of the shoe, the right one turns cards, pays and clears */
  const goal = new THREE.Vector3(), deals = new THREE.Vector3();
  let dealing = false;
  let lean = 0, seated = false, frame = 0;

  /**
   * Draws one card where it is by now, and returns true while the dealer's right hand is on it. `due` is when it leaves the
   * shoe; a card a player asked for leaves as soon as the dealer has a hand free.
   */
  const drawCard = (s: Shown, key: string, c: Card, to: Spot, due: number | null, away: number, loud: number, hidden: number): boolean => {
    const sec = s.t.round!.sec;
    let d = s.dealt.get(key);
    if (!d) {
      const begin = due ?? Math.max(sec, s.lastStart + 0.28);
      // someone who walks up to a hand finds its cards on the table
      s.dealt.set(key, (d = { start: begin, landed: sec > begin + 1, away: 0 }));
    }
    if (due === null && !d.landed) s.lastStart = Math.max(s.lastStart, d.start);
    if (sec < d.start) {
      // the hand goes back to the shoe for the next one
      if (sec < d.start - 0.16) return false;
      deals.set(SHOE.x, SHOE.y + 0.03, SHOE.z);
      dealing = true;
      return false;
    }
    const p = (sec - d.start) / CARD_SEC;
    if (p < 1 && d.away === 0) { d.away = 1; playGameSfx('card_deal', loud * 0.8); }
    if (p >= 1) d.landed = true;
    const k = ease(p), gone = ease((sec - away) / 0.45);
    let x = SHOE.x + (to.x - SHOE.x) * k, y = SHOE.y + (to.y - SHOE.y) * k + Math.sin(Math.min(1, p) * Math.PI) * 0.05, z = SHOE.z + (to.z - SHOE.z) * k;
    const turn = -0.5 * (1 - k) + to.turn;
    // face down out of the shoe, turned over as it is put down. The dealer's second card waits for the end.
    let flip = Math.PI * (1 - ease((p - 0.45) / 0.55));
    if (hidden > -Infinity) {
      const r = ease((sec - hidden) / 0.38);
      flip = Math.PI * (1 - r);
      if (r < 1) y += Math.sin(r * Math.PI) * 0.06;
    }
    if (gone > 0) {
      if (gone >= 1) return false;
      x += (TRAY.x - x) * gone; z += (TRAY.z - z) * gone; y += (TRAY.y - y) * gone + Math.sin(gone * Math.PI) * 0.05;
      flip = Math.max(flip, Math.PI * gone);
    }
    cards!.at(s.root, c, x, y, z, turn, flip);
    // it lets go half-way, and the card slides on by itself
    if (p < 0.6) { dealing = true; deals.set(Math.max(-0.05, x), y + 0.03, Math.min(-0.2, z)); }
    const held = (gone > 0 && gone < 1) || (hidden > -Infinity && sec > hidden - 0.15 && sec < hidden + 0.38);
    if (held) goal.set(x, y + 0.03, z);
    return held;
  };

  const sync = ({ career, peers, me, simSec, camera, dt }: BlackjackView): { pos: THREE.Vector3; look: THREE.Vector3 } | null => {
    const close = blackjack.tables.some((t) => Math.hypot(camera.position.x - t.x, camera.position.z - t.z) < RANGE && Math.abs(camera.position.y - t.y) < 9);
    if (!shown && close) start();
    if (!shown) return null;
    drawn!.begin(); cards!.begin();
    for (const tag of [mineTag, houseTag, moneyTag]) tag.hide();
    pointer.visible = false;
    frame++;
    const { seat, bets } = blackjack;
    shown.forEach((s, index) => {
      s.root.visible = close;
      if (!close) return;
      const { round } = s.t;
      const here = seat?.table === index;
      const loud = here ? 1 : Math.max(0, 0.7 * (1 - Math.hypot(me.pos.x - s.t.x, me.pos.z - s.t.z) / 12));
      if (round?.id !== s.id) { s.id = round?.id ?? ''; s.dealt.clear(); s.lastStart = 0; s.sec = round?.sec ?? 0; }

      const players: Player[] = [];
      const rails: [seat: number, colour: number, stacks: readonly number[]][] = here ? [[seat!.seat, YOURS, blackjack.rail(career)]] : [];
      if (bets?.table === index) players.push({ who: 'me', seat: bets.seat, colour: YOURS, chips: bets.chips, moves: bets.taken ? bets.moves : null });
      for (const [id, { blackjack: b, bayIndex }] of peers) {
        if (b?.table !== index) continue;
        const colour = marked(bayIndex ?? 1);
        players.push({ who: id, seat: b.seat, colour, chips: b.chips, moves: b.moves !== undefined && round && b.round?.id === round.id ? b.moves : null });
        if (b.rail) rails.push([b.seat, colour, b.rail]);
      }
      players.sort((a, b) => a.seat - b.seat);
      const playing = players.filter((p) => p.moves !== null), n = playing.length;
      const sec = round?.sec ?? 0, pay = round ? paySec(round) : Infinity;
      const passed = (at: number) => Boolean(round && s.sec < at && sec >= at && sec - s.sec < 1);
      let busy = false;
      dealing = false;

      // what each player did, for a knock on the felt and the friend's hand that makes it
      for (const { who, moves } of playing) {
        const was = s.moves.get(who) ?? '';
        if (moves!.length > was.length) {
          const move = moves!.at(-1)!;
          gestures.set(who, { move, at: simSec });
          if (move !== 's') playGameSfx('felt_knock', loud * (who === 'me' ? 0.9 : 0.6));
        }
        s.moves.set(who, moves!);
      }
      if (!round) s.moves.clear();

      // ---- the cards
      const ends = new Map<string, { result: Result; at: number }>();
      if (round && sec >= 0 && n) {
        const late = sec > openSec(round.seed, n) + 1.5;
        playing.forEach(({ who, seat: k, moves }, i) => {
          const hand = playHand(round.seed, k, moves!);
          const lastCard = s.dealt.get(`${who}|${hand.cards.length - 1}`);
          const bustAt = hand.ending === 'bust' ? (lastCard ? lastCard.start + CARD_SEC + 0.9 : Infinity) : Infinity;
          hand.cards.forEach((c, j) => {
            busy = drawCard(s, `${who}|${j}`, c, spotOf(k, j, hand.doubled), j < 2 ? dealtAt(i, j, n) : late && !s.dealt.size ? 0 : null, Math.min(bustAt, pay + CLEAR_AFTER + i * 0.12), loud, -Infinity) || busy;
          });
          ends.set(who, { result: resultOf(round.seed, k, moves!), at: Math.min(bustAt, pay) });
          if (who === 'me' && here && sec < Math.min(bustAt, pay + CLEAR_AFTER)) {
            const down = hand.cards.filter((_, j) => s.dealt.get(`me|${j}`)?.landed);
            const sum = total(down), spot = spotOf(k, 0, false);
            if (down.length > 1) mineTag.show([{ text: hand.ending === 'blackjack' ? 'BLACKJACK' : sum.soft && sum.n < 21 && !hand.ending ? `${sum.n - 10} / ${sum.n}` : String(sum.n), colour: sum.n > 21 ? 0xff8a7a : 0xfff6e2 }], spot.x - (hand.ending === 'blackjack' ? 0.19 : sum.soft && sum.n < 21 && !hand.ending ? 0.125 : 0.095), FELT + 0.02, spot.z - 0.01, s.root);
          }
        });
        const house = dealerHand(round.seed), shows = 2 + (round.turn === undefined ? 0 : round.draws);
        house.slice(0, shows).forEach((c, j) => {
          const due = j < 2 ? dealtAt(n, j, n) : drawnAt(round.turn!, j - 1);
          busy = drawCard(s, `house|${j}`, c, houseSpot(j), due, pay + CLEAR_AFTER + 0.1 * n, loud, j === 1 ? Math.min(revealSec(round), 1e9) : -Infinity) || busy;
        });
        const up = house.slice(0, shows).filter((_, j) => s.dealt.get(`house|${j}`)?.landed && (j !== 1 || sec > revealSec(round) + 0.38));
        if (here && up.length && sec < pay + CLEAR_AFTER) houseTag.show([{ text: String(total(up).n), colour: 0xffd98a }], HOUSE.x - 0.1, FELT + 0.01, HOUSE.z + 0.03, s.root);
        if (passed(revealSec(round))) playGameSfx('card_flip', loud);
        if (passed(pay + CLEAR_AFTER)) playGameSfx('card_sweep', loud * 0.7);
      }

      // ---- the chips
      const k = 1 - Math.exp(-dt * 10);
      s.glow.visible = false;
      for (const { who, seat: at, colour, chips, moves } of players) {
        const { circle, rail } = SEATS[at], end = ends.get(who), done = end && sec >= end.at ? sec - end.at : -1;
        const doubled = moves?.includes('d') ?? false;
        const pile = [...chips, ...(doubled ? chips : [])];
        const lost = done >= 0 && end!.result === 'lose', home = done >= 0 && !lost && done > (end!.result === 'push' ? 0.7 : 1.9);
        pile.forEach((c, i) => {
          const second = i >= chips.length, level = second ? i - chips.length : i, column = Math.floor(level / 20), y = FELT + 0.004 + (level % 20) * CHIP_H;
          const to = lost ? { x: RACK.x + jitter(i) * 0.3, y: FELT + 0.05, z: RACK.z }
            : home ? { x: rail.x, y, z: rail.z + 0.12 }
              : { x: circle.x + (second ? CHIP_W + 0.004 : 0) + column * CHIP_W + jitter(i * 3 + at) * 0.003, y, z: circle.z };
          const key = `${who}|${i}`, begin = stackAt(at, c);
          let it = s.laid.get(key);
          if (!it) s.laid.set(key, (it = { x: begin.x, y: FELT + 0.07, z: begin.z, frame }));
          it.frame = frame;
          const f = lost || home ? k * 0.6 : k;
          it.x += (to.x - it.x) * f; it.y += (to.y - it.y) * f; it.z += (to.z - it.z) * f;
          if ((lost && done > 0.8) || (home && done > 2.9)) return;
          drawn!.at(s.root, c, it.x, it.y, it.z, jitter(i * 7 + at) * 3, colour);
        });
        if (!end || done < 0) continue;
        if (lost && done < 0.45) { busy = true; goal.set(circle.x + (RACK.x - circle.x) * ease(done / 0.45), FELT + 0.05, circle.z + (RACK.z - circle.z) * ease(done / 0.45)); }
        if (who === 'me' && s.sec < end.at && lost) playGameSfx('chip_rake', loud * 0.8);
        // the dealer puts what they won beside the bet, then it all goes home
        const bet = chipsWorth(chips), back = paysBack(round!.seed, at, moves!, bet), won = back - bet * (doubled ? 2 : 1);
        if (won <= 0) continue;
        const pays = stackFor(won), out = ease(done / 0.55), off = ease((done - 1.9) / 0.5);
        const beside = (doubled ? 2 : 1) * (CHIP_W + 0.004) * (circle.x < -0.5 || circle.x > 0.5 ? 1 : 1), px = circle.x - beside + (doubled ? CHIP_W : 0);
        pays.forEach((c, i) => {
          const x = px - Math.floor(i / 10) * CHIP_W, tx = x + (rail.x - x) * off, tz = circle.z + (rail.z + 0.12 - circle.z) * off;
          if (off < 1) drawn!.at(s.root, c, RACK.x + (tx - RACK.x) * out, FELT + 0.004 + (i % 10) * CHIP_H + Math.sin(out * Math.PI) * 0.04, RACK.z + (tz - RACK.z) * out, jitter(i) * 3, colour);
        });
        if (out < 1) { busy = true; goal.set(RACK.x + (px - RACK.x) * out, FELT + 0.08, RACK.z + (circle.z - RACK.z) * out); }
        if (who === 'me' && s.sec < end.at) playGameSfx('chip_stack', loud);
        if (who === 'me' && here) {
          if (out > 0.7 && off < 1) moneyTag.show([{ text: dollars(back), colour: 0xffe08a }], circle.x + 0.15, FELT + 0.02, circle.z + 0.02, s.root);
          s.glow.visible = true;
          s.glow.position.set(circle.x, FELT + 0.0025, circle.z);
          (s.glow.material as THREE.MeshBasicMaterial).opacity = (0.65 + 0.35 * Math.sin(done * 8)) * (1 - off);
        }
      }
      for (const [key, at] of s.laid) if (at.frame !== frame) s.laid.delete(key);

      // everyone's own stacks. Yours are as tall as what you may still bet.
      const open = blackjack.open(index), under = here && open ? blackjack.stackUnder() : -1;
      for (const [at, colour, rail] of rails) {
        rail.forEach((count, c) => {
          const { x, z } = stackAt(at, c), raised = here && at === seat!.seat && under === c ? 0.012 : 0;
          for (let i = 0; i < count; i++) drawn!.at(s.root, c, x + jitter(i + c) * 0.003, FELT + 0.004 + raised + i * CHIP_H, z + jitter(i * 5 + c) * 0.003, jitter(i * 3 + c) * 3, colour);
        });
      }
      if (here && open) {
        pointer.visible = true;
        pointer.position.set(seat!.x, FELT + 0.012 + (under >= 0 ? (rails[0][2][under] ?? 0) * CHIP_H + 0.014 : 0), seat!.z).applyMatrix4(s.root.matrixWorld);
        if (bets?.chips.length) moneyTag.show([{ text: dollars(chipsWorth(bets.chips)), colour: YOURS }], SEATS[seat!.seat].circle.x + 0.13, FELT + 0.02, SEATS[seat!.seat].circle.z + 0.02, s.root);
      }
      const onTable = players.reduce((sum, p) => sum + p.chips.length * (p.moves?.includes('d') ? 2 : 1), 0);
      if (onTable !== s.chips && (!round || sec < pay)) playGameSfx('chip_lay', loud);
      s.chips = onTable;

      // ---- the dealer's hands, back at the table's edge when there is nothing to do
      const { dealer, hands: [right, left] } = s;
      const peeks = round && round.turn === undefined && n > 0 && sec > dealtAt(n, 1, n) + CARD_SEC && sec < openSec(round.seed, n) - 0.1;
      if (peeks) goal.set(houseSpot(1).x, FELT + 0.03, HOUSE.z - 0.04);
      else if (!busy) goal.set(-0.2, FELT + 0.03, -0.5);
      const follow = 1 - Math.exp(-dt * (busy ? 26 : 7));
      if (right.lengthSq() === 0) right.copy(goal);
      right.lerp(goal, follow);
      if (!dealing) deals.set(0.22, FELT + 0.03, -0.5);
      if (left.lengthSq() === 0) left.copy(deals);
      left.lerp(deals, 1 - Math.exp(-dt * (dealing ? 26 : 7)));
      const reach = (hand: THREE.Vector3) => Math.hypot(hand.x, hand.z - DEALER_Z) - 0.42, far = Math.max(0, reach(right), reach(left));
      s.lean += (Math.min(0.17, far * 0.5) - s.lean) * (1 - Math.exp(-dt * 9));
      const turn = Math.max(-0.35, Math.min(0.35, (right.x + left.x) * 0.6));
      dealer.body.rotation.set(0.03 + s.lean, 0, 0);
      dealer.torso.rotation.y = turn;
      dealer.head.rotation.set(peeks ? 0.5 : 0.28, turn * 0.8, 0);
      dealer.root.updateMatrixWorld(true);
      reachFor(dealer, 'right', goalAt.copy(right).applyMatrix4(s.root.matrixWorld));
      reachFor(dealer, 'left', goalAt.copy(left).applyMatrix4(s.root.matrixWorld));
      s.sec = sec;
    });
    drawn!.end(close); cards!.end(close);

    if (!seat) { seated = false; return null; }
    if (!seated) { seated = true; lean = 0; from.copy(camera.position); camera.getWorldDirection(aim).multiplyScalar(1.5).add(from); }
    lean = Math.min(1, lean + dt / 0.45);
    const s = shown[seat.table], spot = SEATS[seat.seat], k = ease(lean);
    pos.set(spot.x * 0.62, 1.58, 0.84).applyMatrix4(s.root.matrixWorld);
    look.set(spot.x * 0.46, 0.93, 0.005).applyMatrix4(s.root.matrixWorld);
    pos.lerpVectors(from, pos, k); look.lerpVectors(aim, look, k);
    return { pos, look };
  };

  return {
    sync,
    /** Sits a friend's body on its stool, tucked in to the table, with the hand that taps for a card or waves it away */
    pose: (rig: AgentRig, who: string, { table, seat }: { table: number; seat: number }, simSec: number) => {
      const t = blackjack.tables[table], did = gestures.get(who);
      if (!t) return;
      poseOnStool(rig, t.y + FLOOR);
      const { yaw } = blackjack.seatAt(table, seat), tuck = t.side * (SEATS[seat].z - SEATS[seat].stoolZ);
      rig.root.position.x = tuck * Math.sin(yaw);
      rig.root.position.z = -tuck * Math.cos(yaw);
      const sec = did ? simSec - did.at : 9;
      leanAtBelt(rig.torso, 0);
      if (sec > 1.35) return;
      // two knocks on the felt, sitting up, for a card; leaning in with a raised hand swept wide from side to side to stand
      const { circle } = SEATS[seat], on = ease(Math.min(1, sec / 0.25)) * ease(Math.min(1, (1.35 - sec) / 0.35)), part = Math.max(0, Math.min(1, (sec - 0.2) / 0.85));
      const stands = did!.move === 's', sweep = stands ? Math.sin(part * Math.PI * 3) : 0;
      goalAt.set(circle.x + (stands ? 0.06 + sweep * 0.3 : 0.15), FELT + (stands ? 0.2 : 0.02 + 0.24 * Math.cos(part * Math.PI * 2) ** 2), circle.z + (stands ? 0.02 : 0.12));
      // the other hand stays where it rests, on the table's edge
      rig.root.updateMatrixWorld(true);
      (rig.leftArm.userData.elbow as THREE.Group).localToWorld(rest.set(0, -TO_PALM, 0));
      leanAtBelt(rig.torso, (stands ? 0.34 : 0.14) * on, -sweep * 0.3 * on);
      goalAt.applyMatrix4(shown?.[table].root.matrixWorld ?? new THREE.Matrix4());
      rig.root.updateMatrixWorld(true);
      reachFor(rig, 'right', goalAt, on);
      reachFor(rig, 'left', rest);
    },
    dispose: () => {
      for (const s of shown ?? []) scene.remove(s.root);
      scene.remove(pointer);
      drawn?.dispose(); cards?.dispose();
      for (const tag of [mineTag, houseTag, moneyTag]) tag.dispose();
      for (const x of owned) x.dispose();
      shown = null;
    },
  };
}
