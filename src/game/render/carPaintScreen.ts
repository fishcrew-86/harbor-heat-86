import { FINISHES, finishesOf, PAINTS, type PaintPart } from '../data/carPaint';
import type { ScreenView } from '../sim/itemScreens';
import { btn, esc, mainBtn } from './itemScreenParts';
import './carPaintScreen.css';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Choosing a car's paint (#949): a fan of colour chips beside the real car, which wears whatever you pick */
export function paintScreen(view: ScreenView): string {
  const p = view.paint;
  if (!p) return '';
  const f = finishesOf(p.look.finish), now: Record<PaintPart, number> = { body: p.look.color, stripe: p.look.accentColor };
  const chip = (c: number, finish: number) => `<i class="cp-chip cp-f${finish}" style="--c:${hex(c)}"></i>`;
  const part = (id: PaintPart, name: string) => btn('part', `${chip(now[id], f[id])}<span>${name}</span>`, { key: id, cls: p.part === id ? 'is-on' : '' });
  const on = PAINTS.findIndex((c) => c.hex === now[p.part]);
  return `<div class="cp-head"><b>${esc(p.label)}</b></div>
    <div class="cp-parts">${part('body', 'Body')}${part('stripe', 'Stripe')}</div>
    <div class="cp-finishes">${FINISHES.map((name, i) => btn('finish', `${chip(now[p.part], i)}<span>${name}</span>`, { key: String(i), cls: f[p.part] === i ? 'is-on' : '' })).join('')}</div>
    <div class="cp-colors">${PAINTS.map((c, i) => `<button data-action="color" data-key="${i}" aria-label="${c.name}" title="${c.name}" class="${i === on ? 'is-on' : ''}">${chip(c.hex, f[p.part])}</button>`).join('')}</div>
    <div class="cp-name">${on < 0 ? 'Factory colour' : PAINTS[on].name} · ${FINISHES[f[p.part]]}</div>
    ${mainBtn(view) || '<div class="cp-none">Pick a colour or finish</div>'}`;
}
