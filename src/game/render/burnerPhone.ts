import { CURFEW_BONUS, deliveryPay, inCurfew } from '../data/curfew';
import { FREIGHT_JOBS } from '../data/economyConfig';
import { MEDALLION_PRICE, type TaxiAction } from '../sim/taxi';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { CityConfig } from '../data/types';
import { HEAT } from '../data/heatRules';
import { DEBT_DAILY_GROWTH } from '../modes/economy';
import { cashInFrontSafes } from '../modes/frontSafe';
import { CHOP_PIN, chopPay } from '../sim/carTheft';
import { formatTownClock, townHours, townWeekday } from '../sim/simClock';
import { cashAdvice, lootEntries } from '../sim/lootAdvice';
import { stashTips } from '../sim/secretStash';
import type { SimSnapshot } from '../sim/simulation';
import { radioVolume, stepRadioVolume } from '../audio/radioVolume';
import type { HudCallbacks } from './hud';
import { radioLabel } from './radioDisplay';

const apps = {
  Jobly: ['#ffd164', 'M3 9h18v11H3z M8 9V5h8v4 M3 13h18 M11 12v3h2v-3'],
  Wallet: ['#66efd0', 'M20 8H4V6l13-3v5 M4 8v12h16V8 M21 12h-6v4h6z M17 14h.2'],
  Heat: ['#ff7989', 'M6 16v-5a6 6 0 0 1 12 0v5 M4 16h16v4H4z M12 1v1 M3 4l2 2 M21 4l-2 2 M10 11v2'],
  Journal: ['#c4a4ff', 'M6 3h14v18H6z M3 7h5 M3 12h5 M3 17h5 M11 8h6 M11 12h5'],
  Map: ['#6dceff', 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16'],
  Radio: ['#ffa36b', 'M3 9h18v11H3z M6 9l11-6 M6 13h6 M6 16h6 M18 14.5a2 2 0 1 1-4 0a2 2 0 1 1 4 0'],
};
type App = keyof typeof apps;
type Point = { label: string; x: number; z: number };
type Actions = Pick<HudCallbacks, 'onAcceptFreight' | 'onPhoneMap'>;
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
const loanSharkShop = (city: CityConfig) => city.frontBusinesses.find((f) => f.buildingId === city.placements.loan_shark.siteId)?.name ?? 'the pawn shop';

export function journal(s: SimSnapshot, city: CityConfig) {
  const entries: { title: string; detail: string; point?: Point; tip?: boolean; cancel?: 'freight' | 'smuggle' }[] = [];
  const { activeFreightJob: job, activeSmuggleRun: run } = s.career;
  const heist = s.activeHeist;
  if (job) {
    const node = city.freightNodes.find(n => n.id === (job.pickedUp ? job.dropoffNodeId : job.pickupNodeId));
    if (node) entries.push({
      title: job.kind === 'taxi' ? 'Night cab' : 'Freight',
      detail: (job.pickedUp ? 'Drop off at ' : 'Pick up at ') + node.name + ' · ' + money(job.kind === 'pallet' ? deliveryPay(job.payoutClean, townHours(s.townClock)) : job.payoutClean),
      point: { label: node.name, x: node.x, z: node.z },
      cancel: job.kind === 'pallet' ? 'freight' : undefined,
    });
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
    title: 'Stolen car', detail: 'The chop shop in the Outskirts pays ' + money(chopPay(s.localVehicle)) + ' Dirty Cash for the ' + s.localVehicle.label,
    point: { label: CHOP_PIN, x: chop.x, z: chop.z },
  });
  if (heist) {
    const node = city.heistNodes.find(n => n.id === heist.nodeId);
    if (node) entries.push({
      title: 'Heist', detail: heist.label + ' · ' + Math.round(heist.progress * 100) + '% complete',
      point: { label: node.name, x: node.x, z: node.z },
    });
  }
  entries.push(...lootEntries(city, s.localAgent, s.vehicles, s.items));
  const bundle = s.items.find(i => i.kind === 'cash_dirty' && !i.consumed && i.holderId === s.localAgent.id);
  if (bundle) {
    const { x, z } = resolveCityPlacementVec3(city, 'hideout');
    entries.push({ title: 'Dirty Cash', detail: money(bundle.value) + ' in your hands. ' + cashAdvice(s.career), point: { label: 'Your Hideout', x, z } });
  }
  for (const tip of stashTips(s.career, city)) entries.push({ title: 'Tip', detail: tip.text, point: tip.point, tip: true });
  return entries;
}

function risk(level: number) {
  if (level === 0) return 'Free recovery. Visible masks raise suspicion.';
  if (level < HEAT.chase) return 'Keep a low profile.';
  if (level < HEAT.aggressive) return 'City police chase you. Stop near a cop and you’ll get busted.';
  if (level < HEAT.lockdown) return 'Police pursue more aggressively.';
  if (level >= HEAT.hideoutRisk) return 'Lockdown. Higher chance of a hideout raid.';
  if (level === HEAT.lockdown) return 'Two bridges close. Take the green gantry. Fronts risk raids in town.';
  return 'Bridges stay locked. Fronts still risk raids.';
}

export class BurnerPhone {
  private menu: PhoneMenu;
  private current!: SimSnapshot;
  private selected = 0;
  private previous = '';
  private homeFocus = 'Jobly';

  constructor(private root: HTMLElement, private city: CityConfig, private actions: Actions & Pick<HudCallbacks, 'onTaxi' | 'onCancelJob'>, close: () => void) {
    this.menu = new PhoneMenu(actions, close);
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Burner phone');
    root.onclick = e => {
      const action = (e.target as Element).closest('button')?.dataset.action;
      if (!action) return;
      if (action === 'close') return close();
      if (action === 'back') this.menu.app = undefined;
      else if (action.startsWith('cab-')) {
        actions.onTaxi(action.slice(4) as TaxiAction);
        return close();
      }
      else if (action.startsWith('freight-')) return this.menu.accept(Number(action.slice(8)));
      else if (action === 'truck') {
        const truck = this.current.vehicles.find(v => v.id === 'spawn_freight_truck');
        if (truck) this.menu.map({ label: 'Bayline box truck', x: truck.pos.x, z: truck.pos.z });
        return;
      }
      else if (action === 'shark') return this.menu.map(loanSharkPoint(city));
      else if (action === 'volume-down' || action === 'volume-up') {
        stepRadioVolume(action === 'volume-up' ? 1 : -1);
        return this.update(this.current);
      }
      else if (action === 'cancel-freight' || action === 'cancel-smuggle') {
        actions.onCancelJob(action === 'cancel-freight' ? 'freight' : 'smuggle');
        return close();
      }
      else if (action === 'pin') return this.menu.map(journal(this.current, city)[this.selected]?.point);
      else if (action.startsWith('task')) this.selected = Number(action.slice(4));
      else {
        this.homeFocus = action;
        this.selected = 0;
        this.menu.select(action as App);
        if (action === 'Map') return;
      }
      this.update(this.current, true);
    };
  }

  open(s: SimSnapshot) {
    this.menu.app = undefined;
    this.homeFocus = 'Jobly';
    this.update(s, true);
  }

  private buttons() {
    return Array.from(this.root.querySelectorAll<HTMLButtonElement>('button[data-action]'));
  }

  key(code: string, repeat: boolean) {
    if (code === 'Escape' || code === 'Backspace') {
      if (!repeat) this.buttons().at(-1)?.click();
    } else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      if (!repeat) {
        const buttons = this.buttons();
        (buttons.find(b => b === document.activeElement) ?? buttons[0]).click();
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
    this.current = s;
    const c = s.career;
    const app = this.menu.app;
    const clock = formatTownClock(s.townClock);
    const raid = c.activeRaid;
    const job = c.activeFreightJob;
    const onAir = app === 'Radio' && s.radio ? radioLabel(s.radio) : null;
    const sig = [app, onAir?.station, onAir?.track, radioVolume(), inCurfew(townHours(s.townClock)), c.taxiMedallion, s.townClock.day, c.heat, raid?.frontName, Math.ceil(raid?.timeRemainingSec ?? 0),
      c.cleanCash, c.dirtyCash, c.bankCash, c.hideoutDirtyCash, c.safeDirtyCash, cashInFrontSafes(c), c.loanSharkDebt, job?.id, job?.pickedUp,
      c.activeSmuggleRun?.dropSiteId, c.activeSmuggleRun?.delivered, s.activeHeist?.nodeId,
      c.week, c.day, c.paidSecretIds?.length, Object.values(c.secretEmptied ?? {}).join(),
      Math.round((s.activeHeist?.progress ?? 0) * 100)].join('|');
    if (!reset && sig === this.previous) {
      const time = this.root.querySelector('.bp-status span')!;
      if (time.textContent !== clock) time.textContent = clock;
      return;
    }
    this.previous = sig;
    const focus = (document.activeElement as HTMLElement)?.dataset.action;
    const scroll = this.root.querySelector('.bp-content')?.scrollTop ?? 0;
    const accent = app ? apps[app][0] : '#66efd0';
    let body = '';
    if (!app) {
      const badges: Partial<Record<App, number>> = { Heat: raid ? 1 : 0, Jobly: job ? 0 : 1 };
      body = '<div class="bp-grid">' + (Object.keys(apps) as App[]).map(name => {
        const [color, path] = apps[name];
        return `<button data-action="${name}" style="--ink:${color}"><span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>
          ${badges[name] ? `<b>${badges[name]}</b>` : ''}</span>${name}</button>`;
      }).join('') + '</div>';
    } else if (app === 'Jobly') {
      const truck = s.vehicles.find(v => v.id === 'spawn_freight_truck');
      const rows = FREIGHT_JOBS.map((o, i) => {
        const locked = c.freightCompleted < o.unlock;
        return `<button class="bp-load" ${locked ? 'disabled' : `data-action="freight-${i}"`}>
          <b>${text(o.title.replace('->', '→'))}</b><strong>${money(deliveryPay(o.payoutClean, townHours(s.townClock)))}${o.illegal ? ' dirty' : ''}</strong>
          <span>${text(o.requirement)}</span><em>${locked ? `After ${o.unlock} ${o.unlock === 1 ? 'run' : 'runs'}` : o.illegal ? `Cold for ${o.deadline}s` : `${o.deadline}s · ${o.routeMeters}m`}</em>
        </button>`;
      }).join('');
      body = `<div class="bp-runs">
        <header><small>${c.freightCompleted} DELIVERED</small>
          ${truck ? `<button data-action="truck">Pin ${truck.impounded ? 'impounded' : 'free'} truck</button>` : ''}
        </header>
        <p>Van or truck · Damage cuts pay. Curfew +${CURFEW_BONUS}% 22:00–05:00${inCurfew(townHours(s.townClock)) ? " (included)" : ""}.</p>
        ${job ? '<p>Select twice to replace · Journal to repin.</p>' : ''}
        ${rows}
        <p>Late or over budget? −10% each unless listed.</p>
        </div>`;
      if (s.taxi) {
        body = '<small>TAXI / ON DUTY</small><h2>' + text(s.taxi.destination.name) + '</h2>'
          + (!job?.pickedUp ? '<button data-action="cab-skip">Decline and find another</button>' : '')
          + '<button data-action="cab-stop">Go off duty and cancel</button>';
      } else if (!c.taxiMedallion) {
        body += '<button data-action="cab-buy">Lifetime taxi medallion · ' + money(MEDALLION_PRICE) + '</button>';
      } else {
        body += '<button data-action="cab-start">Go on duty · sedan or coupe</button>'
          + '<button data-action="cab-wanted">Wanted rider · bonus pay · +1 Heat</button>';
      }
    } else if (app === 'Wallet') {
      body = [['Wallet', c.cleanCash], ['Bank', c.bankCash], ['Dirty cash', c.dirtyCash], ['Stash', c.hideoutDirtyCash], ['Hidden Safe', c.safeDirtyCash],
        ...(cashInFrontSafes(c) > 0 ? [['Being laundered', cashInFrontSafes(c)]] : []),
        ['Loan shark', c.loanSharkDebt]].map(([label, n]) => `<div class="bp-row">${label}<b>${money(Number(n))}</b></div>`).join('')
        + (c.loanSharkDebt ? `<p>Debt grows ${Math.round(DEBT_DAILY_GROWTH * 100)}% a day. Pay the loan shark in person, at the back of ${text(loanSharkShop(this.city))}.</p><button data-action="shark">Show on map</button>` : '<p>Debt paid in full.</p>');
    } else if (app === 'Heat') {
      body = (raid ? `<div class="bp-raid">RAID · ${text(raid.frontName)} · ${Math.ceil(raid.timeRemainingSec)}s</div>` : '')
        + Array.from({ length: HEAT.max + 1 }, (_, i) =>
          `<div class="bp-risk" aria-current="${i === c.heat}"><b>${i}</b>${risk(i)}</div>`).join('')
        + '<p>Laundering at a Front gets riskier with Heat. Cool off in the Outskirts. Police seizures raise Exposure, even with a mask.</p>';
    } else if (app === 'Radio') {
      const level = Math.round(radioVolume() * 10);
      body = `<small>${onAir ? 'ON AIR' : 'NO RADIO HERE'}</small><h2>${text(onAir ? onAir.station : 'Get in a vehicle')}</h2>
        <p>${text(onAir?.track || 'Press , and . in a vehicle to change station.')}</p>
        <div class="bp-row">Volume<b>${'▮'.repeat(level)}${'▯'.repeat(10 - level)}</b></div>
        <div class="bp-volume"><button data-action="volume-down">Quieter</button><button data-action="volume-up">Louder</button></div>
        <p>Only changes what you hear.</p>`;
    } else if (app === 'Journal') {
      const list = journal(s, this.city);
      this.selected = Math.min(this.selected, Math.max(0, list.length - 1));
      const entry = list[this.selected];
      body = entry ? `<div class="bp-tasks"><div>${list.map((task, i) =>
        `<button data-action="task${i}" aria-current="${this.selected === i}">${task.title}</button>`).join('')}</div>
        <div><small>${entry.tip ? 'TEXT / NO NUMBER' : `ACTIVE / ${entry.title}`}</small><h2>${text(entry.detail)}</h2>${entry.point ? '<button data-action="pin">Show on map</button>' : ''}${entry.cancel ? `<button data-action="cancel-${entry.cancel}">Cancel this job</button>` : ''}</div></div>`
        : '<h2>No active work</h2><p>Open Jobly to take a contract.</p>';
    }
    this.root.classList.toggle('bp-guide', app === 'Heat');
    this.root.classList.toggle('bp-wide', app === 'Journal');
    this.root.style.setProperty('--accent', accent);
    this.root.innerHTML = `<div class="bp-brand">HARBOR <b>86</b><i></i> VHF</div>
      <div class="bp-lcd"><div class="bp-status">${townWeekday(s.townClock).weekday} <span>${clock}</span> ▂▄▆</div>
      <div class="bp-title">${app || 'Burner'}<span> / ${app ? 'APP' : 'HOME'}</span></div>
      <div class="bp-content">${body}</div></div>
      <button class="bp-return" data-action="${app ? 'back' : 'close'}">${app ? '‹ Back' : 'Close'} <kbd>ESC</kbd></button>`;
    const buttons = this.buttons();
    const target = reset ? (app === 'Journal' ? 'task' + this.selected : app === 'Jobly' ? 'freight-0' : app ? '' : this.homeFocus) : focus;
    (buttons.find(b => b.dataset.action === target) ?? buttons[0]).focus({ preventScroll: true });
    if (reset && app === 'Heat') this.root.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
    if (!reset) this.root.querySelector('.bp-content')!.scrollTop = scroll;
  }
}
