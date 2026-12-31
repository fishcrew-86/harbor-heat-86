import { REAL_ESTATE_TIERS } from '../data/economyConfig';
import { FLEET_ROUTES, fleetDriver, hirePrice } from '../data/fleetConfig';
import type { FleetContract, FleetRoute } from '../data/types';
import { cleanFunds, shortBy } from '../modes/economy';
import type { FleetRun } from '../sim/fleet';
import { hasFleetApp, type FleetOrder } from '../sim/fleetApp';
import { distXZ } from '../sim/math';
import type { SimSnapshot } from '../sim/simulation';

/** The Fleet app's page on the burner phone (#648). Its buttons are `fleet-…`; burnerPhone.ts passes them to `press`. */

const money = (n: number) => '$' + n.toLocaleString('en-US');
/** What a route adds to its pay when you have the business for it */
const EXTRA: Partial<Record<FleetRoute, string>> = { rats: 'sells 2 of your rats', fronts: '+$200 a Front, max 4' };
export const routeExtra = (route: FleetRoute) => EXTRA[route] ?? '';

export const fleetFull = (tier: number) => tier < 3 ? 'Full. A bigger hideout holds more vans.' : 'Full. This is the biggest hideout.';

export interface FleetState {
  kind: 'road' | 'dock' | 'parked' | 'broken' | 'police';
  label: string;
}

/** What a van is doing, in a few words */
export function fleetState({ stop, route, contract, van, driver }: FleetRun): FleetState {
  if (van.impounded) return { kind: 'broken', label: 'Impounded' };
  if (stop === 'Repair') return { kind: 'broken', label: 'Broken down' };
  if (stop === 'Inspection') return { kind: 'police', label: 'Stopped by police' };
  if (van.driverId && van.driverId !== driver.id) return { kind: 'parked', label: 'You are driving it' };
  if (stop === 'Loading') return contract.assignment === 'park' ? { kind: 'parked', label: 'Back at the yard' } : { kind: 'dock', label: `Loading for ${FLEET_ROUTES[contract.assignment].name}` };
  if (stop === 'Unloading') return { kind: 'dock', label: 'Unloading' };
  if (stop === 'Parked') return { kind: 'parked', label: 'Parked' };
  return { kind: 'road', label: route ? `To ${FLEET_ROUTES[route].name}` : 'Back to the yard' };
}

/** Changes as the vans drive, so it is written into the page without redrawing the buttons */
const away = (s: SimSnapshot, run: FleetRun) => `${Math.round(distXZ(s.localAgent.pos, run.van.pos) / 10) * 10} m away`;

export class FleetApp {
  /** The van whose orders are open */
  private open = 0;
  /** The van that goes on a second press */
  private leaving = 0;

  reset(): void {
    this.leaving = 0;
  }

  /** What a redraw depends on */
  sig(s: SimSnapshot): string {
    return [s.career.phoneApps.length, s.career.clockPausedInOutskirts, s.career.realEstateTier,
      ...s.fleetRuns.map((r) => [r.slot, fleetState(r).label, r.contract.assignment, r.contract.earnings, r.contract.expenses].join())].join(';');
  }

  tick(root: HTMLElement, s: SimSnapshot): void {
    for (const el of root.querySelectorAll<HTMLElement>('[data-van]')) {
      const run = s.fleetRuns.find((r) => String(r.slot) === el.dataset.van);
      if (run && el.textContent !== away(s, run)) el.textContent = away(s, run);
    }
  }

  /** A button of this app. Returns the order to give, or where to look on the map. */
  press(action: string, s: SimSnapshot): FleetOrder | { map: { label: string; x: number; z: number } } | null {
    const [, verb, arg, to] = action.split('-');
    const slot = Number(arg), leaving = this.leaving;
    this.leaving = 0;
    if (verb === 'get') return { do: 'download' };
    if (verb === 'hire') return { do: 'hire', count: slot };
    if (verb === 'route') return { do: 'route', slot, to: to as FleetContract['assignment'] };
    if (verb === 'open') this.open = slot;
    if (verb === 'map') {
      const run = s.fleetRuns.find((r) => r.slot === slot);
      return run ? { map: { label: `VAN ${slot}`, x: run.van.pos.x, z: run.van.pos.z } } : null;
    }
    if (verb === 'dismiss') {
      if (leaving === slot) return { do: 'dismiss', slot };
      this.leaving = slot;
    }
    return null;
  }

  page(s: SimSnapshot): string {
    const c = s.career;
    if (!hasFleetApp(c)) {
      return `<h2>Hire drivers. They earn while you play.</h2>
        <div class="bp-row">Driver and van<b>${money(hirePrice(0))}</b></div>
        <div class="bp-row">Into your Bank<b>${money(FLEET_ROUTES.east.gross - FLEET_ROUTES.east.upkeep)} a load</b></div>
        <button data-action="fleet-get">Download · Free</button>`;
    }
    const max = REAL_ESTATE_TIERS[c.realEstateTier].maxAiFleet, runs = [...s.fleetRuns].sort((a, b) => a.slot - b.slot);
    const open = runs.find((r) => r.slot === this.open) ?? runs[0];
    const vans = runs.map((run) => {
      const { slot, contract: k } = run;
      const head = `<button class="bp-van" data-action="fleet-open-${slot}" aria-expanded="${run === open}"><b>${slot} · ${fleetDriver(slot).name}</b><i data-van="${slot}">${away(s, run)}</i>
        <span class="bp-${fleetState(run).kind}">${fleetState(run).label}</span><em>${k.deliveries} ${k.deliveries === 1 ? 'load' : 'loads'} · ${money(k.earnings)} earned${k.expenses ? ` · ${money(k.expenses)} repairs due` : ''}</em></button>`;
      if (run !== open) return head;
      const routes = (Object.keys(FLEET_ROUTES) as FleetRoute[]).map((id) => {
        const r = FLEET_ROUTES[id];
        return `<button class="bp-route" data-action="fleet-route-${slot}-${id}" aria-pressed="${k.assignment === id}"><b>${r.name}</b><strong>${money(r.gross - r.upkeep)}</strong>
          <span>${Math.round(r.theft * 100)}% theft${EXTRA[id] ? ` · ${EXTRA[id]}` : ''}</span></button>`;
      }).join('');
      return `<div class="bp-orders">${head}${routes}<div>
        <button data-action="fleet-map-${slot}">Map</button>
        <button data-action="fleet-route-${slot}-park" aria-pressed="${k.assignment === 'park'}">${k.assignment === 'park' ? 'Recalled' : 'Recall'}</button>
        <button data-action="fleet-dismiss-${slot}">${this.leaving === slot ? 'Sure? No refund' : 'Dismiss'}</button></div></div>`;
    }).join('');
    const short = shortBy(cleanFunds(c), hirePrice(c.aiFleetCount));
    const hire = runs.length >= max ? `<p>${fleetFull(c.realEstateTier)}</p>`
      : `<button class="bp-hire" data-action="fleet-hire-${c.aiFleetCount}">Hire a driver · ${money(hirePrice(c.aiFleetCount))}</button>${short ? `<p class="bp-short">${short}</p>` : ''}`;
    return `<small>${runs.length} / ${max} ${max === 1 ? 'VAN' : 'VANS'}${runs.length && c.clockPausedInOutskirts ? ' · WAITING UNTIL YOU ARE IN TOWN' : ''}</small>
      ${runs.length ? `<div class="bp-fleet">${vans}</div>` : '<h2>No drivers yet</h2><p>Each comes with a van and pays into your Bank.</p>'}
      ${hire}`;
  }
}
