import { RARITY_STYLE, REEL_FADE_SEC, REEL_HOLD_SEC, REEL_MAIN_SHARE, REEL_SHOWN_SEC, REEL_SPIN_SEC, reelEase, type CrateLoot } from '../sim/lockedCrates';
import type { CrateReveal } from '../sim/lockedCratesModule';

/**
 * The Locked Crate reveal (#15): a horizontal reel of prizes that whips past a centre marker and eases onto the
 * result the sim already rolled, then flashes that rarity's colour. It only plays back `reveal`; it decides nothing.
 * The Cracker's own screen (crackerScreen.ts) wears the same styles.
 * Driven by sim time, so paused captures and recordings land on the same frame every run.
 */

const CELL_W = 120;
const CELL_GAP = 8;
const PITCH = CELL_W + CELL_GAP;
const WINDOW_W = 620;
const WIN_H = 176;
const CELL_H = 124;
const CELL_TOP = (WIN_H - CELL_H) / 2;
/** how far past the prize the main run carries before easing back onto it */
const OVERSHOOT = CELL_W * 0.28;
const HOLD_SEC = REEL_HOLD_SEC;
const FADE_SEC = REEL_FADE_SEC;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);

const CSS = `
.hh-reel{position:absolute;left:50%;top:53%;transform:translate(-50%,-50%);width:${WINDOW_W + 48}px;pointer-events:none;z-index:8;display:none}
.hh-reel,.hh-reel-panel{padding:16px 24px 18px;
  background:linear-gradient(180deg,rgba(26,8,40,.94),rgba(10,4,20,.96));border:2px solid #ff2e88;
  box-shadow:0 0 0 2px #120518,0 0 28px rgba(255,46,136,.45),inset 0 0 40px rgba(34,228,255,.08);
  font:700 13px/1 'Bahnschrift','DIN Alternate','Arial Narrow',sans-serif;color:#fdf3e7;letter-spacing:.12em}
.hh-reel-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:12px;text-transform:uppercase}
.hh-reel-title{font:900 20px/1 'Arial Black',Impact,sans-serif;letter-spacing:.08em;color:#22e4ff;
  text-shadow:0 0 10px rgba(34,228,255,.7)}
.hh-reel-sub{color:#ffd23f;font-size:12px}
.hh-reel-win{position:relative;width:${WINDOW_W}px;height:${WIN_H}px;overflow:hidden;background:#07030d;
  border-top:2px solid #3b1752;border-bottom:2px solid #3b1752;
  background-image:repeating-linear-gradient(90deg,rgba(255,46,136,.06) 0 1px,transparent 1px ${PITCH}px)}
.hh-reel-win::before,.hh-reel-win::after{content:'';position:absolute;top:0;bottom:0;width:90px;z-index:2;pointer-events:none}
.hh-reel-win::before{left:0;background:linear-gradient(90deg,#07030d,transparent)}
.hh-reel-win::after{right:0;background:linear-gradient(270deg,#07030d,transparent)}
.hh-reel-strip{position:absolute;left:0;top:${CELL_TOP}px;display:flex;gap:${CELL_GAP}px;will-change:transform}
.hh-reel-cell{position:relative;flex:0 0 ${CELL_W}px;height:${CELL_H}px;background:linear-gradient(180deg,#1c1028,#120a1c);
  border:1px solid #2c1b3d;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;
  text-align:center;padding:0 8px;box-sizing:border-box;transform-origin:50% 50%}
.hh-reel-cell::after{content:'';position:absolute;left:0;right:0;bottom:0;height:6px;background:var(--rc)}
.hh-reel-glyph{width:46px;height:34px;display:flex;align-items:center;justify-content:center;border:2px solid var(--rc);
  color:var(--rc);font:900 20px/1 'Arial Black',Impact,sans-serif;box-shadow:0 0 10px var(--rc) inset}
.hh-reel-name{font-size:11px;line-height:1.2;letter-spacing:.05em;color:#e9dcf5;text-transform:uppercase}
.hh-reel-val{font-size:11px;color:#9fe8c6}
.hh-reel-mark{position:absolute;left:50%;top:0;bottom:0;width:0;z-index:5;pointer-events:none}
.hh-reel-mark::before,.hh-reel-mark::after{content:'';position:absolute;left:-12px;border:12px solid transparent;
  filter:drop-shadow(0 0 6px #ffd23f)}
.hh-reel-mark::before{top:0;border-top:18px solid #ffd23f}
.hh-reel-mark::after{bottom:0;border-bottom:18px solid #ffd23f}
.hh-reel-result{height:30px;margin-top:12px;display:flex;align-items:center;justify-content:center;gap:14px;
  text-transform:uppercase;opacity:0}
.hh-reel-rarity{font:900 22px/1 'Arial Black',Impact,sans-serif;letter-spacing:.14em}
.hh-reel-flash{position:absolute;inset:0;pointer-events:none;opacity:0;z-index:4;mix-blend-mode:screen}
`;

export const reelGlyph = (l: CrateLoot) => (l.kind === 'cash_dirty' ? '$' : l.kind === 'garbage_bag' ? '%' : '◆');

export interface CrateReel {
  update(reveal: CrateReveal | null, nowSec: number): void;
  /** true while the reel is on screen */
  readonly visible: boolean;
}

export function createCrateReel(container: HTMLElement): CrateReel {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'hh-reel';
  root.innerHTML = `<div class="hh-reel-head"><span class="hh-reel-title"></span><span class="hh-reel-sub">Locked</span></div>
    <div class="hh-reel-win"><div class="hh-reel-strip"></div><div class="hh-reel-mark"></div><div class="hh-reel-flash"></div></div>
    <div class="hh-reel-result"><span class="hh-reel-rarity"></span><span class="hh-reel-prize"></span></div>`;
  container.appendChild(root);
  const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
  const title = q('.hh-reel-title'), sub = q('.hh-reel-sub'), strip = q('.hh-reel-strip'), flash = q('.hh-reel-flash');
  const result = q('.hh-reel-result'), rarityEl = q('.hh-reel-rarity'), prize = q('.hh-reel-prize');
  let shownSeq = -1;
  let visible = false;
  let endX = 0;

  const build = (r: CrateReveal) => {
    strip.innerHTML = r.roll.strip.map((l) => `<div class="hh-reel-cell" style="--rc:${RARITY_STYLE[l.rarity].color}">
      <div class="hh-reel-glyph">${reelGlyph(l)}</div><div class="hh-reel-name">${l.label}</div>
      <div class="hh-reel-val">$${l.value.toLocaleString()}</div></div>`).join('');
    const style = RARITY_STYLE[r.roll.rarity];
    rarityEl.textContent = style.label;
    rarityEl.style.color = style.color;
    rarityEl.style.textShadow = `0 0 14px ${style.color}`;
    prize.textContent = `${r.roll.loot.label} · $${r.roll.loot.value.toLocaleString()}`;
    flash.style.background = `radial-gradient(ellipse at center, ${style.color} 0%, transparent 70%)`;
    // the marker sits mid-window: slide the strip so the prize cell lands under it
    endX = r.roll.stopIndex * PITCH + r.roll.stopOffset * CELL_W - WINDOW_W / 2;
  };

  return {
    get visible() { return visible; },
    update(reveal, nowSec) {
      const t = reveal ? nowSec - reveal.startSec : Infinity;
      const show = !!reveal && t >= 0 && t < REEL_SHOWN_SEC;
      if (!show) {
        if (visible) root.style.display = 'none';
        visible = false;
        return;
      }
      if (reveal.seq !== shownSeq) {
        shownSeq = reveal.seq;
        build(reveal);
      }
      if (!visible) root.style.display = 'block';
      visible = true;
      // start a couple of cells in so the left edge is never empty
      const startX = PITCH * 1.5 - WINDOW_W / 2;
      // the main run eases out a little past the prize, then settles back onto it
      const main = REEL_SPIN_SEC * REEL_MAIN_SHARE;
      const c = Math.min(1, Math.max(0, t / main));
      const x = t < main
        ? startX + (endX + OVERSHOOT - startX) * reelEase(c)
        : endX + OVERSHOOT * (1 - easeInOut(Math.min(1, (t - main) / (REEL_SPIN_SEC - main))));
      strip.style.transform = `translateX(${-x}px)`;
      // motion blur while it whips past, sharpening as it slows onto the prize
      const speed = t < main ? (4 * (1 - c) ** 3 * (endX + OVERSHOOT - startX)) / main : 0;
      strip.style.filter = speed > 300 ? `blur(${Math.min(5, speed / 900).toFixed(1)}px)` : '';
      const done = t >= REEL_SPIN_SEC;
      const since = t - REEL_SPIN_SEC;
      const color = RARITY_STYLE[reveal.roll.rarity].color;
      sub.textContent = done ? 'Unlocked' : 'Working the lock…';
      title.textContent = `${done ? 'Open' : 'Opening'} · ${reveal.crateLabel}`;
      result.style.opacity = done ? String(Math.min(1, since / 0.15)) : '0';
      flash.style.opacity = done ? String(Math.max(0, 0.85 - since * 1.1)) : '0';
      root.style.borderColor = done ? color : '#ff2e88';
      root.style.boxShadow = done
        ? `0 0 0 2px #120518, 0 0 ${Math.round(48 - Math.min(1, since) * 20)}px ${color}`
        : '';
      const cells = strip.children;
      const win = cells[reveal.roll.stopIndex] as HTMLElement | undefined;
      if (win) {
        win.style.borderColor = done ? color : '';
        win.style.boxShadow = done ? `0 0 18px ${color}, inset 0 0 22px ${color}55` : '';
        // the winning card pops up, then rests a little larger than the rest
        const pop = !done ? 1 : since < 0.16 ? 1 + 0.14 * (since / 0.16) : since < 0.45 ? 1.14 - 0.07 * easeInOut((since - 0.16) / 0.29) : 1.07;
        win.style.transform = pop === 1 ? '' : `scale(${pop.toFixed(3)})`;
        win.style.zIndex = done ? '3' : '';
      }
      root.style.opacity = t > REEL_SPIN_SEC + HOLD_SEC ? String(Math.max(0, 1 - (t - REEL_SPIN_SEC - HOLD_SEC) / FADE_SEC)) : '1';
    },
  };
}
