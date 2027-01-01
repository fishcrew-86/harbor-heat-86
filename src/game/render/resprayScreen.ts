import { HIDDEN_SPACE } from '../sim/hiddenSpace';
import type { ScreenView } from '../sim/itemScreens';
import { SCANNER } from '../sim/policeScanner';
import { RAM_BUMPER_COST } from '../sim/simulation';
import { partPicture, vehiclePicture, type CarPart } from './portraits';
import { btn, esc, usd } from './itemScreenParts';
import './resprayScreen.css';

/** Where each part goes on the car's picture, nose to the right, and where the line to its card leaves the picture (% across, % down) */
const ON_CAR: Record<CarPart, [number, number, number, number]> = { paint: [38, 56, -4, 112], hidden: [19, 39, -4, 20], scanner: [60, 38, 104, 112], bumper: [88, 62, 104, 20] };

interface Part { id: CarPart; name: string; does: string; action: string; cost: number; state: 'fits' | 'fitted' | 'none'; why?: string }

/**
 * The respray shop (#954): your car on the paint booth floor with its parts on the wall around it, each tied to where it
 * goes. The same at the counter and from the driver's seat; `till` is what the shop itself offers below.
 */
export function resprayShop(view: ScreenView, till: string): string {
  const car = view.vehicle;
  return `<div class="rs-shop"><div class="rs-sign"><i>QUICK-SPRAY</i><span>AUTO BAY</span></div>
    ${car ? bay(car) : '<div class="rs-empty"><b>Bay free</b><span>Park your own car outside to work on it.</span></div>'}</div>${till}`;
}

function bay(car: NonNullable<ScreenView['vehicle']>): string {
  const perfect = car.health >= 1 && !car.disabled && !car.flats;
  const parts: Part[] = [
    { id: 'paint', name: 'Repair and respray', does: 'Good as new, in fresh paint', action: 'repair', cost: car.cost, state: perfect ? 'fitted' : 'fits' },
    { id: 'bumper', name: 'Armored ram bumper', does: 'Smashes one bridge roadblock', action: 'bumper', cost: RAM_BUMPER_COST, state: car.bumper, why: 'Pickups, 4x4s, vans and trucks only' },
    ...(car.kit ? [
      { id: 'hidden', name: 'Hidden trunk space', does: `Hides ${HIDDEN_SPACE.slots} small items from most Police Stops`, action: 'hidden', cost: HIDDEN_SPACE.cost, state: car.kit.hiddenSpace ? 'fitted' : 'fits' },
      { id: 'scanner', name: 'Police scanner', does: 'Nearby patrols on the map, and dispatch calls', action: 'scanner', cost: SCANNER.cost, state: car.kit.scanner ? 'fitted' : 'fits' },
    ] satisfies Part[] : []),
  ];
  const src = vehiclePicture(car.look, 2);
  const health = Math.round(car.health * 100);
  const state = car.disabled ? 'Wrecked' : `${health}% condition${car.flats ? ` · ${car.flats} flat tyre${car.flats > 1 ? 's' : ''}` : ''}`;
  const goes = parts.filter((p) => p.state !== 'none').map((p) => ({ state: p.state, at: ON_CAR[p.id] }));
  const lines = `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${goes.map(({ state, at: [x, y, cx, cy] }) => `<path class="rs-is-${state}" d="M${cx} ${cy}L${x} ${y}"/>`).join('')}</svg>`;
  const dots = goes.map(({ state, at: [x, y] }) => `<i class="rs-dot rs-is-${state}" style="left:${x}%;top:${y}%"></i>`).join('');
  return `<div class="rs-bay"><div class="rs-stage"><div class="rs-car">${src ? `<img alt="" src="${src}">` : ''}${lines}${dots}</div>
      <div class="rs-plate"><b>${esc(car.label)}</b><span class="${car.disabled || car.health < 0.5 ? 'rs-bad' : ''}">${state}</span><u><s style="width:${health}%"></s></u></div>
      ${btn('paint', `<i></i><span>Choose a colour${car.noPaint ? `<small>${esc(car.noPaint)}</small>` : ''}</span>`, { cls: 'rs-colour', off: !!car.noPaint })}</div>
    ${parts.map(card).join('')}</div>`;
}

function card(p: Part): string {
  const src = partPicture(p.id);
  const tag = p.state === 'fitted' ? `<em class="rs-done">${p.id === 'paint' ? 'Perfect' : 'Fitted'}</em>`
    : p.state === 'none' ? '<em class="rs-no">Won’t fit</em>' : `<em>${usd(p.cost)}</em>`;
  const inside = `<span class="rs-hook"></span><span class="rs-pic">${src ? `<img alt="" src="${src}">` : ''}</span>
    <b>${p.name}</b><small>${p.state === 'none' ? p.why : p.does}</small>${tag}`;
  const cls = `rs-part rs-${p.id} rs-is-${p.state}`;
  return p.state === 'fits' ? btn(p.action, inside, { cls }) : `<div class="${cls}">${inside}</div>`;
}
