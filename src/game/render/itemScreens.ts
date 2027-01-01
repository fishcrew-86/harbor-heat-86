import { spokenName } from '../sim/lockedCrates';
import { ESSENTIALS, activeEssential, isEssential } from '../data/essentials';
import { GUNS, gunAmmoText, isGun } from '../data/gunConfig';
import { ITEM_TEMPLATES, PRINTER_CATALOG, UTILITY_TOOL_SHOP, isPrinter } from '../data/itemConfig';
import { RAT_FEEDS, RAT_PEN, RATS, type RatFeed, type RatKind, type RatPenStatus } from '../data/ratPen';
import { townWeek } from '../modes/bench';
import { isPart, PARTS } from '../data/benchParts';
import { isPowerGear } from '../data/powerGear';
import { REAL_ESTATE_TIERS } from '../data/economyConfig';
import type { ItemKind, PrinterStatus, UtilityToolId } from '../data/types';
import { DEBT_DAILY_GROWTH, IMPOUND_FEE, bankFrozen, cleanFunds, debtTomorrow, equippedTools, hiddenCashCap, isIllicit, shortBy } from '../modes/economy';
import { powerLimit } from '../modes/coolerPower';
import { FRONT_DAILY_LAUNDER_CAP, launderTimeLeft } from '../modes/frontSafe';
import type { ScreenView } from '../sim/itemScreens';
import { corkNotes } from '../sim/corkboard';
import { paidAtHideout } from '../sim/lootAdvice';
import { boxedRats } from '../sim/ratRanch';
import { formatTownClock } from '../sim/simClock';
import { HIDDEN_SPACE } from '../sim/hiddenSpace';
import { SCANNER } from '../sim/policeScanner';
import { RAM_BUMPER_COST, type SimSnapshot } from '../sim/simulation';
import { parcelName, parcelStep, type ParcelAt } from '../sim/storeParcel';
import { offers, type Offer } from '../sim/storefront';
import { baitShopScreen } from './baitShopScreen';
import { fuseBoxScreen } from './fuseBoxScreen';
import { BOOK_PAGES, guidebookScreen, turnLeaf } from './guidebookScreen';
import { fitToWindow } from './fitToWindow';
import { currentInterfaceScale } from './interfaceScale';
import { carryPress, keyPressed, menuClosed, menuOpened, pageTurned, purseMoved, refused, type Purse } from './menuFeel';
import { FleetBoard } from './fleetBoard';
import { icon } from './itemScreenIcons';
import { printerEtaText, printerOfferSpecs, ratPenDisplay, ratSellOffers } from './itemScreenDetails';
import { btn, cashChips, esc, mainBtn, usd } from './itemScreenParts';
import './itemScreens.css';
import { facePicture, vehiclePicture } from './portraits';
import './baitShopScreen.css';
import './fleetBoard.css';
import './fuseBoxScreen.css';
import './guidebookScreen.css';

/**
 * The pictures behind [E] (#542, ADR-026). Each usable item's screen is shaped like the item, with the Burner Phone's
 * colours, icons and buttons. The sim owns which screen is open and what its buttons do (sim/itemScreens.ts).
 */
const GOLD = '#ffd164', MINT = '#66efd0', RED = '#ff7989', VIOLET = '#c4a4ff', BLUE = '#6dceff';
/** Under the RAID readout (#517): how far the police have got, and the clock while an officer is at the safe */
function raidLine(r: { stage: string; secLeft: number; working: boolean; emptied: boolean }, inSafe: number): string {
  if (r.emptied || !inSafe) return 'safe emptied · get away';
  if (r.stage === 'at_safe') return r.working ? `officer at the safe · ${launderTimeLeft(r.secLeft)}` : `safe clock stopped · ${launderTimeLeft(r.secLeft)}`;
  return r.stage === 'inside' ? `police coming in · ${usd(inSafe)} inside` : `police on the way · ${usd(inSafe)} inside`;
}
const pct = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100);
const nameOf = (kind: ItemKind) => ITEM_TEMPLATES[kind]?.shortLabel ?? ITEM_TEMPLATES[kind]?.label ?? kind;

type LaptopApp = 'Darkweb' | 'Orders' | 'Fleet' | 'Hideout';
const APPS: Record<LaptopApp, string> = { Darkweb: VIOLET, Orders: GOLD, Fleet: '#9be36b', Hideout: MINT };
type ShopTab = Offer['tab'] | 'Sell';
const TAB_COLOR: Record<ShopTab, string> = { Tools: BLUE, Weapons: RED, Hideout: MINT, Sell: GOLD };
const PRINTER_LIGHT: Record<PrinterStatus, [string, string]> = {
  printing: ['PRINTING', MINT], daily_max: ['DONE FOR TODAY', GOLD], full: ['FULL', GOLD], no_power: ['NO POWER', RED],
};
const PEN_LIGHT: Record<RatPenStatus, [string, string]> = {
  breeding: ['BREEDING', MINT], full: ['FULL', GOLD], no_feed: ['NO FEED', GOLD], no_power: ['NO POWER', RED],
};

const bar = (part: number, color = 'var(--accent)') => `<div class="is-bar"><i style="width:${pct(part)}%;background:${color}"></i></div>`;
const row = (label: string, value: string) => `<div class="is-row"><span>${label}</span><b>${value}</b></div>`;
const tag = (label: string, color: string) => `<em class="is-tag" style="--ink:${color}">${label}</em>`;
const SPLIT_IDS = new Set(['tool_locker', 'hidden_safe', 'fence', 'trunk']);
const SELLABLE = new Set<ItemKind>(['cyber_stash', 'lab_sample']);
const TOOL_ROLE: Record<string, string> = {
  mask: 'Hide ID · draw guns',
  rod: 'Dockside fishing',
  lockpick: 'Cars · shop tills',
  keycard: 'Lab airlock',
  jammer: 'Blocks alarms and calls',
  drill: 'Bank vault · bring a van',
  cutters: 'Disable store alarm',
  crowbar: 'Pry open a shop till',
};

const purseOf = ({ career: c }: SimSnapshot): Purse => ({ clean: c.cleanCash, dirty: c.dirtyCash, bank: c.bankCash });

export class ItemScreenUI {
  private snap?: SimSnapshot;
  private shown = '';
  /** The newest event when it opened: older news doesn't belong on this screen */
  private seenEvent = -1;
  private html = '';
  private app: LaptopApp | null = null;
  private tab: ShopTab = 'Tools';
  /** Where the Guidebook was left open */
  private bookPage = 0;
  private pointerDown = false;
  private purse: Purse = { clean: 0, dirty: 0, bank: 0 };
  private readonly board = new FleetBoard({ van: (r) => vehiclePicture(r.van), driver: (r) => facePicture(r.driver.suitColor, r.driver.tieColor) });

  constructor(private root: HTMLElement, private onAction: (action: string, key: string) => void) {
    root.style.display = 'none';
    root.setAttribute('role', 'dialog');
    // a redraw between press and release would swallow the click
    root.addEventListener('pointerdown', () => { this.pointerDown = true; });
    window.addEventListener('pointerup', () => { setTimeout(() => { this.pointerDown = false; }); });
    window.addEventListener('resize', () => { this.fit(); });
    root.onclick = (e) => {
      const el = (e.target as Element).closest('button');
      const action = el?.dataset.action;
      if (!action) return;
      const key = el.dataset.key ?? '';
      if (action === 'app') return this.openApp((key as LaptopApp) || null);
      else if (action === 'tab') this.tab = key as ShopTab;
      else if (action === 'page') return this.turnTo(Number(key));
      else if (action.startsWith('fleet_') && !this.board.press(action, key)) {
        this.pointerDown = false;
        return this.draw(false);
      }
      else return this.onAction(action, key);
      this.pointerDown = false;
      this.draw(true);
    };
  }

  public get isOpen(): boolean {
    return this.shown !== '';
  }

  /** Again after the window or the interface size changes */
  public fit(): void {
    if (this.isOpen) fitToWindow(this.root, currentInterfaceScale());
  }

  private openApp(app: LaptopApp | null): void {
    this.app = app;
    this.pointerDown = false;
    this.draw(true);
    pageTurned(this.root.querySelector('.is-content'), !!app);
  }

  public update(snap: SimSnapshot): void {
    this.snap = snap;
    const id = snap.screen ? `${snap.screen.id}|${snap.screen.ref}` : '';
    if (id !== this.shown) {
      this.shown = id;
      this.purse = purseOf(snap);
      if (id) menuOpened();
      else menuClosed();
      this.seenEvent = snap.hud.eventLog[0]?.id ?? -1;
      this.app = null;
      this.board.reset();
      this.html = '';
      this.pointerDown = false;
      this.root.style.display = id ? 'block' : 'none';
      if (id) this.draw(true);
      else this.root.innerHTML = '';
    } else if (id && !this.pointerDown) this.draw(false);
    if (!id) return;
    this.tickClock();
    const purse = purseOf(snap);
    if (!this.pointerDown) {
      purseMoved(this.root, this.purse, purse);
      this.purse = purse;
    }
    this.board.tick(this.root, snap);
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
      if (this.app) this.openApp(null);
      else this.onAction('close', '');
    } else if (code === 'KeyE') {
      if (repeat) return true;
      if (view.main) {
        const main = this.root.querySelector<HTMLElement>('.is-main');
        if (view.main.blocked) refused(main);
        else keyPressed(main);
        this.onAction('main', '');
      }
      // only the laptop is all buttons; elsewhere no main action means [E] has nothing left to do
      else if (view.id === 'laptop') this.press(buttons[at]);
    } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      if (!repeat) this.press(buttons[at]);
    } else if (view.id === 'security_manual' && (code === 'ArrowLeft' || code === 'ArrowRight')) {
      if (!repeat) this.turnTo(this.bookPage + (code === 'ArrowLeft' ? -1 : 1));
    } else if (code.startsWith('Arrow')) {
      const step = code === 'ArrowUp' || code === 'ArrowLeft' ? -1 : 1;
      buttons[Math.max(0, Math.min(at + step, buttons.length - 1))]?.focus();
    } else return false;
    return true;
  }

  private press(button?: HTMLButtonElement): void {
    keyPressed(button);
    button?.click();
  }

  private turnTo(page: number): void {
    const from = this.bookPage;
    this.pointerDown = false;
    if (page < 0 || page >= BOOK_PAGES || page === from) return;
    this.bookPage = page;
    this.draw(false);
    turnLeaf(this.root, from, page);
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
    this.root.className = `sr-modal is-screen is-${view.id}${SPLIT_IDS.has(view.id) ? ' is-split-modal' : ''}`;
    this.root.setAttribute('aria-label', view.name);
    this.root.innerHTML = html;
    this.fit();
    this.tickClock();
    const buttons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('button[data-action]:not(:disabled)'));
    const same = buttons.find((b) => b.dataset.action === action && b.dataset.key === key);
    const activeTab = reset && action === 'tab' ? this.root.querySelector<HTMLButtonElement>('.is-tabs button.is-on') : null;
    // the thing you just sold or took is gone: the next one like it is under your thumb
    const next = same ?? (reset ? undefined : buttons.find((b) => b.dataset.action === action));
    (activeTab || ((!reset || action === 'tab') && next) || (reset && buttons.find((b) => b.classList.contains('is-main'))) || buttons.find((b) => b.dataset.action !== 'fleet_hire'))?.focus({ preventScroll: true });
    const list = this.root.querySelector('.is-scroll');
    if (!reset && list) list.scrollTop = scroll;
    carryPress(this.root);
  }

  private body(s: SimSnapshot, v: ScreenView): string {
    switch (v.id) {
      case 'laptop': return this.laptop(s);
      case 'tool_locker': return this.locker(s, v);
      case 'key_rack': return this.keyRack(s, v);
      case 'corkboard': return this.corkboard(s, v);
      case 'cash_stash': return this.cashStash(s, v);
      case 'hidden_safe': return this.hiddenSafe(s, v);
      case 'bed': return this.bed(s, v);
      case 'fleet_screen': return this.fleet(s, v);
      case 'printer': return this.printer(v);
      case 'rat_pen': return this.ratPen(v);
      case 'fuse_box': return fuseBoxScreen(s.career, v);
      case 'security_manual': return guidebookScreen(v, this.bookPage);
      case 'front': return this.register(s, v);
      case 'auto_bay': return this.workOrder(s, v);
      case 'bank': return this.teller(s, v);
      case 'fence': return this.fence(s, v);
      case 'cracker': return ''; // his reel floats in the world (crackerBoard.ts)
      case 'cyber_bench': return ''; // worked on up close (cyberBenchRig.ts)
      case 'bait_shop': return baitShopScreen(s, v);
      case 'precinct': return this.impound(s, v);
      case 'loan_shark': return this.loanShark(s, v);
      case 'keypad': return this.keypad(s, v);
      case 'trunk': return this.trunk(s, v);
    }
  }

  // --- the laptop -------------------------------------------------------------------------------------------------

  private laptop(s: SimSnapshot): string {
    const c = s.career, app = this.app;
    let body: string;
    if (!app) {
      const badges: Record<LaptopApp, number> = { Darkweb: 0, Orders: c.order ? 1 : 0, Fleet: 0, Hideout: c.placeableInventory.length };
      body = `<div class="is-desktop">${(Object.keys(APPS) as LaptopApp[]).map((name) =>
        btn('app', `${icon(name, APPS[name])}${badges[name] ? `<b class="is-badge">${badges[name]}</b>` : ''}<span>${name}</span>`, { key: name })).join('')}</div>`;
    } else if (app === 'Darkweb') body = this.shop(s);
    else if (app === 'Orders') body = this.orders(s);
    else if (app === 'Fleet') body = this.board.view(s, true);
    else body = this.home(s);
    return `<div class="is-lid" style="--accent:${app ? APPS[app] : MINT}">
        <div class="is-lcd">
          <div class="is-status">HARBOR-OS <span data-clock></span> DAY ${c.day}</div>
          <div class="is-title">${app ?? 'Desktop'}<span>${app === 'Darkweb' ? '/ HAND OR VAN DELIVERY' : ''}</span></div>
          <div class="is-content is-scroll">${body}</div>
          ${cashChips(s)}
        </div>
        <div class="is-brand">HARBOR <b>86</b> PORTABLE</div>
      </div>
      <div class="is-base"></div>`;
  }

  private shop(s: SimSnapshot): string {
    const { career: c, localAgent: me } = s;
    const held = s.items.filter((i) => !i.consumed && me.slots.includes(i.id));
    const tabs = (Object.keys(TAB_COLOR) as ShopTab[]).map((t) =>
      btn('tab', t, { key: t, cls: t === this.tab ? 'is-on' : '' })).join('');
    if (this.tab === 'Sell') return `<div class="is-tabs">${tabs}</div>${this.sell(s)}`;
    const cards = offers(c, held, !!s.locker.placed, townWeek(s.townClock.day)).filter((o) => o.tab === this.tab).map((o) => {
      const picture = o.product.startsWith('suppressor:') ? 'suppressor' : isPart(o.product) ? PARTS[o.product].tool : o.product;
      const short = !o.blocked && shortBy(o.dirty ? c.dirtyCash : cleanFunds(c), o.price, '');
      let label = o.label;
      let specLine = '';
      let extraTags = '';
      if (isPrinter(o.product as ItemKind)) {
        const specs = printerOfferSpecs(o.product as 'printer_small');
        specLine = `<small class="is-spec">${esc(specs.rateText)}</small>`;
        extraTags = `${tag(specs.powerTag, GOLD)}${tag(specs.placementTag, '#a9b7c9')}`;
      } else if (o.product === 'power_cooler') {
        label = 'Power Cooler';
        specLine = '<small class="is-spec">+25% speed within 3m</small>';
        extraTags = tag('1 PWR', BLUE);
      } else if (o.tab === 'Tools' && o.product in TOOL_ROLE) {
        specLine = `<small class="is-spec">${esc(TOOL_ROLE[o.product])}</small>`;
      } else if (o.about) {
        specLine = `<small class="is-spec">${esc(o.about)}</small>`;
      }
      return btn('order', `${icon(picture, TAB_COLOR[o.tab])}<span class="is-name">${esc(label)}</span>${specLine}
        <span class="is-tags">${o.illicit ? tag('ILLICIT', RED) : tag('LEGAL', MINT)}${tag(o.bulky ? 'VAN' : 'HAND', '#a9b7c9')}${extraTags}</span>
        <strong class="${o.dirty ? 'is-dirty' : 'is-clean'}">${o.blocked ? esc(o.blocked) : `${usd(o.price)} ${o.dirty ? 'dirty' : 'clean'}`}</strong>${short ? `<small class="is-short-by">${short}</small>` : ''}`,
        { key: o.product, cls: `is-card ${short ? 'is-short' : ''}`, off: !!c.order || !!o.blocked });
    }).join('');
    return `<div class="is-tabs">${tabs}</div>
      <p class="is-legend"><b>HAND</b> carry home · <b>VAN</b> load into van or truck trunk</p>
      ${c.order ? `<p class="is-warn">One order at a time. ${c.order.carrier ? 'Bring home' : 'Collect'} the ${esc(parcelName(c.order))} first.</p>` : ''}
      <div class="is-shelf">${cards}</div>`;
  }

  /** What buyers will take off you (#395) */
  private sell({ career: c }: SimSnapshot): string {
    const cards = ratSellOffers(boxedRats(c)).map((o) =>
      btn('sell_rats', `${icon('rat_pen', GOLD)}<span class="is-name">${o.title}<small>${o.rateText}</small></span>
        <strong class="is-clean">Sell for ${usd(o.payout)} clean</strong>`, { key: o.kind, cls: 'is-card' })).join('');
    return cards ? `<div class="is-shelf">${cards}</div><p class="is-dim">Buyers pay straight into your Bank.</p>`
      : '<div class="is-empty">Nothing to sell yet<small>Raise rats in a Rat Pen and box them up. They sell here.</small></div>';
  }

  private orders(snap: SimSnapshot): string {
    const o = snap.career.order;
    const now = parcelStep(snap);
    if (!o || !now) return '<div class="is-empty">No order on the way<small>Pick something in Darkweb. Parcels reach Chrome Alley in 15 seconds.</small></div>';
    // a small one can go home in your hands, so its trunk step only shows while it is in one
    const steps: [ParcelAt[], string][] = [[['coming'], 'On its way'], [['drop'], 'At the Dead-Drop']];
    if (now.at === 'ground') steps.push([['ground'], 'On the ground']);
    else if (o.bulky || now.at === 'hands' || !o.carrier) steps.push([['hands'], 'In your hands']);
    if (o.bulky || now.at === 'trunk' || now.at === 'rack') steps.push([['trunk', 'rack'], 'In your vehicle']);
    steps.push([[], 'Home']);
    const stage = steps.findIndex(([at]) => at.includes(now.at));
    return `<div class="is-parcel">${icon('Orders', GOLD)}<div><h2>${esc(o.label)}</h2>
        ${o.illicit ? tag('ILLICIT · police can seize it', RED) : tag('LEGAL', MINT)}</div></div>
      <ol class="is-steps">${steps.map(([, t], i) => `<li class="${i < stage ? 'is-done' : i === stage ? 'is-now' : ''}">${t}</li>`).join('')}</ol>
      <p class="is-big">${esc(`${now.text} ${now.spot}${now.car && !now.spot.includes(now.car) ? ` · it is in your ${now.car}` : ''}`)}</p>${btn('route', 'Pin it on the GPS', { cls: 'is-wide' })}`;
  }

  private home(s: SimSnapshot): string {
    const c = s.career;
    const held = s.items.find((i) => i.id === s.localAgent.slots[s.localAgent.activeSlot]);
    const spare = c.placeableInventory.map((it) => `<div class="is-spare">${icon(it.kind, MINT)}<b>${esc(nameOf(it.kind))}</b>
      ${btn('place', 'Place', { key: it.id })}
      ${isEssential(it.kind) && it.value ? btn('sell', `Sell ${usd(it.value / 2)}`, { key: it.id, cls: 'is-quiet' }) : ''}</div>`).join('');
    const freeRack = !s.keyRack.placed && !c.placeableInventory.some((i) => i.kind === 'key_rack')
      ? `<div class="is-spare">${icon('key_rack', MINT)}<b>Key Rack</b>${btn('place', 'Place · free', { key: 'keys' })}</div>` : '';
    const stow = held && (isPowerGear(held.kind) || isPrinter(held.kind))
      ? btn('stow', `Put the ${esc(nameOf(held.kind))} you hold in storage`, { cls: 'is-wide' }) : '';
    const safeSlots = c.hiddenItems.length + c.storedGear.filter((g) => g.hidden).length;
    return `<h2>${esc(REAL_ESTATE_TIERS[c.realEstateTier].name)}</h2>
      <div class="is-meter"><span>POWER <b>${c.powerUsed} / ${powerLimit(c)}</b></span>${bar(c.powerUsed / powerLimit(c), c.powerUsed >= powerLimit(c) ? GOLD : MINT)}</div>
      <div class="is-safe-summary"><span>HIDDEN SAFE</span><b>${usd(c.safeDirtyCash)} / ${usd(hiddenCashCap(c))} Dirty · ${safeSlots} / ${s.locker.capacity} raid-proof slots</b></div>
      <h3>Not placed yet</h3>
      ${spare + freeRack || '<p class="is-dim">Everything you own is placed. Buy more in Darkweb.</p>'}${stow}
      ${btn('pack', 'Pack up this laptop', { cls: 'is-quiet is-wide' })}`;
  }

  // --- hideout furniture ------------------------------------------------------------------------------------------

  private playerTray(s: SimSnapshot, v: ScreenView): string {
    const { career: c, localAgent: me } = s;
    const itemMap = new Map(s.items.filter((i) => !i.consumed).map((i) => [i.id, i]));
    const safeFull = c.hiddenItems.length + c.storedGear.filter((g) => g.hidden).length >= s.locker.capacity;
    const safeCashRoom = Math.max(0, hiddenCashCap(c) - c.safeDirtyCash - (c.moving ?? []).reduce((n, p) => n + p.cash, 0));

    const handRows = me.slots.map((id, idx) => {
      const it = id ? itemMap.get(id) : undefined;
      const isAct = idx === me.activeSlot;
      if (!it) {
        return `<div class="is-tr-slot is-tr-empty ${isAct ? 'is-tr-active' : ''}"><span class="is-tr-num">${idx + 1}</span><span>Empty</span></div>`;
      }
      const label = nameOf(it.kind);
      if (v.id === 'tool_locker') {
        if (isGun(it.kind)) {
          return btn('store', `<span class="is-tr-num">${idx + 1}</span>${icon(it.kind, RED)}<div class="is-tr-meta"><b>${esc(label)}</b><small>${gunAmmoText(it)}</small></div><em class="is-tr-act">Store</em>`,
            { key: it.id, cls: `is-tr-slot ${isAct ? 'is-tr-active' : ''}` });
        }
        return `<div class="is-tr-slot is-tr-muted"><span class="is-tr-num">${idx + 1}</span>${icon(it.kind, '#8c8a9e')}<div class="is-tr-meta"><b>${esc(label)}</b><small>Not locker gear</small></div></div>`;
      }
      if (v.id === 'hidden_safe') {
        const hideable = isIllicit(it.kind) && it.kind !== 'cash_dirty' && !isGun(it.kind) && !it.freightJobId;
        if (hideable) {
          return btn('hide_item', `<span class="is-tr-num">${idx + 1}</span>${icon(it.kind, VIOLET)}<div class="is-tr-meta"><b>${esc(label)}</b><small>${safeFull ? 'Safe full' : 'Illicit'}</small></div><em class="is-tr-act">Hide</em>`,
            { key: it.id, cls: `is-tr-slot ${isAct ? 'is-tr-active' : ''}`, off: safeFull });
        }
        const reason = isGun(it.kind) ? 'Tool Locker only' : it.kind === 'cash_dirty' ? 'Use button below' : it.freightJobId ? 'Job cargo' : 'Legal';
        return `<div class="is-tr-slot is-tr-muted"><span class="is-tr-num">${idx + 1}</span>${icon(it.kind, '#8c8a9e')}<div class="is-tr-meta"><b>${esc(label)}</b><small>${reason}</small></div></div>`;
      }
      if (v.id === 'fence') {
        if (SELLABLE.has(it.kind)) {
          return btn('sell', `<span class="is-tr-num">${idx + 1}</span>${icon('crate', GOLD)}<div class="is-tr-meta"><b>${esc(label)}</b><small class="is-clean">+${usd(it.value)}</small></div><em class="is-tr-act is-tr-gold">Sell</em>`,
            { key: it.id, cls: `is-tr-slot is-tr-sell ${isAct ? 'is-tr-active' : ''}` });
        }
        return `<div class="is-tr-slot is-tr-muted"><span class="is-tr-num">${idx + 1}</span>${icon(it.kind, '#8c8fa3')}<div class="is-tr-meta"><b>${esc(label)}</b><small>${paidAtHideout(it.kind) ? 'Paid at your Hideout' : "We don't buy this"}</small></div></div>`;
      }
      // trunk
      const t = v.trunk!;
      const full = t.items.length >= t.capacity;
      const blocked = full ? 'Full'
        : it.needsTruck && t.archetype !== 'truck' ? 'Needs box truck'
        : it.category === 'bulk' && !t.canHoldBulk ? 'Needs van/truck'
        : '';
      return btn('load', `<span class="is-tr-num">${idx + 1}</span>${icon(it.kind, it.category === 'bulk' ? GOLD : BLUE)}<div class="is-tr-meta"><b>${esc(label)}</b><small>${blocked || (it.category === 'bulk' ? 'Heavy Bulk' : 'Compact')}</small></div>${blocked ? '' : '<em class="is-tr-act">Load</em>'}`,
        { key: it.id, cls: `is-tr-slot ${isAct ? 'is-tr-active' : ''}`, off: !!blocked });
    }).join('');

    let extra = '';
    if (v.id === 'tool_locker') {
      const tools = equippedTools(me.utilityBelt);
      const beltButtons = tools.map((t: UtilityToolId) => {
        const worn = t === 'mask' && me.masked;
        return btn('store', `${icon(t, GOLD)}<div class="is-tr-meta"><b>${esc(UTILITY_TOOL_SHOP[t].label)}</b><small>${worn ? 'Remove mask first' : 'Belt tool'}</small></div>${worn ? '' : '<em class="is-tr-act">Store</em>'}`,
          { key: t, cls: 'is-tr-slot', off: worn });
      });
      while (beltButtons.length < 3) beltButtons.push('<div class="is-tr-slot is-tr-empty"><span>Empty belt loop</span></div>');
      extra = `<div class="is-tr-sub"><b>UTILITY BELT</b><div class="is-tr-list">${beltButtons.join('')}</div></div>`;
    } else if (v.id === 'hidden_safe') {
      const canHideCash = c.dirtyCash > 0 && safeCashRoom > 0;
      extra = `<div class="is-tr-sub"><b>DIRTY CASH ON YOU</b><div class="is-tr-cash"><strong>${usd(c.dirtyCash)}</strong>${btn('hide_cash', safeCashRoom <= 0 ? 'Safe full' : 'Hide Dirty Cash', { off: !canHideCash })}</div></div>`;
    } else if (v.id === 'fence') {
      extra = `<div class="is-tr-sub"><b>DIRTY CASH</b><div class="is-tr-cash"><span>On you</span><strong class="is-dirty">${usd(c.dirtyCash)}</strong></div></div>`;
    } else if (v.id === 'trunk') {
      const t = v.trunk!;
      extra = `<div class="is-tr-sub"><b>${t.isCargoHold ? 'CARGO RULES' : 'TRUNK RULES'}</b><p class="is-tr-note">${t.canHoldBulk ? 'Accepts Compact and Heavy Bulk loads.' : 'Compact items only. Heavy Bulk needs a pickup, van or truck.'}</p></div>`;
    }

    return `<aside class="is-inv-pane">
      <div class="is-inv-head"><span>ON YOU</span><small>${me.slots.filter(Boolean).length}/3 HANDS</small></div>
      <div class="is-tr-list">${handRows}</div>
      ${extra}
      <div class="is-inv-hint"><kbd>LMB</kbd> ${v.id === 'fence' ? 'Quick Sell' : 'Quick Transfer'}</div>
    </aside>`;
  }

  private locker(s: SimSnapshot, v: ScreenView): string {
    const c = s.career;
    const gear = c.storedGear.map((g, i) => {
      const [kind, label] = 'tool' in g ? [g.tool, UTILITY_TOOL_SHOP[g.tool].label] : [g.gun.kind, GUNS[g.gun.kind].shortLabel];
      return `<div class="is-slot ${g.hidden ? 'is-hid' : ''}">${btn('take', `${icon(kind, g.hidden ? VIOLET : BLUE)}<span>${esc(label)}</span>`, { key: String(i) })}
        ${btn('protect', g.hidden ? 'In safe · return' : 'Hide in safe', { key: String(i), cls: 'is-quiet' })}</div>`;
    });
    while (gear.length < 6) gear.push('<div class="is-slot is-none"></div>');
    const left = `<div class="is-doors"><div class="is-door is-left"><i></i></div>
      <div class="is-cabinet"><div class="is-plate">TOOL LOCKER</div>
        <div class="is-shelves is-scroll">${gear.join('')}</div>
        <p class="is-dim">Click a shelf item to take it, or click an item on the right to store it. Raids search shelves, not the safe.</p>
        ${btn('bat', 'Take spare Baseball Bat (free)', { cls: 'is-wide' })}
        ${btn('pack', 'Pack up the empty locker', { cls: 'is-quiet is-wide', off: c.storedGear.some((g) => !g.hidden) })}
      </div>
      <div class="is-door is-right"><i></i></div></div>`;
    return `<div class="is-split">${left}${this.playerTray(s, v)}</div>`;
  }

  private keyRack({ keyRack, career }: SimSnapshot, v: ScreenView): string {
    const keys = keyRack.cars.map((car) => {
      const kind = car.id.includes('truck') ? 'truck' : 'sedan';
      const inHand = car.id === career.roadKey;
      const [state, color] = car.impounded ? ['IMPOUNDED', RED] : car.stored ? ['PARKED AWAY', MINT] : inHand ? ['KEY IN HAND', GOLD] : ['OUT IN TOWN', BLUE];
      const action = car.impounded ? 'Pay at the precinct' : car.stored ? 'Take the key' : car.tow ? 'Tow it home' : 'Hang the key';
      const notes = car.impounded ? [] : car.illicit ? ['unload illicit goods first'] : [
        ...(car.repair ? ['repair included'] : []), ...(car.fee ? [`${usd(car.fee)} clean`] : []), ...(car.tow && car.cargo ? ['cargo stays there'] : [])];
      return `<div class="is-hook ${car.stored ? '' : 'is-gone'}"><i class="is-peg"></i>
        <svg class="is-key" viewBox="0 0 40 74" aria-hidden="true"><circle cx="20" cy="17" r="13"/><circle cx="20" cy="11" r="4"/><path d="M17 29h6v38l-3 4-3-4zM23 50h6v5h-6zM23 59h5v4h-5z"/></svg>
        <div class="is-keytag">${icon(kind, color)}<b>${esc(car.label)}</b>${tag(state, color)}</div>
        ${v.main?.key === car.id ? mainBtn(v) : btn('key', `${action}${notes.length ? `<small>${notes.join(' · ')}</small>` : ''}`, { key: car.id, off: car.impounded })}</div>`;
    }).join('');
    return `<div class="is-board"><div class="is-plate">KEYS</div><div class="is-hooks">${keys || '<p>No vehicles of yours to hang up.</p>'}</div>
      ${btn('pack', 'Take the rack down', { cls: 'is-quiet' })}</div>`;
  }

  /** Your own records, each on its own pinned polaroid (#793) */
  private corkboard({ career }: SimSnapshot, v: ScreenView): string {
    const notes = corkNotes(career).map((n) => `<div class="ck-pola ck-of-${n.id}${n.lines.length ? '' : ' ck-blank'}"><i class="ck-pin"></i>
        <div class="ck-photo">${icon(`record_${n.id}`)}</div><h3>${esc(n.title)}</h3>
        ${n.lines.length ? n.lines.map((l) => `<p class="ck-record${n.lines.length > 1 ? ' ck-row' : ''}"><span>${esc(l.label)}</span><strong>${esc(l.value)}</strong></p>`).join('') : `<p class="ck-none">${esc(n.empty)}</p>`}</div>`).join('');
    return `<div class="is-cork"><div class="is-plate">PERSONAL RECORDS</div><div class="ck-notes is-scroll">${notes}</div></div>
      <div class="ck-foot">${mainBtn(v)}${btn('pack', 'Take the board down', { cls: 'is-quiet' })}</div>`;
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
    const usedSlots = c.hiddenItems.length + c.storedGear.filter((g) => g.hidden).length;
    const cells = c.hiddenItems.map((h, i) => btn('take_item', `${icon(h.kind, VIOLET)}<span>${esc(spokenName(h))}</span><small>Take out</small>`, { key: String(i), cls: 'is-cell' }));
    for (const g of c.storedGear) if (g.hidden) cells.push(`<div class="is-cell">${icon('tool' in g ? g.tool : g.gun.kind, BLUE)}<span>${esc('tool' in g ? UTILITY_TOOL_SHOP[g.tool].label : GUNS[g.gun.kind].shortLabel)}</span><small>From the locker</small></div>`);
    while (cells.length < s.locker.capacity) cells.push('<div class="is-cell is-none">Empty</div>');
    const left = `<div class="is-split-left"><div class="is-vault"><div class="is-vaultdoor"><div class="is-dial"><i></i></div><div class="is-lever"></div></div>
      <div class="is-vaultbox"><div class="is-safe-head"><div class="is-plate">${esc(v.storageLabel ?? 'Hidden Safe')}</div><span class="is-safe-meta">${usedSlots}/${s.locker.capacity} raid-proof slots</span></div>
        <div class="is-cells is-scroll">${cells.join('')}</div>
        <div class="is-drawer">${icon('cash', GOLD)}<div><strong>${usd(c.safeDirtyCash)}</strong><span> of ${usd(cap)} Dirty Cash</span>${bar(c.safeDirtyCash / cap, GOLD)}</div>
          ${btn('take_cash', 'Take cash', { off: !c.safeDirtyCash })}</div>
      </div></div>${mainBtn(v) || '<p class="is-dim">Bring Dirty Cash or illicit goods to hide them here.</p>'}
      <p class="is-dim">A police raid never finds what's in here.</p></div>`;
    return `<div class="is-split">${left}${this.playerTray(s, v)}</div>`;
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
    return `<div class="is-crt"><div class="is-lcd"><div class="is-status">FREIGHT DISPATCH <span>${s.career.clockPausedInOutskirts ? '' : 'LIVE'}</span></div>
        <div class="is-content is-scroll">${this.board.view(s, false)}</div></div></div>
      <div class="is-panel"><p class="is-note"><b>Hire and route vans</b>Fleet app, on laptop or phone</p>
        ${btn('job', `<kbd>E</kbd><span>${esc(v.main?.label ?? '')}<small>${esc(s.nextContract.title.replace('->', '→'))} · ${usd(s.nextContractPay)}</small></span>`, { cls: 'is-main' })}
        ${btn('pack', 'Take it down', { cls: 'is-quiet' })}</div>`;
  }

  private printer(v: ScreenView): string {
    const p = v.printer;
    if (!p) return '';
    const [state, color] = PRINTER_LIGHT[p.status];
    const notes = Math.min(6, Math.ceil((p.stored / p.dailyMax) * 6));
    return `<div class="is-machine is-${p.kind}"><div class="is-hood"><b>${esc(p.name)}</b><i class="is-led" style="--ink:${color}"></i></div>
        <div class="is-face"><div class="is-lcd"><div class="is-status">STATUS <span>${state}</span></div>
          <div class="is-content">${row('Printed today', `${usd(p.printedToday)} / ${usd(p.dailyMax)}`)}${bar(p.printedToday / p.dailyMax, color)}
            ${row('Power & output', `${PRINTER_CATALOG[p.kind].power} PWR · Dirty Cash${p.name.includes('+25%') ? ' (+25%)' : ''}`)}
            ${row('ETA', esc(printerEtaText(p.printedToday, p.stored, p.dailyMax, p.status)))}</div></div>
          <div class="is-knobs"><i></i><i></i><i></i></div></div>
        <div class="is-tray"><div class="is-notes">${'<i></i>'.repeat(notes)}</div><strong>${usd(p.stored)}</strong><span>Dirty Cash in the tray</span></div></div>
      <div class="is-pair">${mainBtn(v)}${btn('pick_up', 'Pick it up')}</div>`;
  }

  private ratPen(v: ScreenView): string {
    const p = v.ratPen;
    if (!p) return '';
    const [state, color] = PEN_LIGHT[p.status];
    const rat = (kind: string) => `<i class="is-rat is-${kind}">${icon('rat_pen')}</i>`;
    const { grownCount, grownText, boxedText } = ratPenDisplay(p);
    const next = { breeding: `${RAT_PEN.litter} ${RATS[p.raising].plural} in ${launderTimeLeft(p.litterSec)}`, full: 'Box them up to make room', no_feed: 'Fill the hopper to start', no_power: 'Check your fuse box' }[p.status];
    const feeds = (Object.keys(RAT_FEEDS) as RatFeed[]).map((k) => {
      const { label, raises } = RAT_FEEDS[k], cost = p.fills[k], swap = p.feed !== k && p.feedLeft > 0;
      return btn('feed', `${label} · ${cost ? usd(cost) : 'full'}<small>Raises ${RATS[raises].plural}, ${usd(RATS[raises].price)} each${swap ? '. Replaces what’s in there' : ''}</small>`, { key: k, off: !cost, cls: p.feed === k && p.feedLeft > 0 ? 'is-on' : '' });
    }).join('');
    return `<div class="is-rack"><div class="is-board7"><b>RATS</b><i class="is-led" style="--ink:${color}"></i></div>
        <div class="is-cage">${rat('feeder').repeat(p.grown.feeder)}${rat('fancy').repeat(p.grown.fancy)}${rat('show').repeat(p.grownShow)}${'<i class="is-rat is-none"></i>'.repeat(Math.max(0, RAT_PEN.room - grownCount))}</div>
        <div class="is-lcd"><div class="is-status">${state}<span>${next}</span></div>
          <div class="is-content">${row('Grown', grownText)}${row('Feed and water', `${pct(p.feedLeft)}%`)}${bar(p.feedLeft, p.feedLeft > 0.2 ? MINT : GOLD)}${row('Boxed to sell', boxedText)}</div></div></div>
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
    const display = !f.owned ? 'FOR SALE' : f.raided ? 'RAID' : f.inSafe > 0 ? usd(f.inSafe) : f.seized ? 'SEIZED' : 'OPEN';
    const under = !f.owned ? `${usd(def.costClean)} clean` : f.raid ? raidLine(f.raid, f.inSafe) : f.inSafe > 0 ? `being laundered · ${launderTimeLeft(f.secLeft)} left`
      : f.seized ? `police took ${usd(f.seized)}` : 'safe is empty';
    const alarm = f.raided || (!f.inSafe && f.seized);
    const regKeys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', 'CLR', '0', 'TAX'].map((k) => `<i>${k}</i>`).join('');
    const dirtyBuyBtn = !f.owned && f.dirtyPrice !== null && v.main?.key !== 'dirty'
      ? btn('buy', `Or buy with Dirty Cash · ${usd(f.dirtyPrice)}`, { key: 'dirty', cls: 'is-quiet is-wide is-dirty-opt', off: s.career.dirtyCash < f.dirtyPrice })
      : '';
    return `<div class="is-sign" style="--ink:${color}">${icon(def.kind, color)}<b>${esc(def.name)}</b></div>
      <div class="is-pole"></div>
      <div class="is-register"><div class="is-readout ${alarm ? 'is-alarm' : ''}"><strong>${display}</strong><span>${under}</span></div>
        <div class="is-regbody"><div class="is-regkeys">${regKeys}</div><div class="is-tape">
          ${row('You get back', f.owned && washing ? `${rate}% · ${usd(Math.round(washing * def.launderRate))}` : `${rate}%`)}${row('Raid risk', `${pct(def.raidRiskPerDrop)}% per heat`)}
          ${f.owned ? row('Room today', `${usd(f.left)} / ${usd(FRONT_DAILY_LAUNDER_CAP)}`) : row('Daily limit', usd(FRONT_DAILY_LAUNDER_CAP))}
          ${!f.owned && f.dirtyPrice ? row('First Front', `or ${usd(f.dirtyPrice)} dirty`) : ''}</div></div>
        <div class="is-till">${mainBtn(v)}${dirtyBuyBtn}</div></div>
      ${def.kind === 'auto_respray' ? this.bayLines(v) : ''}${cashChips(s)}`;
  }

  /** Repairs and the ram bumper for the car you brought */
  private bayLines(v: ScreenView): string {
    const car = v.vehicle;
    if (!car) return '<div class="is-bay"><p class="is-dim">Park your own car outside for repairs.</p></div>';
    const fine = car.health >= 1 && !car.disabled && !car.flats;
    const kit = (action: string, fitted: boolean, cost: number) => (fitted ? '<b>Fitted</b>' : btn(action, `Fit it<small>${usd(cost)} clean</small>`));
    const bumper = car.bumper === 'fits' ? btn('bumper', `Fit it<small>${usd(RAM_BUMPER_COST)} clean</small>`) : `<b>${car.bumper === 'fitted' ? 'Fitted' : 'Pickups, 4x4s, vans and trucks only'}</b>`;
    return `<div class="is-bay"><div class="is-car">${icon(car.archetype, car.disabled ? RED : MINT)}<div><b>${esc(car.label)}</b><small>${car.disabled ? 'WRECKED' : `${pct(car.health)}% condition${car.flats ? ` · ${car.flats} flat tyre${car.flats > 1 ? 's' : ''}` : ''}`}</small>${bar(car.health, car.health > 0.5 ? MINT : RED)}</div></div>
      <div class="is-line"><span>Repair and respray</span>${fine ? '<b>Perfect shape</b>' : v.main?.action === 'repair' ? `<b>${usd(car.cost)}</b>` : btn('repair', `Repair<small>${usd(car.cost)} clean</small>`)}</div>
      <div class="is-line"><span>Armored ram bumper<small>Smashes one bridge roadblock</small></span>${bumper}</div>
      ${car.kit ? `<div class="is-line"><span>Police scanner<small>Nearby patrols on the map, and dispatch calls</small></span>${kit('scanner', car.kit.scanner, SCANNER.cost)}</div>
      <div class="is-line"><span>Hidden trunk space<small>Hides ${HIDDEN_SPACE.slots} small items from most Police Stops</small></span>${kit('hidden', car.kit.hiddenSpace, HIDDEN_SPACE.cost)}</div>` : ''}</div>`;
  }

  private workOrder(s: SimSnapshot, v: ScreenView): string {
    return `<div class="is-clip"></div><div class="is-paper"><div class="is-head">${icon('auto_respray', RED)}<b>${esc(v.name)}</b><span>WORK ORDER</span></div>
      ${this.bayLines(v)}</div><div class="is-pair">${mainBtn(v)}${v.main?.action === 'exit' ? '' : btn('exit', 'Get out')}</div>${cashChips(s)}`;
  }

  private teller(s: SimSnapshot, v: ScreenView): string {
    const c = s.career;
    const frozen = bankFrozen(c);
    const putAmounts = [500, 1000, 5000];
    const takeAmounts = [1000, 5000, 20000];
    return `<div class="is-atm"><div class="is-marquee">HARBOR CREDIT <b>BANK</b></div>
      <div class="is-atmrow">
        <div class="is-side"><small>PUT IN</small>${putAmounts.map((n) => btn('deposit', usd(n), { key: String(n), off: frozen || c.cleanCash < n })).join('')}
          ${btn('deposit', 'All', { key: '', off: frozen || !c.cleanCash })}</div>
        <div class="is-lcd"><div class="is-status">WELCOME <span data-clock></span></div>
          <div class="is-content"><small>IN THE BANK</small><h2 data-cash="bank">${usd(c.bankCash)}</h2>${row('Clean Cash on you', usd(c.cleanCash))}<p class="is-dim">${frozen ? 'FROZEN by the police until your community service is done.' : 'Bank money is safe from robbers and busts.'}</p></div></div>
        <div class="is-side"><small>TAKE OUT</small>${takeAmounts.map((n) => btn('withdraw', usd(n), { key: String(n), off: frozen || c.bankCash < n })).join('')}
          ${btn('withdraw', 'All', { key: String(c.bankCash), off: frozen || !c.bankCash })}</div></div>
      <div class="is-cashslot"><i></i></div>${mainBtn(v)}</div>`;
  }

  private fence(s: SimSnapshot, v: ScreenView): string {
    const goods = v.goods ?? [];
    const total = goods.reduce((n, g) => n + g.value, 0);
    const left = `<div class="is-split-left"><div class="is-lamp"></div><div class="is-mat"><div class="is-plate">THE FENCE</div>
        ${goods.map((g) => `<div class="is-good">${icon('crate', VIOLET)}<b>${esc(g.label)}</b><strong class="is-clean">${usd(g.value)}</strong></div>`).join('')
          || '<div class="is-empty">"Got something for me?"<small>The Fence buys Tech Crates and Sample Cases. Click items on the right to sell one, or sell all below.</small></div>'}</div>
      <div class="is-scale"><i></i><div><strong class="is-clean">${usd(total)}</strong><span>offer, in Clean Cash</span></div></div>${mainBtn(v)}${cashChips(s)}</div>`;
    return `<div class="is-split">${left}${this.playerTray(s, v)}</div>`;
  }

  private trunk(s: SimSnapshot, v: ScreenView): string {
    const t = v.trunk;
    if (!t) return '';
    const handsFull = !s.localAgent.slots.includes(null);
    const tucked = t.items.filter((it) => it.tucked).length;
    const cells = t.items.map((it) =>
      btn('unload', `${icon(it.kind, it.bulk ? GOLD : BLUE)}<div class="is-tr-meta"><b>${esc(it.label)}</b><small>${it.bulk ? 'Heavy Bulk' : 'Compact'}${it.tucked ? ' · Hidden' : it.illicit ? ' · Illicit' : ''}</small></div><em class="is-tr-act">Take</em>`,
        { key: it.id, cls: `is-trunk-item${it.tucked ? ' is-tucked' : ''}`, off: handsFull }))
      .map((cell, i) => {
        const it = t.items[i];
        if (t.hidden === null || it.bulk) return cell;
        return `<div class="is-trunk-cell">${cell}${btn('tuck', it.tucked ? 'Unhide' : 'Hide', { key: it.id, cls: 'is-tuck', off: !it.tucked && tucked >= t.hidden })}</div>`;
      });
    while (cells.length < t.capacity) cells.push('<div class="is-trunk-item is-trunk-empty"><span>Empty slot</span></div>');
    const left = `<div class="is-trunk-bay">
      <div class="is-trunk-head">${icon(t.archetype, MINT)}<div><div class="is-plate">${t.isCargoHold ? 'CARGO HOLD' : 'TRUNK'} · ${esc(t.label)}</div>
        <div class="is-trunk-meta">${t.items.length}/${t.capacity} slots · ${tag(t.canHoldBulk ? 'BULK OK' : 'COMPACT ONLY', t.canHoldBulk ? MINT : GOLD)}${t.hidden === null ? '' : ` ${tag(`HIDDEN ${tucked}/${t.hidden}`, VIOLET)}`}</div></div></div>
      ${bar(t.items.length / Math.max(1, t.capacity), t.items.length >= t.capacity ? GOLD : MINT)}
      <div class="is-trunk-grid${t.capacity === 3 ? ' is-cols-3' : ''} is-scroll">${cells.join('')}</div>
      <p class="is-dim">${handsFull ? 'Hands are full (3/3) — load or drop an item first.' : 'Click a cargo item to take it, or click an item on the right to load it.'}</p>
      ${mainBtn(v)}
    </div>`;
    return `<div class="is-split">${left}${this.playerTray(s, v)}</div>`;
  }

  private impound(s: SimSnapshot, v: ScreenView): string {
    const cars = v.impounded ?? [];
    return `<div class="is-clip"></div><div class="is-paper"><div class="is-head"><span class="is-badge7">★</span><b>Harbor City Police</b><span>VEHICLE RELEASE</span></div>
        ${cars.map((car, i) => `<div class="is-line">${icon(car.archetype, BLUE)}<span>${esc(car.label)}<small>Held in the lot beside the precinct</small></span>
          ${i ? btn('pay', `Release<small>${usd(IMPOUND_FEE)} clean</small>`, { key: car.id }) : `<b>${usd(IMPOUND_FEE)}</b>`}</div>`).join('')
          || '<div class="is-line"><span>No vehicle of yours is held here.</span></div>'}
        <div class="is-stamp">${cars.length ? 'HELD' : 'CLEAR'}</div></div>${mainBtn(v)}${cashChips(s)}`;
  }

  private loanShark(s: SimSnapshot, v: ScreenView): string {
    const c = s.career, owed = c.loanSharkDebt, have = cleanFunds(c);
    const part = [500, 1000, 5000].map((n) => btn('pay', usd(n), { key: String(n), off: n >= owed || n > have })).join('');
    return `<div class="is-clip"></div><div class="is-paper"><div class="is-head"><b>I.O.U.</b><span>PRIVATE LOANS</span></div>
        <div class="is-owed"><small>You owe</small><strong>${usd(owed)}</strong></div>
        ${owed > 0 ? `<div class="is-line"><span>Grows every day</span><b>${pct(DEBT_DAILY_GROWTH)}%</b></div><div class="is-line"><span>If you wait until tomorrow</span><b>${usd(debtTomorrow(owed))}</b></div>
          <div class="is-part"><span>Pay part</span>${part}</div>` : '<div class="is-line"><span>"We\'re square. Unpaid fines end up on my desk."</span></div><div class="is-stamp">PAID</div>'}</div>
      ${mainBtn(v)}${cashChips(s)}`;
  }

  private keypad(s: SimSnapshot, v: ScreenView): string {
    const l = v.listing;
    if (!l) return '';
    const now = REAL_ESTATE_TIERS[s.career.realEstateTier];
    const compare = (label: string, theirs: number, ours: number, money = false) =>
      row(label, `${money ? usd(theirs) : theirs} <small class="${theirs > ours ? 'is-up' : theirs < ours ? 'is-down' : ''}">you have ${money ? usd(ours) : ours}</small>`);
    return `<div class="is-forsale"><span>FOR SALE</span><b>${esc(l.name)}</b><small>${esc(l.district)} · Tier ${l.tier}</small></div>
      <div class="is-pad"><div class="is-lcd"><div class="is-status">${esc(l.name.toUpperCase())} <span>${usd(l.costClean)}</span></div>
          <div class="is-content">${row('Hidden safe', esc(l.storageLabel))}${compare('Power', l.powerCap, s.career.powerCapacity)}${compare('Hidden slots (raid-proof)', l.hiddenSlots, now.hiddenSlots)}
            ${compare('Hidden cash', l.hiddenCash, now.hiddenCash, true)}${compare('Fleet vans (AI drivers)', l.maxAiFleet, now.maxAiFleet)}</div></div>
        <div class="is-digits">${'123456789*0#'.split('').map((n) => `<i>${n}</i>`).join('')}</div></div>
      ${mainBtn(v)}<p class="is-dim">It replaces your current hideout. Your things get packed for Moving Day.</p>${cashChips(s)}`;
  }
}
