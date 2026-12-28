import { REAL_ESTATE_TIERS } from '../data/economyConfig';
import { FLEET_ROUTES, hirePrice } from '../data/fleetConfig';
import type { FleetContract, FleetRoute } from '../data/types';
import type { FleetRun } from '../sim/fleet';
import { hasFleetApp, type FleetOrder } from '../sim/fleetApp';
import { distXZ } from '../sim/math';
import type { SimSnapshot } from '../sim/simulation';

/** The Fleet app's page on the burner phone (#648). Its buttons are `fleet-…`; burnerPhone.ts passes them to `press`. */

const money = (n: number) => '$' + n.toLocaleString('en-US');
/** What a route adds to its pay when you have the business for it */
const EXTRA: Partial<Record<FleetRoute, string>> = { rats: 'sells 2 of your rats too', fronts: '+$200 for each Front, up to 4' };

const doing = ({ stop, route, contract }: FleetRun) => {
  const name = route && FLEET_ROUTES[route].name;
  if (stop === 'Loading') return contract.assignment === 'park' ? 'Back at the yard' : `Loading for ${FLEET_ROUTES[contract.assignment].name}`;
  if (stop === 'Unloading') return `Unloading · ${name}`;
  if (stop === 'Parked') return 'Parked at the yard';
  if (stop === 'Repair') return 'Broken down · being repaired';
  if (stop === 'Inspection') return 'Stopped by the police';
  return name ? `Driving · ${name}` : 'Driving back to the yard';
};

/** Changes as the vans drive, so it is written into the page without redrawing the buttons */
const away = (s: SimSnapshot, run: FleetRun) => `${Math.round(distXZ(s.localAgent.pos, run.van.pos) / 10) * 10} m from you`;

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
      ...s.fleetRuns.map((r) => [r.slot, doing(r), r.contract.assignment, r.contract.earnings, r.contract.expenses].join())].join(';');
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
        <p>Each driver comes with a van. Pick a route, and every load is paid into your Bank.</p>
        <div class="bp-row">First driver<b>${money(hirePrice(0))}</b></div>
        <div class="bp-row">Earns<b>${money(FLEET_ROUTES.east.gross - FLEET_ROUTES.east.upkeep)} a load</b></div>
        <button data-action="fleet-get">Download · Free</button>`;
    }
    const max = REAL_ESTATE_TIERS[c.realEstateTier].maxAiFleet, runs = [...s.fleetRuns].sort((a, b) => a.slot - b.slot);
    const open = runs.find((r) => r.slot === this.open) ?? runs[0];
    const vans = runs.map((run) => {
      const { slot, contract: k } = run;
      const head = `<button class="bp-van" data-action="fleet-open-${slot}" aria-expanded="${run === open}"><b>Van ${slot}</b><i data-van="${slot}">${away(s, run)}</i>
        <span>${doing(run)}</span><em>${k.deliveries} ${k.deliveries === 1 ? 'load' : 'loads'} · ${money(k.earnings)} earned${k.expenses ? ` · ${money(k.expenses)} repairs due` : ''}</em></button>`;
      if (run !== open) return head;
      const routes = (Object.keys(FLEET_ROUTES) as FleetRoute[]).map((id) => {
        const r = FLEET_ROUTES[id];
        return `<button class="bp-route" data-action="fleet-route-${slot}-${id}" aria-pressed="${k.assignment === id}"><b>${r.name}</b><strong>${money(r.gross - r.upkeep)}</strong>
          <span>${EXTRA[id] ? `${EXTRA[id]} · ` : ''}${Math.round(r.theft * 100)}% risk of theft</span></button>`;
      }).join('');
      return `<div class="bp-orders">${head}${routes}<div>
        <button data-action="fleet-map-${slot}">Map</button>
        <button data-action="fleet-route-${slot}-park" aria-pressed="${k.assignment === 'park'}">${k.assignment === 'park' ? 'Recalled' : 'Recall'}</button>
        <button data-action="fleet-dismiss-${slot}">${this.leaving === slot ? 'Sure? No refund' : 'Dismiss'}</button></div></div>`;
    }).join('');
    const hire = runs.length >= max ? `<p>Your hideout holds ${max} ${max === 1 ? 'van' : 'vans'}. A bigger one holds more.</p>`
      : `<button class="bp-hire" data-action="fleet-hire-${c.aiFleetCount}">Hire a driver · ${money(hirePrice(c.aiFleetCount))} Clean</button>`;
    return `<small>${runs.length} / ${max} ${max === 1 ? 'VAN' : 'VANS'}${runs.length && c.clockPausedInOutskirts ? ' · WAITING UNTIL YOU DRIVE INTO TOWN' : ''}</small>
      ${runs.length ? `<div class="bp-fleet">${vans}</div>` : '<h2>No drivers yet</h2><p>Hire one: it starts on East Freight right away, and pays into your Bank after every load.</p>'}
      ${hire}${runs.length ? '<p>New routes start at the yard. A recalled van finishes its load, then parks there.</p>' : ''}`;
  }
}
