import { REAL_ESTATE_TIERS } from '../data/economyConfig';
import { FLEET_ROUTES, fleetDriver, hirePrice } from '../data/fleetConfig';
import type { FleetRoute } from '../data/types';
import { cleanFunds, shortBy } from '../modes/economy';
import type { FleetRun } from '../sim/fleet';
import type { SimSnapshot } from '../sim/simulation';
import { fleetFull, fleetState, routeExtra, type FleetState } from './fleetApp';
import { icon } from './itemScreenIcons';
import { btn, esc, usd } from './itemScreenParts';

/**
 * Your vans as cards with pictures (#648): on the laptop, where you hire drivers and give orders, and on the Fleet
 * Screen, which only shows them. The laptop's buttons are `fleet_…`; sim/fleetApp.ts carries them out.
 */
export interface FleetPictures {
  van(run: FleetRun): string;
  driver(run: FleetRun): string;
}

const ROUTE_LOOK: Record<FleetRoute, [picture: string, color: string]> = {
  east: ['crate', '#ffd164'], pier: ['anchor', '#6dceff'], rats: ['rat_pen', '#c4a4ff'], fronts: ['shop', '#66efd0'],
};
const STATE_COLOR: Record<FleetState['kind'], string> = { road: '#66efd0', dock: '#ffd164', parked: '#a9b7c9', broken: '#ff7989', police: '#6dceff' };
/** One light for every 3% */
const risk = (theft: number) => `<span class="fb-risk">${Array.from({ length: 4 }, (_, i) => `<i class="${i < Math.ceil(theft / 0.03 - 1e-9) ? 'is-on' : ''}"></i>`).join('')}</span>`;

const meter = (part: number, color: string) => `<span class="fb-meter"><i style="width:${Math.round(Math.max(0, Math.min(1, part)) * 100)}%;background:${color}"></i></span>`;
const at = (run: FleetRun) => `${Math.round(run.along * 100)}%`;

export class FleetBoard {
  /** The van whose orders are open */
  private open = 0;
  /** The van that goes on a second press */
  private leaving = '';

  constructor(private pictures: FleetPictures = { van: () => '', driver: () => '' }) {}

  reset(): void {
    this.open = 0;
    this.leaving = '';
  }

  /** A button of the board. True when it is an order for the game, false when only the board changes. */
  press(action: string, key: string): boolean {
    const sure = action === 'fleet_dismiss' && this.leaving === key;
    this.leaving = action === 'fleet_dismiss' && !sure ? key : '';
    if (action === 'fleet_open') this.open = Number(key);
    return action !== 'fleet_open' && (action !== 'fleet_dismiss' || sure);
  }

  /** The vans move all the time: slide them along without rebuilding the buttons */
  tick(root: HTMLElement, s: SimSnapshot): void {
    for (const el of root.querySelectorAll<HTMLElement>('[data-along]')) {
      const run = s.fleetRuns.find((r) => String(r.slot) === el.dataset.along);
      if (run) el.style.setProperty('--at', at(run));
    }
  }

  view(s: SimSnapshot, orders: boolean): string {
    const c = s.career, max = REAL_ESTATE_TIERS[c.realEstateTier].maxAiFleet;
    const runs = [...s.fleetRuns].sort((a, b) => a.slot - b.slot);
    const open = orders ? runs.find((r) => r.slot === this.open) ?? runs[0] : undefined;
    const sum = (key: 'earnings' | 'expenses') => runs.reduce((n, r) => n + r.contract[key], 0);
    const top = `<div class="fb-top"><span class="fb-slots" title="${runs.length} of ${max} vans">${Array.from({ length: max }, (_, i) => `<i class="${i < runs.length ? 'is-on' : ''}">${icon('van')}</i>`).join('')}<b>${runs.length} / ${max}</b></span>
      ${runs.length ? `<span class="fb-sum">EARNED <b>${usd(sum('earnings'))}</b></span>` : ''}
      ${runs.length && c.clockPausedInOutskirts ? '<span class="fb-wait">❚❚ Vans wait until you drive into town</span>' : ''}</div>`;
    const cost = hirePrice(c.aiFleetCount), short = shortBy(cleanFunds(c), cost, '');
    const hire = runs.length >= max ? `<p class="fb-full">${fleetFull(c.realEstateTier)}</p>`
      : orders ? btn('fleet_hire', `<span class="fb-photo">${icon('van')}</span><span class="fb-plus">＋ Hire a driver<small>${runs.length ? 'Comes with a van' : 'Comes with a van. Every load pays into your Bank'}</small></span><strong class="${short ? 'is-short' : ''}">${usd(cost)}${short ? `<small>${short}</small>` : ''}</strong>`, { key: String(c.aiFleetCount), cls: 'fb-hire' })
        : runs.length ? '' : '<div class="is-empty">No vans yet<small>Hire a driver on your laptop or phone.</small></div>';
    return `${top}<div class="fb-cards">${runs.map((run) => this.card(run, orders, run === open)).join('')}${hire}</div>`;
  }

  private card(run: FleetRun, orders: boolean, open: boolean): string {
    const { slot, contract: k, van } = run, state = fleetState(run);
    const [photo, face] = [this.pictures.van(run), this.pictures.driver(run)];
    const health = van.disabled ? 0 : van.health / van.maxHealth;
    const going = run.route ?? (k.assignment === 'park' ? null : k.assignment);
        const head = `<span class="fb-photo">${photo ? `<img src="${photo}" alt="">` : icon('van')}<b>${slot}</b></span>
      <span class="fb-mid"><span class="fb-who">${face ? `<img src="${face}" alt="">` : ''}<b>${fleetDriver(slot).name}</b><em>${esc(state.label)}</em>${orders && !open ? '<small>Orders ▾</small>' : ''}</span>
        <span class="fb-trip ${run.route ? '' : 'is-back'}" data-along="${slot}" style="--at:${at(run)}">${icon('yard', '#a9b7c9')}<span class="fb-line"><i></i><u>${icon('van')}</u></span>${going ? icon(...ROUTE_LOOK[going]) : ''}</span></span>
      <span class="fb-stats"><strong>${usd(k.earnings)}</strong><small>${k.deliveries} ${k.deliveries === 1 ? 'load' : 'loads'}${k.expenses ? ` · <q>${usd(k.expenses)} repairs due</q>` : ''}</small>
        <span class="fb-health">Condition${meter(health, health > 0.6 ? '#66efd0' : health > 0.3 ? '#ffd164' : '#ff7989')}</span></span>`;
    const cls = `fb-card is-${state.kind}`, ink = `style="--ink:${STATE_COLOR[state.kind]}"`;
    if (!orders) return `<div class="${cls}" ${ink}><div class="fb-head">${head}</div></div>`;
    const top = btn('fleet_open', head, { key: String(slot), cls: 'fb-head' });
    if (!open) return `<div class="${cls}" ${ink}>${top}</div>`;
    const routes = (Object.keys(FLEET_ROUTES) as FleetRoute[]).map((id) => {
      const r = FLEET_ROUTES[id], extra = routeExtra(id);
      return btn('fleet_route', `${icon(...ROUTE_LOOK[id])}<b>${r.name}</b><strong>${usd(r.gross - r.upkeep)}</strong>
        <small>${Math.round(r.theft * 100)}% theft</small>${risk(r.theft)}${extra ? `<small>${extra}</small>` : ''}`,
      { key: `${slot}:${id}`, cls: `fb-route ${k.assignment === id ? 'is-on' : ''}` });
    }).join('');
    const parked = k.assignment === 'park';
    return `<div class="${cls} is-open" ${ink}>${top}<div class="fb-routes">${routes}</div>
      <div class="fb-do">${btn('fleet_find', 'Find on GPS', { key: String(slot) })}
        ${btn('fleet_route', parked ? 'Recalled · pick a route to restart' : 'Recall to the yard', { key: `${slot}:park`, off: parked })}
        ${btn('fleet_dismiss', this.leaving === String(slot) ? 'Sure? No refund' : 'Dismiss', { key: String(slot), cls: 'fb-dismiss' })}</div></div>`;
  }
}
