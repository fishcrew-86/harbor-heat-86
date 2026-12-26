import { ESSENTIALS, activeEssential, isEssential } from '../data/essentials';
import { FLEET_ROUTES, hirePrice } from '../data/fleetConfig';
import { GUNS, gunAmmoText, isGun } from '../data/gunConfig';
import { ITEM_TEMPLATES, PRINTER_CATALOG, UTILITY_TOOL_SHOP, isPrinter } from '../data/itemConfig';
import { RAT_FEEDS, RAT_PEN, RATS, type RatFeed, type RatKind, type RatPenStatus } from '../data/ratPen';
import { REAL_ESTATE_TIERS } from '../data/economyConfig';
import type { ItemKind, PrinterStatus, UtilityToolId } from '../data/types';
import { DEBT_DAILY_GROWTH, IMPOUND_FEE, debtTomorrow, equippedTools, hiddenCashCap } from '../modes/economy';
import { FRONT_DAILY_LAUNDER_CAP, launderTimeLeft } from '../modes/frontSafe';
import type { ScreenView } from '../sim/itemScreens';
import { boxedRats } from '../sim/ratRanch';
import { formatTownClock } from '../sim/simClock';
import { RAM_BUMPER_COST, type SimSnapshot } from '../sim/simulation';
import { offers, type Offer } from '../sim/storefront';
import { icon } from './itemScreenIcons';
import './itemScreens.css';

/**
 * The pictures behind [E] (#542, ADR-026). Each usable item's screen is shaped like the item, with the Burner Phone's
 * colours, icons and buttons. The sim owns which screen is open and what its buttons do (sim/itemScreens.ts).
 */
const GOLD = '#ffd164', MINT = '#66efd0', RED = '#ff7989', VIOLET = '#c4a4ff', BLUE = '#6dceff';
const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pct = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100);
const nameOf = (kind: ItemKind) => ITEM_TEMPLATES[kind]?.shortLabel ?? ITEM_TEMPLATES[kind]?.label ?? kind;

type LaptopApp = 'Darkweb' | 'Orders' | 'Hideout';
const APPS: Record<LaptopApp, string> = { Darkweb: VIOLET, Orders: GOLD, Hideout: MINT };
type ShopTab = Offer['tab'] | 'Sell';
const TAB_COLOR: Record<ShopTab, string> = { Tools: BLUE, Weapons: RED, Hideout: MINT, Sell: GOLD };
const PRINTER_LIGHT: Record<PrinterStatus, [string, string]> = {
  printing: ['PRINTING', MINT], daily_max: ['DONE FOR TODAY', GOLD], full: ['FULL', GOLD], no_power: ['NO POWER', RED],
};
const PEN_LIGHT: Record<RatPenStatus, [string, string]> = {
  breeding: ['BREEDING', MINT], full: ['FULL', GOLD], no_feed: ['NO FEED', GOLD], no_power: ['NO POWER', RED],
};

function btn(action: string, label: string, { key = '', cls = '', off = false }: { key?: string; cls?: string; off?: boolean } = {}): string {
  return `<button data-action="${action}" data-key="${esc(key)}" class="${cls}" ${off ? 'disabled' : ''}>${label}</button>`;
}

/** The screen's main action: the big button that [E] presses */
function mainBtn({ main }: ScreenView): string {
  if (!main) return '';
  return btn(main.action, `<kbd>E</kbd><span>${esc(main.label)}${main.blocked ? `<small>${esc(main.blocked)}</small>` : ''}</span>`,
    { key: main.key, cls: 'is-main', off: !!main.blocked });
}
const bar = (part: number, color = 'var(--accent)') => `<div class="is-bar"><i style="width:${pct(part)}%;background:${color}"></i></div>`;
const row = (label: string, value: string) => `<div class="is-row"><span>${label}</span><b>${value}</b></div>`;
const tag = (label: string, color: string) => `<em class="is-tag" style="--ink:${color}">${label}</em>`;
const cashChips = ({ career: c }: SimSnapshot) =>
  `<div class="is-cash"><span class="is-clean">CLEAN <b>${usd(c.cleanCash)}</b></span><span class="is-clean">BANK <b>${usd(c.bankCash)}</b></span><span class="is-dirty">DIRTY <b>${usd(c.dirtyCash)}</b></span></div>`;

export class ItemScreenUI {
  private snap?: SimSnapshot;
  private shown = '';
  /** The newest event when it opened: older news doesn't belong on this screen */
  private seenEvent = -1;
  private html = '';
  private app: LaptopApp | null = null;
  private tab: ShopTab = 'Tools';
  private pointerDown = false;

  constructor(private root: HTMLElement, private onAction: (action: string, key: string) => void) {
    root.style.display = 'none';
    root.setAttribute('role', 'dialog');
    // a redraw between press and release would swallow the click
    root.addEventListener('pointerdown', () => { this.pointerDown = true; });
    window.addEventListener('pointerup', () => { setTimeout(() => { this.pointerDown = false; }); });
    root.onclick = (e) => {
      const el = (e.target as Element).closest('button');
      const action = el?.dataset.action;
      if (!action) return;
      const key = el.dataset.key ?? '';
      if (action === 'app') this.app = (key as LaptopApp) || null;
      else if (action === 'tab') this.tab = key as ShopTab;
      else return this.onAction(action, key);
      this.pointerDown = false;
      this.draw(true);
    };
  }

  public get isOpen(): boolean {
    return this.shown !== '';
  }

  public update(snap: SimSnapshot): void {
    this.snap = snap;
    const id = snap.screen ? `${snap.screen.id}|${snap.screen.ref}` : '';
    if (id !== this.shown) {
      this.shown = id;
      this.seenEvent = snap.hud.eventLog[0]?.id ?? -1;
      this.app = null;
      this.html = '';
      this.pointerDown = false;
      this.root.style.display = id ? 'block' : 'none';
      if (id) this.draw(true);
      else this.root.innerHTML = '';
    } else if (id && !this.pointerDown) this.draw(false);
    if (id) this.tickClock();
  }

  /** On its own: a town minute is a quarter second, too often to rebuild the buttons under the mouse */
  private tickClock(): void {
    const el = this.root.querySelector('[data-clock]'), time = formatTownClock(this.snap!.townClock);
    if (el && el.textContent !== time) el.textContent = time;
  }

  /** Keys while a screen is open. False lets the game have the key. */
  public key(code: string, repeat: boolean): boolean {
    const view = this.snap?.screen;
    if (!view) return false;
    const buttons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('button[data-action]:not(:disabled)'));
    const at = buttons.findIndex((b) => b === document.activeElement);
    if (code === 'Escape' || code === 'Backspace') {
      if (repeat) return true;
      if (this.app) {
        this.app = null;
        this.draw(true);
      } else this.onAction('close', '');
    } else if (code === 'KeyE') {
      if (repeat) return true;
      if (view.main) this.onAction('main', '');
      // only the laptop is all buttons; elsewhere no main action means [E] has nothing left to do
      else if (view.id === 'laptop') buttons[at]?.click();
    } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      if (!repeat) buttons[at]?.click();
    } else if (code.startsWith('Arrow')) {
      const step = code === 'ArrowUp' || code === 'ArrowLeft' ? -1 : 1;
      buttons[Math.max(0, Math.min(at + step, buttons.length - 1))]?.focus();
    } else return false;
    return true;
  }

  private draw(reset: boolean): void {
    const s = this.snap, view = s?.screen;
    if (!s || !view) return;
    const last = s.hud.eventLog[0];
    const note = last && last.id !== this.seenEvent && last.age < 5 ? last : null;
    const html = this.body(s, view)
      + `<div class="is-foot"><p class="is-note is-${note?.tone ?? 'info'}">${note ? esc(note.text) : ''}</p>
        ${this.app ? btn('app', '‹ Back <kbd>ESC</kbd>', { cls: 'is-close' }) : btn('close', 'Close <kbd>ESC</kbd>', { cls: 'is-close' })}</div>`;
    if (!reset && html === this.html) return;
    this.html = html;
    const focus = document.activeElement as HTMLElement | null;
    const [action, key] = [focus?.dataset.action, focus?.dataset.key];
    const scroll = this.root.querySelector('.is-scroll')?.scrollTop ?? 0;
    this.root.className = `sr-modal is-screen is-${view.id}`;
    this.root.setAttribute('aria-label', view.name);
    this.root.innerHTML = html;
    this.tickClock();
    const buttons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('button[data-action]:not(:disabled)'));
    const same = buttons.find((b) => b.dataset.action === action && b.dataset.key === key);
    (((!reset || action === 'tab') && same) || (reset && buttons.find((b) => b.classList.contains('is-main'))) || buttons[0])?.focus({ preventScroll: true });
    const list = this.root.querySelector('.is-scroll');
    if (!reset && list) list.scrollTop = scroll;
  }

  private body(s: SimSnapshot, v: ScreenView): string {
    switch (v.id) {
      case 'laptop': return this.laptop(s);
      case 'tool_locker': return this.locker(s);
      case 'key_rack': return this.keyRack(s, v);
      case 'cash_stash': return this.cashStash(s, v);
      case 'hidden_safe': return this.hiddenSafe(s, v);
      case 'bed': return this.bed(s, v);
      case 'fleet_screen': return this.fleet(s, v);
      case 'printer': return this.printer(v);
      case 'rat_pen': return this.ratPen(v);
      case 'front': return this.register(s, v);
      case 'auto_bay': return this.workOrder(s, v);
      case 'bank': return this.teller(s, v);
      case 'fence': return this.fence(s, v);
      case 'precinct': return this.impound(s, v);
      case 'loan_shark': return this.loanShark(s, v);
      case 'keypad': return this.keypad(s, v);
      case 'security_console': return this.cctv(s, v);
    }
  }

  // --- the laptop -------------------------------------------------------------------------------------------------

  private laptop(s: SimSnapshot): string {
    const c = s.career, app = this.app;
    let body: string;
    if (!app) {
      const badges: Record<LaptopApp, number> = { Darkweb: 0, Orders: c.order ? 1 : 0, Hideout: c.placeableInventory.length };
      body = `<div class="is-desktop">${(Object.keys(APPS) as LaptopApp[]).map((name) =>
        btn('app', `${icon(name, APPS[name])}${badges[name] ? `<b class="is-badge">${badges[name]}</b>` : ''}<span>${name}</span>`, { key: name })).join('')}</div>`;
    } else if (app === 'Darkweb') body = this.shop(s);
    else if (app === 'Orders') body = this.orders(s);
    else body = this.home(s);
    return `<div class="is-lid" style="--accent:${app ? APPS[app] : MINT}">
        <div class="is-lcd">
          <div class="is-status">HARBOR-OS <span data-clock></span> DAY ${c.day}</div>
          <div class="is-title">${app ?? 'Desktop'}<span>${app === 'Darkweb' ? '/ HAND OR VAN DELIVERY' : app ? '/ APP' : '/ HOME'}</span></div>
          <div class="is-content is-scroll">${body}</div>
          ${cashChips(s)}
        </div>
        <div class="is-brand">HARBOR <b>86</b> PORTABLE</div>
      </div>
      <div class="is-hinge"></div>
      <div class="is-deck"><div class="is-keys"></div><div class="is-ball"></div></div>`;
  }

  private shop(s: SimSnapshot): string {
    const { career: c, localAgent: me } = s;
    const held = s.items.filter((i) => !i.consumed && me.slots.includes(i.id));
    const tabs = (Object.keys(TAB_COLOR) as ShopTab[]).map((t) =>
      btn('tab', t, { key: t, cls: t === this.tab ? 'is-on' : '' })).join('');
    if (this.tab === 'Sell') return `<div class="is-tabs">${tabs}</div>${this.sell(s)}`;
    const cards = offers(c, held, !!s.locker.placed).filter((o) => o.tab === this.tab).map((o) => {
      const picture = o.product.startsWith('suppressor:') ? 'suppressor' : o.product;
      const short = (o.dirty ? c.dirtyCash : c.cleanCash + c.bankCash) < o.price;
      const label = isPrinter(o.product as ItemKind) ? `${o.label} · ${usd(PRINTER_CATALOG[o.product as 'printer_small'].dailyMax)} a day` : o.about ? `${o.label} (${o.about})` : o.label;
      return btn('order', `${icon(picture, TAB_COLOR[o.tab])}<span class="is-name">${esc(label)}</span>
        <span class="is-tags">${o.illicit ? tag('ILLICIT', RED) : tag('LEGAL', MINT)}${tag(o.bulky ? 'VAN' : 'HAND', '#a9b7c9')}</span>
        <strong class="${o.dirty ? 'is-dirty' : 'is-clean'}">${o.blocked ? esc(o.blocked) : `${usd(o.price)} ${o.dirty ? 'dirty' : 'clean'}`}</strong>`,
        { key: o.product, cls: `is-card ${short && !o.blocked ? 'is-short' : ''}`, off: !!c.order || !!o.blocked });
    }).join('');
    return `<div class="is-tabs">${tabs}</div>
      ${c.order ? `<p class="is-warn">One order at a time. Collect ${esc(c.order.label)} first.</p>` : ''}
      <div class="is-shelf">${cards}</div>`;
  }

  /** What buyers will take off you (#395) */
  private sell({ career: c }: SimSnapshot): string {
    const boxed = boxedRats(c);
    const cards = (Object.keys(RATS) as RatKind[]).filter((k) => boxed[k]).map((k) =>
      btn('sell_rats', `${icon('rat_pen', GOLD)}<span class="is-name">${boxed[k]} ${boxed[k] === 1 ? RATS[k].label : RATS[k].plural}<small>${RATS[k].buyer} · ${usd(RATS[k].price)} each</small></span>
        <strong class="is-clean">Sell for ${usd(boxed[k] * RATS[k].price)} clean</strong>`, { key: k, cls: 'is-card' })).join('');
    return cards ? `<div class="is-shelf">${cards}</div><p class="is-dim">Buyers pay straight into your Bank.</p>`
      : '<div class="is-empty">Nothing to sell yet<small>Raise rats in a Rat Pen and box them up. They sell here.</small></div>';
  }

  private orders({ career: { order: o } }: SimSnapshot): string {
    if (!o) return '<div class="is-empty">No order on the way<small>Pick something in Darkweb. Parcels reach Chrome Alley in 15 seconds.</small></div>';
    const stage = o.carrier ? 2 : o.remaining > 0 ? 0 : 1;
    const steps = ['On its way', 'At the Dead-Drop', 'In your hands'];
    const next = [`${Math.ceil(o.remaining)}s until it lands`, o.bulky ? 'Collect it with a van or truck' : 'Collect it in Chrome Alley', 'Take it home and press E'];
    return `<div class="is-parcel">${icon('Orders', GOLD)}<div><h2>${esc(o.label)}</h2>
        ${o.illicit ? tag('ILLICIT · police can seize it', RED) : tag('LEGAL', MINT)}</div></div>
      <ol class="is-steps">${steps.map((t, i) => `<li class="${i < stage ? 'is-done' : i === stage ? 'is-now' : ''}">${t}</li>`).join('')}</ol>
      <p class="is-big">${next[stage]}</p>${btn('route', 'Pin it on the GPS', { cls: 'is-wide' })}`;
  }

  private home(s: SimSnapshot): string {
    const c = s.career;
    const held = s.items.find((i) => i.id === s.localAgent.slots[s.localAgent.activeSlot]);
    const spare = c.placeableInventory.map((it) => `<div class="is-spare">${icon(it.kind, MINT)}<b>${esc(nameOf(it.kind))}</b>
      ${btn('place', 'Place', { key: it.id })}
      ${isEssential(it.kind) && it.value ? btn('sell', `Sell ${usd(it.value / 2)}`, { key: it.id, cls: 'is-quiet' }) : ''}</div>`).join('');
    const freeRack = !s.keyRack.placed && !c.placeableInventory.some((i) => i.kind === 'key_rack')
      ? `<div class="is-spare">${icon('key_rack', MINT)}<b>Key Rack</b>${btn('place', 'Place · free', { key: 'keys' })}</div>` : '';
    const stow = held && (held.kind === 'power_cooler' || isPrinter(held.kind))
      ? btn('stow', `Put the ${esc(nameOf(held.kind))} you hold in storage`, { cls: 'is-wide' }) : '';
    return `<h2>${esc(REAL_ESTATE_TIERS[c.realEstateTier].name)}</h2>
      <div class="is-meter"><span>POWER <b>${c.powerUsed} / ${c.powerCapacity}</b></span>${bar(c.powerUsed / c.powerCapacity, c.powerUsed >= c.powerCapacity ? GOLD : MINT)}</div>
      <h3>Not placed yet</h3>
      ${spare + freeRack || '<p class="is-dim">Everything you own is placed. Buy more in Darkweb.</p>'}${stow}
      ${btn('pack', 'Pack up this laptop', { cls: 'is-quiet is-wide' })}`;
  }

  // --- hideout furniture ------------------------------------------------------------------------------------------

  private locker(s: SimSnapshot): string {
    const { career: c, localAgent: me } = s;
    const gear = c.storedGear.map((g, i) => {
      const [kind, label] = 'tool' in g ? [g.tool, UTILITY_TOOL_SHOP[g.tool].label] : [g.gun.kind, GUNS[g.gun.kind].shortLabel];
      return `<div class="is-slot ${g.hidden ? 'is-hid' : ''}">${btn('take', `${icon(kind, g.hidden ? VIOLET : BLUE)}<span>${esc(label)}</span>`, { key: String(i) })}
        ${btn('protect', g.hidden ? 'In the safe · bring back' : 'Hide in the safe', { key: String(i), cls: 'is-quiet' })}</div>`;
    });
    while (gear.length < 6) gear.push('<div class="is-slot is-none"></div>');
    const belt = equippedTools(me.utilityBelt).map((t: UtilityToolId) =>
      btn('store', `${icon(t, GOLD)}<span>${esc(UTILITY_TOOL_SHOP[t].label)}</span>`, { key: t }));
    while (belt.length < 3) belt.push('<div class="is-loop"></div>');
    const guns = s.items.filter((i) => !i.consumed && me.slots.includes(i.id) && isGun(i.kind)).map((i) =>
      btn('store', `${icon(i.kind, RED)}<span>${isGun(i.kind) ? GUNS[i.kind].shortLabel : ''} · ${gunAmmoText(i)}</span>`, { key: i.id }));
    return `<div class="is-doors"><div class="is-door is-left"><i></i></div>
      <div class="is-cabinet"><div class="is-plate">TOOL LOCKER</div>
        <div class="is-shelves is-scroll">${gear.join('')}</div>
        <p class="is-dim">Click something to take it. Raids search the shelves, not the safe.</p>
        <div class="is-belt"><b>ON YOU</b>${belt.join('')}${guns.join('')}</div>
        ${btn('pack', 'Pack up the empty locker', { cls: 'is-quiet is-wide', off: c.storedGear.some((g) => !g.hidden) })}
      </div>
      <div class="is-door is-right"><i></i></div></div>`;
  }

  private keyRack({ keyRack, career }: SimSnapshot, v: ScreenView): string {
    const keys = keyRack.cars.map((car) => {
      const kind = car.id.includes('truck') ? 'truck' : 'sedan';
      const inHand = car.id === career.roadKey;
      const [state, color] = car.impounded ? ['IMPOUNDED', RED] : car.stored ? ['PARKED AWAY', MINT] : inHand ? ['KEY IN HAND', GOLD] : ['OUT IN TOWN', BLUE];
      const action = car.impounded ? 'Pay at the precinct' : car.stored ? 'Take the key' : car.tow ? 'Tow it home' : 'Hang the key';
      return `<div class="is-hook ${car.stored ? '' : 'is-gone'}"><i class="is-peg"></i>
        <svg class="is-key" viewBox="0 0 40 74" aria-hidden="true"><circle cx="20" cy="17" r="13"/><circle cx="20" cy="11" r="4"/><path d="M17 29h6v38l-3 4-3-4zM23 50h6v5h-6zM23 59h5v4h-5z"/></svg>
        <div class="is-keytag">${icon(kind, color)}<b>${esc(car.label)}</b>${tag(state, color)}</div>
        ${v.main?.key === car.id ? mainBtn(v) : btn('key', `${action}${car.fee ? `<small>${car.repair ? 'repair included · ' : ''}${usd(car.fee)} clean</small>` : car.tow && !car.impounded ? '<small>cargo stays behind</small>' : ''}`, { key: car.id, off: car.impounded })}</div>`;
    }).join('');
    return `<div class="is-board"><div class="is-plate">KEYS</div><div class="is-hooks">${keys || '<p>No vehicles of yours to hang up.</p>'}</div>
      ${btn('pack', 'Take the rack down', { cls: 'is-quiet' })}</div>`;
  }

  private cashStash(s: SimSnapshot, v: ScreenView): string {
    const c = s.career;
    const box = activeEssential(c, false);
    const kind = box && isEssential(box.kind) ? box.kind : 'shoebox';
    const cap = ESSENTIALS[kind].capacity;
    const bundles = c.hideoutDirtyCash > 0 ? Math.max(1, Math.round((c.hideoutDirtyCash / cap) * 15)) : 0;
    return `<div class="is-box is-${kind}"><div class="is-boxlid"><b>${esc(ESSENTIALS[kind].label)}</b></div>
        <div class="is-inside">${Array.from({ length: 15 }, (_, i) => `<i class="${i < bundles ? 'is-bundle' : ''}"></i>`).join('')}</div>
        <div class="is-label"><strong>${usd(c.hideoutDirtyCash)}</strong><span>of ${usd(cap)} Dirty Cash</span>${bar(c.hideoutDirtyCash / cap, GOLD)}</div></div>
      ${mainBtn(v)}
      <div class="is-pair">${btn('take', 'Take it all out', { off: !c.hideoutDirtyCash })}${btn('pack', 'Pack up the box', { cls: 'is-quiet', off: !!c.hideoutDirtyCash })}</div>
      <p class="is-dim">A raid takes what's in here. The Hidden Safe keeps it.</p>`;
  }

  private hiddenSafe(s: SimSnapshot, v: ScreenView): string {
    const c = s.career, cap = hiddenCashCap(c);
    const cells = c.hiddenItems.map((h, i) => btn('take_item', `${icon(h.kind, VIOLET)}<span>${esc(nameOf(h.kind))}</span><small>Take out</small>`, { key: String(i), cls: 'is-cell' }));
    for (const g of c.storedGear) if (g.hidden) cells.push(`<div class="is-cell">${icon('tool' in g ? g.tool : g.gun.kind, BLUE)}<span>${esc('tool' in g ? UTILITY_TOOL_SHOP[g.tool].label : GUNS[g.gun.kind].shortLabel)}</span><small>From the locker</small></div>`);
    while (cells.length < s.locker.capacity) cells.push('<div class="is-cell is-none">Empty</div>');
    return `<div class="is-vault"><div class="is-vaultdoor"><div class="is-dial"><i></i></div><div class="is-lever"></div></div>
      <div class="is-vaultbox"><div class="is-plate">${esc(v.storageLabel ?? 'Hidden Safe')}</div>
        <div class="is-cells is-scroll">${cells.join('')}</div>
        <div class="is-drawer">${icon('cash', GOLD)}<div><strong>${usd(c.safeDirtyCash)}</strong><span> of ${usd(cap)} Dirty Cash</span>${bar(c.safeDirtyCash / cap, GOLD)}</div>
          ${btn('take_cash', 'Take cash', { off: !c.safeDirtyCash })}</div>
      </div></div>${mainBtn(v) || '<p class="is-dim">Bring Dirty Cash or illicit goods to hide them here.</p>'}
      <p class="is-dim">A police raid never finds what's in here.</p>`;
  }

  private bed(s: SimSnapshot, v: ScreenView): string {
    const c = s.career, item = activeEssential(c, true);
    const kind = item && isEssential(item.kind) ? item.kind : 'bed_mattress';
    const tier = ESSENTIALS[kind].tier;
    const perks = [['120 health', 1], ['Reload 25% faster', 2], ['Jobs pay 10% more', 3]] as const;
    return `<div class="is-radio"><b data-clock></b><span>${c.restedSec > 0 ? `WELL RESTED ${launderTimeLeft(c.restedSec)}` : 'ALARM OFF'}</span></div>
      <div class="is-bedtop is-${kind}"><div class="is-headboard"></div><div class="is-pillows"><i></i><i></i></div>
        <div class="is-blanket"><b>${esc(ESSENTIALS[kind].label)}</b><small>A rest gives you, for 10 minutes</small>
          ${perks.map(([label, need], i) => `${tier + 1 === need && i ? '<small>A better bed adds</small>' : ''}<span class="${tier >= need ? 'is-has' : ''}">${label}</span>`).join('')}</div></div>
      ${v.rest === null ? mainBtn(v) : `<div class="is-resting">Resting…${bar(Math.round(v.rest * 20) / 20, MINT)}</div>`}
      ${btn('pack', 'Pack up the bed', { cls: 'is-quiet is-wide' })}`;
  }

  private fleet(s: SimSnapshot, v: ScreenView): string {
    const c = s.career, max = REAL_ESTATE_TIERS[c.realEstateTier].maxAiFleet;
    const lanes = s.fleetRuns.map((r) => `<div class="is-lane">${icon('van', r.contract.assignment === 'park' ? '#a9b7c9' : GOLD)}
      <div><b>Van ${r.slot} · ${esc(r.status)}</b><small>${r.contract.deliveries} loads · ${usd(r.contract.earnings)} earned${r.contract.expenses ? ` · ${usd(r.contract.expenses)} owed` : ''}</small></div>
      <div class="is-switch">${(['east', 'pier', 'park'] as const).map((route) =>
        btn('route', route === 'park' ? 'Park' : FLEET_ROUTES[route].name, { key: `${r.slot}:${route}`, cls: r.contract.assignment === route ? 'is-on' : '' })).join('')}</div></div>`).join('');
    const routes = Object.values(FLEET_ROUTES).map((r) =>
      `<div class="is-route"><b>${r.name}</b><strong>${usd(r.gross - r.upkeep)}</strong><small>a load, after ${usd(r.upkeep)} upkeep · ${pct(r.theft)}% theft</small></div>`).join('');
    return `<div class="is-crt"><div class="is-lcd"><div class="is-status">FREIGHT DISPATCH <span>${c.aiFleetCount} / ${max} VANS</span> ${c.clockPausedInOutskirts ? 'PAUSED IN OUTSKIRTS' : 'LIVE'}</div>
        <div class="is-content is-scroll"><div class="is-routes">${routes}</div>
          ${lanes || '<div class="is-empty">No vans yet<small>A hired van runs freight for you and pays into the Bank.</small></div>'}</div></div></div>
      <div class="is-panel">${btn('hire', `Hire a van<small>${c.aiFleetCount >= max ? 'Needs a bigger hideout' : `${usd(hirePrice(c.aiFleetCount))} clean`}</small>`, { off: c.aiFleetCount >= max })}
        ${btn('job', `<kbd>E</kbd><span>${esc(v.main?.label ?? '')}<small>${esc(s.nextContract.title.replace('->', '→'))} · ${usd(s.nextContract.payoutClean)}</small></span>`, { cls: 'is-main' })}
        ${btn('pack', 'Take it down', { cls: 'is-quiet' })}</div>`;
  }

  private printer(v: ScreenView): string {
    const p = v.printer;
    if (!p) return '';
    const [state, color] = PRINTER_LIGHT[p.status];
    const notes = Math.min(6, Math.ceil((p.stored / p.dailyMax) * 6));
    return `<div class="is-machine is-${p.kind}"><div class="is-hood"><b>${esc(p.name)}</b><i class="is-led" style="--ink:${color}"></i></div>
        <div class="is-face"><div class="is-lcd"><div class="is-status">STATUS <span>${state}</span></div>
          <div class="is-content">${row('Printed today', `${usd(p.printedToday)} / ${usd(p.dailyMax)}`)}${bar(p.printedToday / p.dailyMax, color)}</div></div>
          <div class="is-knobs"><i></i><i></i><i></i></div></div>
        <div class="is-tray"><div class="is-notes">${'<i></i>'.repeat(notes)}</div><strong>${usd(p.stored)}</strong><span>Dirty Cash in the tray</span></div></div>
      <div class="is-pair">${mainBtn(v)}${btn('pick_up', 'Pick it up')}</div>`;
  }

  private ratPen(v: ScreenView): string {
    const p = v.ratPen;
    if (!p) return '';
    const [state, color] = PEN_LIGHT[p.status];
    const rat = (kind: string) => `<i class="is-rat is-${kind}">${icon('rat_pen')}</i>`;
    const grown = p.grown.feeder + p.grown.fancy, boxed = p.boxed.feeder + p.boxed.fancy;
    const names = (n: typeof p.grown) => (Object.keys(RATS) as RatKind[]).filter((k) => n[k]).map((k) => `${n[k]} ${n[k] === 1 ? RATS[k].label : RATS[k].plural}`).join(' · ');
    const next = { breeding: `${RAT_PEN.litter} ${RATS[p.raising].plural} in ${launderTimeLeft(p.litterSec)}`, full: 'Box them up to make room', no_feed: 'Fill the hopper to start', no_power: 'Your hideout is at its Power Limit' }[p.status];
    const feeds = (Object.keys(RAT_FEEDS) as RatFeed[]).map((k) => {
      const { label, raises } = RAT_FEEDS[k], cost = p.fills[k], swap = p.feed !== k && p.feedLeft > 0;
      return btn('feed', `${label} · ${cost ? usd(cost) : 'full'}<small>Raises ${RATS[raises].plural}, ${usd(RATS[raises].price)} each${swap ? '. Replaces what’s in there' : ''}</small>`, { key: k, off: !cost, cls: p.feed === k && p.feedLeft > 0 ? 'is-on' : '' });
    }).join('');
    return `<div class="is-rack"><div class="is-board7"><b>RATS</b><i class="is-led" style="--ink:${color}"></i></div>
        <div class="is-cage">${rat('feeder').repeat(p.grown.feeder)}${rat('fancy').repeat(p.grown.fancy)}${'<i class="is-rat is-none"></i>'.repeat(Math.max(0, RAT_PEN.room - grown))}</div>
        <div class="is-lcd"><div class="is-status">${state}<span>${next}</span></div>
          <div class="is-content">${row('Grown', `${grown} / ${RAT_PEN.room}`)}${row('Feed and water', `${pct(p.feedLeft)}%`)}${bar(p.feedLeft, p.feedLeft > 0.2 ? MINT : GOLD)}${row('Boxed to sell', boxed ? names(p.boxed) : 'None')}</div></div></div>
      ${mainBtn(v)}
      <div class="is-pair is-feeds">${feeds}</div>
      ${btn('pack', 'Pack up the pen', { cls: 'is-quiet is-wide' })}
      <p class="is-dim">Sell boxed rats on your laptop: Darkweb, Sell. The breeding pair always stays.</p>`;
  }

  // --- counters in town -------------------------------------------------------------------------------------------

  private register(s: SimSnapshot, v: ScreenView): string {
    const f = v.front!;
    const { def } = f;
    const color = { laundromat: BLUE, pawn_shop: GOLD, auto_respray: RED }[def.kind];
    const rate = pct(def.launderRate);
    const washing = Math.min(s.career.dirtyCash, f.left);
    const display = !f.owned ? 'FOR SALE' : f.raided ? 'RAID' : f.inSafe > 0 ? usd(f.inSafe) : 'OPEN';
    const under = !f.owned ? `${usd(def.costClean)} clean` : f.raided ? 'Hold the safe!' : f.inSafe > 0 ? `being laundered · ${launderTimeLeft(f.secLeft)} left` : 'safe is empty';
    return `<div class="is-sign" style="--ink:${color}">${icon(def.kind, color)}<b>${esc(def.name)}</b></div>
      <div class="is-pole"></div>
      <div class="is-register"><div class="is-readout ${f.raided ? 'is-alarm' : ''}"><strong>${display}</strong><span>${under}</span></div>
        <div class="is-regbody"><div class="is-regkeys"></div><div class="is-tape">
          ${row('You get back', f.owned && washing ? `${rate}% · ${usd(Math.round(washing * def.launderRate))}` : `${rate}%`)}${row('Raid risk', `${pct(def.raidRiskPerDrop)}% per heat`)}
          ${f.owned ? row('Room today', `${usd(f.left)} / ${usd(FRONT_DAILY_LAUNDER_CAP)}`) : row('Takes a day', usd(FRONT_DAILY_LAUNDER_CAP))}
          ${!f.owned && f.dirtyPrice ? row('First Front', `or ${usd(f.dirtyPrice)} dirty`) : ''}</div></div>
        <div class="is-till">${mainBtn(v)}</div></div>
      ${def.kind === 'auto_respray' ? this.bayLines(v) : ''}${cashChips(s)}`;
  }

  /** Repairs and the ram bumper for the car you brought */
  private bayLines(v: ScreenView): string {
    const car = v.vehicle;
    if (!car) return '<div class="is-bay"><p class="is-dim">Park your own car outside for repairs.</p></div>';
    const fine = car.health >= 1 && !car.disabled;
    const bumper = car.bumper === 'fits' ? btn('bumper', `Fit it<small>${usd(RAM_BUMPER_COST)} clean</small>`) : `<b>${car.bumper === 'fitted' ? 'Fitted' : 'Vans and trucks only'}</b>`;
    return `<div class="is-bay"><div class="is-car">${icon(car.archetype, car.disabled ? RED : MINT)}<div><b>${esc(car.label)}</b><small>${car.disabled ? 'WRECKED' : `${pct(car.health)}% condition`}</small>${bar(car.health, car.health > 0.5 ? MINT : RED)}</div></div>
      <div class="is-line"><span>Repair and respray</span>${fine ? '<b>Perfect shape</b>' : v.main?.action === 'repair' ? `<b>${usd(car.cost)}</b>` : btn('repair', `Repair<small>${usd(car.cost)} clean</small>`)}</div>
      <div class="is-line"><span>Armored ram bumper<small>Smashes one bridge roadblock</small></span>${bumper}</div></div>`;
  }

  private workOrder(s: SimSnapshot, v: ScreenView): string {
    return `<div class="is-clip"></div><div class="is-paper"><div class="is-head">${icon('auto_respray', RED)}<b>${esc(v.name)}</b><span>WORK ORDER</span></div>
      ${this.bayLines(v)}</div><div class="is-pair">${mainBtn(v)}${v.main?.action === 'exit' ? '' : btn('exit', 'Get out')}</div>${cashChips(s)}`;
  }

  private teller(s: SimSnapshot, v: ScreenView): string {
    const c = s.career;
    const amounts = [1000, 5000, 20000];
    return `<div class="is-atm"><div class="is-marquee">CLEARING HOUSE <b>BANK</b></div>
      <div class="is-atmrow"><div class="is-lcd"><div class="is-status">WELCOME <span data-clock></span></div>
          <div class="is-content"><small>IN THE BANK</small><h2>${usd(c.bankCash)}</h2>${row('In your Wallet', usd(c.cleanCash))}<p class="is-dim">Bank money is safe from robbers and busts.</p></div></div>
        <div class="is-side"><small>TAKE OUT</small>${amounts.map((n) => btn('withdraw', usd(n), { key: String(n), off: c.bankCash < n })).join('')}
          ${btn('withdraw', 'Everything', { key: String(c.bankCash), off: !c.bankCash })}</div></div>
      <div class="is-cashslot"><i></i></div>${mainBtn(v)}</div>`;
  }

  private fence(s: SimSnapshot, v: ScreenView): string {
    const goods = v.goods ?? [];
    const total = goods.reduce((n, g) => n + g.value, 0);
    return `<div class="is-lamp"></div><div class="is-mat"><div class="is-plate">THE FENCE</div>
        ${goods.map((g) => `<div class="is-good">${icon('crate', VIOLET)}<b>${esc(g.label)}</b><strong>${usd(g.value)}</strong></div>`).join('')
          || '<div class="is-empty">"Got something for me?"<small>The Fence buys Tech Crates and Sample Cases. Carry them in.</small></div>'}</div>
      <div class="is-scale"><i></i><div><strong>${usd(total)}</strong><span>offer, in Dirty Cash</span></div></div>${mainBtn(v)}${cashChips(s)}`;
  }

  private impound(s: SimSnapshot, v: ScreenView): string {
    const cars = v.impounded ?? [];
    return `<div class="is-clip"></div><div class="is-paper"><div class="is-head"><span class="is-badge7">★</span><b>Harbor City Police</b><span>VEHICLE RELEASE</span></div>
        ${cars.map((car, i) => `<div class="is-line">${icon(car.archetype, BLUE)}<span>${esc(car.label)}<small>Held in the lot beside the precinct</small></span>
          ${i ? btn('pay', `Release<small>${usd(IMPOUND_FEE)} clean</small>`, { key: car.id }) : `<b>${usd(IMPOUND_FEE)}</b>`}</div>`).join('')
          || '<div class="is-line"><span>No vehicle of yours is held here.</span></div>'}
        <div class="is-stamp">${cars.length ? 'HELD' : 'CLEAR'}</div></div>${mainBtn(v)}${cashChips(s)}`;
  }

  /** The bank's CCTV monitors (#594): a feed per camera, recording until it is looped */
  private cctv(s: SimSnapshot, v: ScreenView): string {
    const bank = s.bankHeist;
    const looped = bank ? !bank.camerasLive : false;
    const feeds = (bank?.cameras ?? []).map((cam) => {
      const name = cam.nodeId.replace('camera_', '').toUpperCase();
      const state = looped ? tag('LOOP', BLUE) : bank?.watching === cam.nodeId ? tag('● YOU', RED) : tag('● REC', RED);
      return `<div class="is-feed${looped ? ' is-looped' : ''}"><small>CAM ${esc(name)}</small>${state}</div>`;
    }).join('');
    return `<div class="is-cctv"><div class="is-marquee">HARBOR CREDIT <b>SECURITY</b></div>
      <div class="is-feeds">${feeds}</div>
      <p class="is-dim">${looped ? 'The tapes play an empty bank on a loop.' : 'Loop the tapes and the cameras show an empty bank.'}</p>${mainBtn(v)}</div>`;
  }

  private loanShark(s: SimSnapshot, v: ScreenView): string {
    const c = s.career, owed = c.loanSharkDebt, have = c.cleanCash + c.bankCash;
    const part = [500, 1000, 5000].map((n) => btn('pay', usd(n), { key: String(n), off: n >= owed || n > have })).join('');
    return `<div class="is-clip"></div><div class="is-paper"><div class="is-head"><b>I.O.U.</b><span>PRIVATE LOANS</span></div>
        <div class="is-owed"><small>You owe</small><strong>${usd(owed)}</strong></div>
        ${owed > 0 ? `<div class="is-line"><span>Grows every day</span><b>${pct(DEBT_DAILY_GROWTH)}%</b></div><div class="is-line"><span>If you wait until tomorrow</span><b>${usd(debtTomorrow(owed))}</b></div>
          <div class="is-part"><span>Pay part</span>${part}</div>` : '<div class="is-line"><span>"We\'re square. Unpaid rent and fines end up on my desk."</span></div><div class="is-stamp">PAID</div>'}</div>
      ${mainBtn(v)}${cashChips(s)}`;
  }

  private keypad(s: SimSnapshot, v: ScreenView): string {
    const l = v.listing;
    if (!l) return '';
    const now = REAL_ESTATE_TIERS[s.career.realEstateTier];
    const compare = (label: string, theirs: number, ours: number, money = false) =>
      row(label, `${money ? usd(theirs) : theirs} <small class="${theirs > ours ? 'is-up' : theirs < ours ? 'is-down' : ''}">you have ${money ? usd(ours) : ours}</small>`);
    return `<div class="is-forsale"><span>FOR SALE</span><b>${esc(l.name)}</b><small>${esc(l.district)} · Tier ${l.tier}</small></div>
      <div class="is-pad"><div class="is-lcd"><div class="is-status">${esc(l.storageLabel.toUpperCase())} <span>${usd(l.costClean)}</span></div>
          <div class="is-content">${compare('Power', l.powerCap, s.career.powerCapacity)}${compare('Hidden slots', l.hiddenSlots, now.hiddenSlots)}
            ${compare('Hidden cash', l.hiddenCash, now.hiddenCash, true)}${compare('Fleet vans', l.maxAiFleet, now.maxAiFleet)}</div></div>
        <div class="is-digits">${'123456789*0#'.split('').map((n) => `<i>${n}</i>`).join('')}</div></div>
      ${mainBtn(v)}<p class="is-dim">It replaces your current hideout. Your things get packed for Moving Day.</p>${cashChips(s)}`;
  }
}
