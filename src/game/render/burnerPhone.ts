import { CURFEW_BONUS, deliveryPay, inCurfew } from '../data/curfew';
import { FREIGHT_JOBS } from '../data/economyConfig';
import { hasFleetApp } from '../sim/fleetApp';
import type { TaxiAction } from '../sim/taxi';
import { cabApp, cabAppSig, cabOnDuty } from './cabCard';
import { resolveCityPlacementVec3 } from '../data/sites';
import { isGetawayHour } from '../data/getawayJobs';
import type { CityConfig } from '../data/types';
import { HEAT } from '../data/heatRules';
import { formatNotorietyLines } from '../sim/worldMemory';
import { DEBT_DAILY_GROWTH, hideoutRaidChance } from '../modes/economy';
import { cashInFrontSafes, launderTimeLeft } from '../modes/frontSafe';
import { raidStatus } from '../modes/frontRaid';
import { CHOP_PIN, chopPay } from '../sim/carTheft';
import { formatTownClock, townHours, townWeekday } from '../sim/simClock';
import { cashAdvice, lootEntries } from '../sim/lootAdvice';
import { stashTips } from '../sim/secretStash';
import type { SimSnapshot } from '../sim/simulation';
import { freightRate, jobPaidToday, RETURN_LOAD_BONUS, suppliedOrderPay, supplyTag } from '../sim/townSupply';
import type { StreetOrderAction } from '../sim/streetOrderRuns';
import { LATE_GRACE_SEC, packageCost, streetOrderQuote, streetOrderTimeText, type StreetOrder } from '../sim/streetOrders';
import { FREIGHT_TRUCK_ID, hasNewText, hauls, jobPin, TEXT_SENDER, textStage, textThread, TRUCK_PIN } from '../sim/welcomeTexts';
import { radioVolume, stepRadioVolume } from '../audio/radioVolume';
import { FleetApp } from './fleetApp';
import { getawayDetail, getawayRows } from './getawayCard';
import { trialRows } from './trialHud';
import { RACER, RACER_BODY, racerPins } from '../sim/racerTexts';
import type { HudCallbacks } from './hud';
import { carryPress, keyPressed, pageTurned } from './menuFeel';
import { radioLabel } from './radioDisplay';

const apps = {
  Jobly: ['#ffd164', 'M3 9h18v11H3z M8 9V5h8v4 M3 13h18 M11 12v3h2v-3'],
  Taxi: ['#ffb03a', 'M4 12l2-5h12l2 5v6H4z M4 12h16 M9 7V4h6v3 M7 18v2 M17 18v2 M7.5 15h.2 M16.3 15h.2'],
  Wallet: ['#66efd0', 'M20 8H4V6l13-3v5 M4 8v12h16V8 M21 12h-6v4h6z M17 14h.2'],
  Heat: ['#ff7989', 'M6 16v-5a6 6 0 0 1 12 0v5 M4 16h16v4H4z M12 1v1 M3 4l2 2 M21 4l-2 2 M10 11v2'],
  Journal: ['#c4a4ff', 'M6 3h14v18H6z M3 7h5 M3 12h5 M3 17h5 M11 8h6 M11 12h5'],
  Map: ['#6dceff', 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16'],
  Texts: ['#ff9fd0', 'M3 4h18v13H11l-5 4v-4H3z M7 8.5h10 M7 12.5h6'],
  Radio: ['#ffa36b', 'M3 9h18v11H3z M6 9l11-6 M6 13h6 M6 16h6 M18 14.5a2 2 0 1 1-4 0a2 2 0 1 1 4 0'],
  Fleet: ['#9be36b', 'M2 6h12v10H2z M14 10h4l4 3v3h-8 M6 19a2 2 0 1 0 0-4a2 2 0 1 0 0 4 M17 19a2 2 0 1 0 0-4a2 2 0 1 0 0 4'],
};
type App = keyof typeof apps;
type Point = { label: string; x: number; z: number };
type Actions = Pick<HudCallbacks, 'onAcceptFreight' | 'onPhoneMap'>;
/** Dirty Cash is gold everywhere (ADR-026), and debt is bad news */
const WALLET_COLOR: Record<string, string> = { 'Dirty Cash': 'bp-dirty', 'Cash Stash': 'bp-dirty', 'Hidden Safe': 'bp-dirty', 'Being laundered': 'bp-dirty', 'Loan Shark Debt': 'bp-owed' };
const money = (n: number) => '$' + n.toLocaleString('en-US');
const text = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export class PhoneMenu {
  app?: App;
  constructor(private actions: Actions, private close: () => void) {}

  select(app: App): void {
    if (app === 'Map') this.map();
    else this.app = app;
  }

  map(point?: Point): void {
    this.close();
    this.actions.onPhoneMap(point);
  }

  accept(index = 0): void {
    if (this.app !== 'Jobly') return;
    // replacing a job takes a second tap, so the phone stays open for it
    if (this.actions.onAcceptFreight(index) !== false) this.close();
  }
}

/** Where the loan shark sits, and the shop you walk through to get there (#317) */
export function loanSharkPoint(city: CityConfig): Point {
  const { x, z } = resolveCityPlacementVec3(city, 'loan_shark');
  return { label: 'Loan Shark', x, z };
}
const loanSharkShop = (city: CityConfig) => city.frontBusinesses.find((f) => f.buildingId === city.placements.loan_shark.siteId)?.name ?? 'Metro Telephone, 6th floor';

export function journal(s: SimSnapshot, city: CityConfig) {
  const entries: { title: string; detail: string; point?: Point; tip?: boolean; cancel?: string; cost?: number }[] = [];
  const { activeSmuggleRun: run } = s.career;
  const job = jobPaidToday(s.career);
  const heist = s.activeHeist;
  if (job) {
    const node = city.freightNodes.find(n => n.id === (job.pickedUp ? job.dropoffNodeId : job.pickupNodeId));
    if (node) entries.push({
      title: job.kind === 'taxi' ? 'Cab fare' : 'Freight',
      detail: (job.pickedUp ? 'Drop off at ' : 'Pick up at ') + node.name + ' · ' + money(job.kind === 'pallet' ? deliveryPay(job.payoutClean, townHours(s.townClock)) : job.payoutClean),
      point: { label: node.name, x: node.x, z: node.z },
      cancel: job.kind === 'pallet' ? 'freight' : undefined,
    });
  }
  if (s.getaway) {
    const { job: g, stage } = s.getaway;
    const { x, z } = resolveCityPlacementVec3(city, stage === 'pickup' ? g.pickup : g.drop);
    entries.push({ title: 'Getaway', detail: getawayDetail(s.getaway), point: { label: g.car.label, x, z }, cancel: 'getaway' });
  }
  if (run) {
    const drop = city.sites.find(site => site.id === run.dropSiteId)?.nodes.drop;
    if (drop) entries.push({
      title: 'Air delivery', detail: run.delivered + ' of ' + run.crates + ' crates delivered to ' + run.dropName,
      point: { label: run.dropName, x: drop.x, z: drop.z },
      cancel: 'smuggle',
    });
  }
  const chop = city.freightNodes.find(n => n.kind === 'chop_shop');
  if (chop && s.localVehicle?.isStolen) entries.push({
    title: 'Stolen car', detail: 'The chop shop in the Outskirts pays ' + money(chopPay(s.localVehicle)) + ' Clean Cash for the ' + s.localVehicle.label,
    point: { label: CHOP_PIN, x: chop.x, z: chop.z },
  });
  for (const o of s.career.streetOrders?.offers ?? []) {
    if (o.status !== 'accepted') continue;
    const site = resolveCityPlacementVec3(city, o.pickedUp ? o.dropId : o.supplierId);
    entries.push({
      title: 'Order: ' + o.buyerName,
      detail: (o.pickedUp ? `${o.itemLabel} to ${o.dropLabel}` : `Collect ${o.itemLabel} at the ${o.supplierLabel} dead-drop`) + ' · ' + money(suppliedOrderPay(streetOrderQuote(o, townHours(s.townClock)), s.career)) + ' clean',
      point: { label: '', x: site.x, z: site.z },
      cancel: 'street-' + o.id, cost: o.pickedUp ? packageCost(o) : 0,
    });
  }
  if (heist) {
    const node = city.heistNodes.find(n => n.id === heist.nodeId);
    if (node) entries.push({
      title: 'Heist', detail: heist.label + ' · ' + Math.round(heist.progress * 100) + '% complete',
      point: { label: node.name, x: node.x, z: node.z },
    });
  }
  if (s.heistStep) entries.push({ title: 'Heist', detail: `${s.heistStep.title}: ${s.heistStep.main}` });
  entries.push(...lootEntries(city, s.localAgent, s.vehicles, s.items));
  const bundle = s.items.find(i => i.kind === 'cash_dirty' && !i.consumed && i.holderId === s.localAgent.id);
  if (bundle) {
    const { x, z } = resolveCityPlacementVec3(city, 'hideout');
    entries.push({ title: 'Dirty Cash', detail: money(bundle.value) + ' in your hands. ' + cashAdvice(s.career), point: { label: 'Your Hideout', x, z } });
  }
  for (const tip of stashTips(s.career, city)) entries.push({ title: 'Tip', detail: tip.text, point: tip.point, tip: true });
  return entries;
}

/** How long a cancelled job can be taken back (s) */
export const UNDO_SEC = 6;
/** What a cancel button points at: 'freight', 'smuggle' or 'street-<order id>' */
type JobKey = string;

/** Tells the job a cancel was for from another one that came after it */
function jobRef(c: SimSnapshot['career'], key: JobKey): string | undefined {
  if (key === 'freight') return c.activeFreightJob?.kind === 'pallet' ? c.activeFreightJob.id : undefined;
  if (key === 'smuggle') return c.activeSmuggleRun?.dropSiteId;
  return c.streetOrders?.offers.find(o => key === 'street-' + o.id && o.status === 'accepted')?.id;
}

const undoRow = (cost = 0) => `<div class="bp-undo"><span>Cancelled${cost ? ` · you pay ${money(cost)}` : ''}</span><button data-action="undo">Undo · <b data-undo>${UNDO_SEC}</b>s</button></div>`;

/** The run you're on, at the top of Jobly */
export function jobCard(s: SimSnapshot, city: CityConfig, leaving?: JobKey) {
  if (s.getaway) return `<div class="bp-text bp-order"><small>YOUR JOB</small><p>${text(getawayDetail(s.getaway))}</p>
    <div><button data-action="getaway-pin">Map</button><button data-action="cancel-getaway">Cancel</button></div></div>`;
  if (!s.career.activeFreightJob) return '';
  const [job] = journal(s, city);
  return `<div class="bp-text bp-order"><small>YOUR JOB</small><p>${text(job.detail)}</p>
    ${leaving === 'freight' ? undoRow() : `<div><button data-action="job-pin">Map</button><button data-action="Journal">Journal</button>${job.cancel ? '<button data-action="cancel-freight">Cancel</button>' : ''}</div>`}</div>`;
}

/** One text: what they want, where, for how much, and how long is left */
function textCard(o: StreetOrder, hour: number, career: SimSnapshot['career'], leaving?: JobKey) {
  const ask = o.handoff === 'meet' ? `Need some ${o.itemLabel}. Meet me at ${o.dropLabel}.` : `Need some ${o.itemLabel}. Leave the package at ${o.dropLabel}.`;
  const open = o.status === 'accepted';
  return `<div class="bp-text bp-order"><header><b>${text(o.buyerName)}</b><strong>${money(suppliedOrderPay(streetOrderQuote(o, hour), career))}</strong></header>
    <p>“${text(ask)}”</p>
    <small>${o.pickedUp ? 'YOU HAVE IT' : `PICKUP ${text(o.supplierLabel.toUpperCase())}`} · ${open ? `<i data-left="${o.id}">${streetOrderTimeText(o)}</i> LEFT` : `${launderTimeLeft(o.deadlineSec)} LIMIT`}</small>
    <p>Late cuts pay. After the ${LATE_GRACE_SEC}s grace, or if lost, you owe the supplier ${money(packageCost(o))}.</p>
    ${leaving === 'street-' + o.id ? undoRow(o.pickedUp ? packageCost(o) : 0) : `<div>${open
      ? `<button data-action="street-pin-${o.id}">Show on map</button><button data-action="street-cancel-${o.id}">Cancel${o.pickedUp ? ` · pay ${money(packageCost(o))}` : ''}</button>`
      : `<button data-action="street-accept-${o.id}">Accept</button><button data-action="street-decline-${o.id}">Decline</button>`}</div>`}</div>`;
}

function risk(level: number) {
  if (level === 0) return 'You are clean. A mask in sight raises suspicion.';
  if (level < HEAT.aggressive) return 'Officers come to detain you. Stop near a cop and you’re busted.';
  if (level < HEAT.shoot) return 'Cruisers try to spin your car out. Blockades go up ahead.';
  if (level < HEAT.lockdown) return 'Police shoot. Spike strips go down ahead. Fronts can be raided.';
  if (level < HEAT.citywide) return 'Two bridges close: take the green gantry. A helicopter tracks you.';
  return 'Every bridge closed. Cops shoot on sight. Your hideout is likelier to be raided.';
}

export class BurnerPhone {
  private menu: PhoneMenu;
  private current!: SimSnapshot;
  private selected = 0;
  private previous = '';
  private homeFocus = 'Jobly';
  private shownApp?: App;
  private pressing = false;
  /** A cancelled job, still yours until the time to take it back runs out or the phone closes */
  private leaving: { key: JobKey; ref: string; until: number } | null = null;
  /** Seconds, replaced in tests */
  now = () => performance.now() / 1000;
  private readonly fleet = new FleetApp();

  constructor(private root: HTMLElement, private city: CityConfig, private actions: Actions & Pick<HudCallbacks, 'onTaxi' | 'onFleet' | 'onCancelJob' | 'onStreetOrder' | 'onTexts' | 'onGetaway' | 'onTrial'>, close: () => void) {
    this.menu = new PhoneMenu(actions, close);
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Burner phone');
    // a redraw between press and release would swallow the click
    root.addEventListener('pointerdown', () => { this.pressing = true; });
    for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => { setTimeout(() => { this.pressing = false; }); });
    root.onclick = e => {
      const action = (e.target as Element).closest('button')?.dataset.action;
      if (!action) return;
      if (action === 'close') return close();
      if (action === 'back') this.menu.app = undefined;
      else if (action === 'undo') this.leaving = null;
      else if (action.startsWith('cab-')) {
        this.settle();
        actions.onTaxi(action.slice(4) as TaxiAction);
        if (action !== 'cab-buy') return close(); // with a license in hand, on to the riders
      }
      else if (action.startsWith('fleet-')) {
        const wish = this.fleet.press(action, this.current);
        if (wish && 'map' in wish) return this.menu.map(wish.map);
        if (wish) actions.onFleet(wish);
      }
      else if (action.startsWith('street-')) {
        const [, verb, id] = /^street-([a-z]+)-(.+)$/.exec(action)!;
        if (verb === 'cancel') return this.cancel('street-' + id);
        actions.onStreetOrder(verb as StreetOrderAction, id);
        if (verb === 'pin') return this.menu.map();
        if (verb !== 'decline') return close();
      }
      else if (action.startsWith('getaway-accept-')) {
        actions.onGetaway('accept', action.slice(15));
        return close();
      }
      else if (action.startsWith('trial-pin-')) {
        actions.onTrial('pin', action.slice(10));
        return this.menu.map();
      }
      else if (action === 'delete-racer') {
        actions.onTrial('delete-text');
        this.menu.app = undefined;
      }
      else if (action === 'getaway-pin') {
        actions.onGetaway('pin');
        return this.menu.map();
      }
      else if (action === 'cancel-getaway') {
        actions.onGetaway('cancel');
        return close();
      }
      else if (action.startsWith('freight-')) {
        this.settle(); // so the new run doesn't ask to replace one you already cancelled
        return this.menu.accept(Number(action.slice(8)));
      }
      else if (action === 'open-jobly') this.menu.app = 'Jobly';
      else if (action === 'job-pin') return this.menu.map(jobPin(this.current.career, city) ?? undefined);
      else if (action === 'stop-texts') {
        actions.onTexts('stop');
        this.menu.app = undefined;
      }
      else if (action === 'truck') {
        const truck = this.current.vehicles.find(v => v.id === FREIGHT_TRUCK_ID);
        if (truck) this.menu.map({ label: TRUCK_PIN, x: truck.pos.x, z: truck.pos.z });
        return;
      }
      else if (action === 'shark') return this.menu.map(loanSharkPoint(city));
      else if (action === 'volume-down' || action === 'volume-up') {
        stepRadioVolume(action === 'volume-up' ? 1 : -1);
        return this.update(this.current);
      }
      else if (action === 'cancel-freight' || action === 'cancel-smuggle') return this.cancel(action.slice(7));
      else if (action === 'pin') {
        const entry = journal(this.current, city)[this.selected];
        if (entry?.cancel === 'getaway') {
          actions.onGetaway('pin');
          return this.menu.map();
        }
        if (!entry?.cancel?.startsWith('street-')) return this.menu.map(entry?.point);
        actions.onStreetOrder('pin', entry.cancel.slice(7));
        return this.menu.map();
      }
      else if (action.startsWith('task')) this.selected = Number(action.slice(4));
      else {
        this.homeFocus = action;
        this.fleet.reset();
        this.selected = 0;
        this.menu.select(action as App);
        if (action === 'Map') return;
      }
      this.update(this.current, true);
    };
  }

  /** The job you cancelled and can still take back */
  get cancelling(): JobKey | undefined {
    return this.leaving?.key;
  }

  /** Nothing is lost yet: the job goes when the time to undo is over, or the phone closes */
  private cancel(key: JobKey) {
    this.settle();
    const ref = jobRef(this.current.career, key);
    if (ref) this.leaving = { key, ref, until: this.now() + UNDO_SEC };
    this.update(this.current, true);
  }

  /** Makes a waiting cancel final, unless that job is over already */
  private settle() {
    const gone = this.leaving;
    this.leaving = null;
    if (!gone || jobRef(this.current.career, gone.key) !== gone.ref) return;
    if (gone.key.startsWith('street-')) this.actions.onStreetOrder('cancel', gone.ref);
    else this.actions.onCancelJob(gone.key as 'freight' | 'smuggle');
  }

  closed() {
    this.settle();
  }

  open(s: SimSnapshot) {
    this.menu.app = hasNewText(s.career) || s.career.racerText === 'new' ? 'Texts' : undefined;
    this.homeFocus = s.career.streetOrders?.offers.some(o => o.status === 'pending') ? 'Texts' : 'Jobly';
    this.shownApp = this.menu.app; // opening the phone has its own way in
    this.update(s, true);
  }

  private buttons() {
    return Array.from(this.root.querySelectorAll<HTMLButtonElement>('button[data-action]'));
  }

  key(code: string, repeat: boolean) {
    if (code === 'Escape' || code === 'Backspace') {
      if (!repeat) {
        const back = this.buttons().at(-1);
        if (this.menu.app) keyPressed(back);
        back?.click();
      }
    } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      if (!repeat) {
        const buttons = this.buttons();
        const button = buttons.find(b => b === document.activeElement) ?? buttons[0];
        keyPressed(button);
        button.click();
      }
    } else if (code.startsWith('Arrow')) {
      const buttons = this.buttons();
      const i = buttons.findIndex(b => b === document.activeElement);
      if (this.menu.app === 'Heat') {
        this.root.querySelector('.bp-content')!.scrollBy(0, code === 'ArrowDown' || code === 'ArrowRight' ? 54 : -54);
        return true;
      }
      const step = !this.menu.app && (code === 'ArrowUp' || code === 'ArrowDown') ? 3 : 1;
      const next = i + (code === 'ArrowUp' || code === 'ArrowLeft' ? -step : step);
      buttons[Math.max(0, Math.min(next, buttons.length - 1))].focus();
    } else return false;
    return true;
  }

  update(s: SimSnapshot, reset = false) {
    if (this.pressing && !reset) return;
    this.current = s;
    if (this.leaving && (this.now() >= this.leaving.until || jobRef(s.career, this.leaving.key) !== this.leaving.ref)) this.settle();
    const c = s.career;
    const leaving = this.leaving?.key;
    const app = this.menu.app;
    if (app === 'Texts' && (hasNewText(c) || c.welcome?.opened === false)) this.actions.onTexts('read');
    if (app === 'Texts' && c.racerText === 'new') this.actions.onTrial('read-text');
    const clock = formatTownClock(s.townClock);
    const raid = c.activeRaid;
    const job = c.activeFreightJob;
    const orders = c.streetOrders?.offers ?? [];
    const hauling = !!s.localVehicle && hauls(s.localVehicle);
    const onAir = app === 'Radio' && s.radio ? radioLabel(s.radio) : null;
    const sig = [app, leaving, app === 'Fleet' ? this.fleet.sig(s) : hasFleetApp(c), textStage(c), hauling, ...orders.map(o => o.id + o.status + o.pickedUp), onAir?.station, onAir?.track, radioVolume(), inCurfew(townHours(s.townClock)), c.taxiMedallion, app === 'Taxi' && cabAppSig(s), isGetawayHour(townHours(s.townClock)), c.getaway?.taken.length, s.getaway?.stage, s.getaway?.pay, s.townClock.day, c.heat, raid && raidStatus(raid, c),
      c.cleanCash, c.dirtyCash, c.bankCash, c.hideoutDirtyCash, c.safeDirtyCash, cashInFrontSafes(c), c.loanSharkDebt, job?.id, job?.pickedUp,
      c.activeSmuggleRun?.dropSiteId, c.activeSmuggleRun?.delivered, s.activeHeist?.nodeId,
      c.week, c.day, c.paidSecretIds?.length, Object.values(c.secretEmptied ?? {}).join(), s.returnLoadIndex, c.townSupply?.day, c.townSupply?.stocked.length,
      Math.round((s.activeHeist?.progress ?? 0) * 100)].join('|');
    if (!reset && sig === this.previous) {
      const time = this.root.querySelector('.bp-status span')!;
      if (time.textContent !== clock) time.textContent = clock;
      if (app === 'Fleet') this.fleet.tick(this.root, s);
      for (const left of this.root.querySelectorAll<HTMLElement>('[data-left]')) {
        const order = orders.find(o => o.id === left.dataset.left);
        if (order) left.textContent = streetOrderTimeText(order);
      }
      const undo = this.leaving && this.root.querySelector('[data-undo]');
      const secs = String(Math.ceil((this.leaving?.until ?? 0) - this.now()));
      if (undo && undo.textContent !== secs) undo.textContent = secs;
      return;
    }
    this.previous = sig;
    const focus = (document.activeElement as HTMLElement)?.dataset.action;
    const scroll = this.root.querySelector('.bp-content')?.scrollTop ?? 0;
    const accent = app ? apps[app][0] : '#66efd0';
    let body = '';
    if (!app) {
      const badges: Partial<Record<App, number>> = { Heat: raid ? 1 : 0, Jobly: job || s.getaway ? 0 : 1, Texts: orders.filter(o => o.status === 'pending').length + (hasNewText(c) ? 1 : 0) + (c.racerText === 'new' ? 1 : 0) };
      body = '<div class="bp-grid">' + (Object.keys(apps) as App[]).map(name => {
        const [color, path] = apps[name];
        const get = name === 'Fleet' && !hasFleetApp(c);
        return `<button data-action="${name}" ${get ? 'class="bp-get"' : ''} style="--ink:${color}"><span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>
          ${get ? '<b>GET</b>' : badges[name] ? `<b>${badges[name]}</b>` : ''}</span>${name}</button>`;
      }).join('') + '</div>';
    } else if (app === 'Jobly') {
      const truck = s.vehicles.find(v => v.id === FREIGHT_TRUCK_ID);
      const back = s.returnLoadIndex;
      const pay = (i: number) => money(deliveryPay(FREIGHT_JOBS[i].payoutClean * freightRate({ offerIndex: i, returnLoadBonus: i === back ? RETURN_LOAD_BONUS : job?.offerIndex === i ? job.returnLoadBonus : undefined }, c.townSupply, c.day), townHours(s.townClock)));
      const supplied = supplyTag(c, 'freight');
      const rows = FREIGHT_JOBS.map((o, i) => {
        const locked = c.freightCompleted < o.unlock;
        return `<button class="bp-load" aria-current="${job?.offerIndex === i}" ${locked ? 'disabled' : `data-action="freight-${i}"`}>
          <b>${text(o.title.replace('->', '→'))}</b><strong>${pay(i)}</strong>
          <span>${text(o.requirement)}</span><em>${locked ? `After ${o.unlock} ${o.unlock === 1 ? 'run' : 'runs'}` : o.illegal ? `Cold for ${o.deadline}s` : `${o.deadline}s · ${o.routeMeters}m`}</em>
        </button>`;
      }).join('');
      const returnCard = back === null ? '' : `<div class="bp-text bp-order"><header><b>Return load</b><strong>${pay(back)}</strong></header>
        <p>${text(FREIGHT_JOBS[back].title.replace('->', '→'))}, waiting right here. Pays 15% more.</p>
        <div><button data-action="freight-${back}">Take it</button></div></div>`;
      const hour = townHours(s.townClock);
      const getaway = getawayRows(c, s.townClock.day, hour);
      const fleet = `<button class="bp-load bp-cab" data-action="Fleet"><b>Hire drivers</b><strong>${hasFleetApp(c) ? 'Fleet app' : 'Get the app'}</strong><span>${c.aiFleetCount ? `${c.aiFleetCount} ${c.aiFleetCount === 1 ? 'van' : 'vans'}` : 'They earn while you play'}</span></button>`;
      body = jobCard(s, this.city, leaving) + returnCard + `<div class="bp-runs">${getaway.rows}${fleet}
        <header><small>${c.freightCompleted} DELIVERED</small>
          ${truck ? `<button data-action="truck">Pin ${truck.impounded ? 'impounded' : 'free'} truck</button>` : ''}
        </header>
        <p>Night pay +${CURFEW_BONUS}%${inCurfew(hour) ? ' (included)' : ', 22:00–05:00'}. Damage and delays cut pay.${supplied ? ` Town supply ${supplied} today (included).` : ''}${job && leaving !== 'freight' ? '<br>Press another run twice to swap.' : ''}</p>
        ${rows}
        ${getaway.note}
        ${trialRows(c, s.townClock.day)}
        </div>`;
    } else if (app === 'Taxi') {
      body = s.taxi ? cabOnDuty(s.taxi, job, s.localVehicle?.pos ?? s.localAgent.pos) : cabApp(s);
    } else if (app === 'Wallet') {
      body = [['Clean Cash', c.cleanCash], ['Bank', c.bankCash], ['Dirty Cash', c.dirtyCash],
        // the rest only while there is something in it
        ...[['Cash Stash', c.hideoutDirtyCash], ['Hidden Safe', c.safeDirtyCash], ['Being laundered', cashInFrontSafes(c)], ['Loan Shark Debt', c.loanSharkDebt]].filter(([, n]) => Number(n) > 0)].map(([label, n]) => `<div class="bp-row">${label}<b class="${n ? WALLET_COLOR[label as string] ?? '' : 'bp-none'}">${money(Number(n))}</b></div>`).join('')
        + (c.loanSharkDebt ? `<p>Debt grows ${Math.round(DEBT_DAILY_GROWTH * 100)}% a day. Pay at ${text(loanSharkShop(this.city))}.</p><button data-action="shark">Show on map</button>` : '');
    } else if (app === 'Heat') {
      const raidPct = Math.round(hideoutRaidChance(c) * 100);
      const memRows = formatNotorietyLines(c).filter((l) => l.value !== '—' && l.value !== '0').map((l) => `<div class="bp-row">${text(l.label)}<b>${text(l.value)}</b></div>`).join('');
      const lastDispatch = c.notoriety?.dispatches.at(-1);
      body = (raid ? `<div class="bp-raid">${text(raidStatus(raid, c))}</div>` : '')
        + Array.from({ length: HEAT.max + 1 }, (_, i) =>
          `<div class="bp-risk" aria-current="${i === c.heat}"><b>${i}</b>${risk(i)}</div>`).join('')
        + '<p>Heat makes laundering riskier. Lose it in the Outskirts.</p>'
        + `<div class="bp-row">Exposure<b>${c.exposure}</b></div><div class="bp-row">Hideout raid chance today<b>${raidPct}%</b></div>`
        + '<p>More Exposure, more raids. Seized goods raise it. A legal job or a quiet day takes 1 off.</p>'
        + `${memRows && `<small>NOTORIETY</small>${memRows}`}${lastDispatch ? `<p>${text(lastDispatch.text)}</p>` : ''}`;
    } else if (app === 'Texts') {
      const hour = townHours(s.townClock);
      const thread = textThread(c, this.city, hour, hauling);
      if (thread.length) body = `<small>${text(TEXT_SENDER.toUpperCase())}</small>` + thread.map((t, i) => {
        const newest = i === thread.length - 1;
        return `<p class="bp-text" ${newest ? '' : 'data-old'}>${text(t.body)}</p>`
          + (newest ? t.buttons.map(b => `<button data-action="${b.action}">${b.label}</button>`).join('') + (t.note ? `<p class="bp-note">${text(t.note)}</p>` : '') : '');
      }).join('') + `<button class="bp-quiet" data-action="stop-texts">${textStage(c) === 5 ? 'Delete these texts' : 'Skip all of Sal’s texts'}</button>`;
      const racer = c.racerText === 'new' || c.racerText === 'read';
      if (racer) {
        const pins = racerPins(this.city, s.localAgent.pos);
        body += `<small>${text(RACER.toUpperCase())}</small>` + pins.map((p) =>
          `<p class="bp-text">${text(RACER_BODY[p.kind])}</p><button data-action="trial-pin-${p.id}">Show ${text(p.name)}</button>`).join('')
          + '<button class="bp-quiet" data-action="delete-racer">Delete this text</button>';
      }
      if (orders.length) {
        body += (thread.length || racer ? '<small>CUSTOMERS</small>' : '') + orders.map(o => textCard(o, hour, c, leaving)).join('')
          + `<p>The clock starts when you accept. Pays Clean Cash, +${CURFEW_BONUS}% 22:00–05:00${inCurfew(hour) ? ' (included)' : ''}.${supplyTag(c, 'street') ? ` Town supply ${supplyTag(c, 'street')} today (included).` : ''} Police take the package if they search you.</p>`;
      } else if (!thread.length && !racer) {
        body = '<h2>No new texts</h2><p>Customers text when you have no Heat. Fetch their package at a dead-drop, bring it in time, get Clean Cash.</p>';
      }
    } else if (app === 'Radio') {
      const level = Math.round(radioVolume() * 10);
      body = `${onAir ? '<small>ON AIR</small>' : ''}<h2>${text(onAir ? onAir.station : 'Get in a vehicle')}</h2>
        <p>${onAir?.track ? text(onAir.track) : 'In a vehicle, <kbd>,</kbd> and <kbd>.</kbd> change station.'}</p>
        <div class="bp-row">Volume<b>${'▮'.repeat(level)}${'▯'.repeat(10 - level)}</b></div>
        <div class="bp-volume"><button data-action="volume-down">Quieter</button><button data-action="volume-up">Louder</button></div>`;
    } else if (app === 'Fleet') {
      body = this.fleet.page(s);
    } else if (app === 'Journal') {
      const list = journal(s, this.city);
      this.selected = Math.min(this.selected, Math.max(0, list.length - 1));
      const entry = list[this.selected];
      body = entry ? `<div class="bp-tasks"><div>${list.map((task, i) =>
        `<button data-action="task${i}" aria-current="${this.selected === i}">${task.title}</button>`).join('')}</div>
        <div>${entry.tip ? '<small>TEXT / NO NUMBER</small>' : ''}<h2>${text(entry.detail)}</h2>${entry.cancel && entry.cancel === leaving ? undoRow(entry.cost) : `${entry.point ? '<button data-action="pin">Show on map</button>' : ''}${entry.cancel ? `<button data-action="${entry.cancel.startsWith('street-') ? entry.cancel.replace('street-', 'street-cancel-') : 'cancel-' + entry.cancel}">Cancel${entry.cost ? ` · pay ${money(entry.cost)}` : ''}</button>` : ''}`}</div></div>`
        : `<h2>No active work</h2><p>Jobly has freight, Taxi has riders. The hangar offices at the County Airstrip have smuggling flights.</p>`;
    }
    this.root.style.setProperty('--accent', accent);
    this.root.innerHTML = `<div class="bp-brand">HARBOR <b>86</b><i></i> VHF</div>
      <div class="bp-lcd"><div class="bp-status">${townWeekday(s.townClock).weekday} <span>${clock}</span> ▂▄▆</div>
      <div class="bp-title">${app || 'Burner'}</div>
      <div class="bp-content">${body}</div></div>
      <button class="bp-return" data-action="${app ? 'back' : 'close'}">${app ? '‹ Back' : 'Close'} <kbd>ESC</kbd></button>`;
    const buttons = this.buttons();
    // when the time is up an Enter meant for Undo must not press something else, so the way back takes its place
    const undo = buttons.find(b => b.dataset.action === 'undo');
    const target = focus === 'undo' && !undo && !reset ? 'back' : undo && reset ? 'undo' : reset ? (app === 'Journal' ? 'task' + this.selected : app === 'Jobly' ? (s.getaway ? 'getaway-pin' : job ? 'job-pin' : `freight-${s.returnLoadIndex ?? 0}`) : app ? '' : this.homeFocus) : focus;
    (buttons.find(b => b.dataset.action === target) ?? buttons.find(b => !b.classList.contains('bp-quiet')) ?? buttons[0]).focus({ preventScroll: true });
    if (reset && app === 'Heat') this.root.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
    if (!reset) this.root.querySelector('.bp-content')!.scrollTop = scroll;
    carryPress(this.root);
    if (app !== this.shownApp) {
      this.shownApp = app;
      pageTurned(this.root.querySelector('.bp-content'), !!app);
    }
  }
}
