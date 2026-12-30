import { BATTERY_POWER, RIG_NOISE_RAID_CHANCE } from '../data/powerGear';
import type { CareerEconomyState } from '../data/types';
import { cutBy, fuseRows, poweredItems, powerLimit, type FuseRow } from '../modes/coolerPower';
import type { ScreenView } from '../sim/itemScreens';
import { icon } from './itemScreenIcons';
import { btn, esc, mainBtn } from './itemScreenParts';

/** The hideout's fuse box (#806): a breaker for each rig, fed from the top down. */

const STATE: Record<FuseRow['state'], string> = { on: 'ON', off: 'OFF', no_room: 'WAITING FOR POWER' };

function breaker(c: CareerEconomyState, r: FuseRow, i: number): string {
  const cut = r.state === 'no_room' ? cutBy(c, r.id) : [];
  const noise = r.state === 'on' && r.noise ? `<em class="fx-${r.noise}">${r.noise === 'loud' ? 'LOUD' : 'QUIET'}</em>` : '';
  return `<li class="fx-row is-${r.state}"><b class="fx-no">${i + 1}</b><span class="is-tile" style="--ink:${r.state === 'on' ? '#66efd0' : '#8b8894'}">${icon(r.kind)}</span>
    <div><strong>${esc(r.label)}</strong><small>${r.draw} power · ${STATE[r.state]}${noise}</small></div>
    ${r.state === 'no_room' && i > 0 ? btn('power', `Power this${cut.length ? `<small>cuts ${esc(cut.join(', '))}</small>` : ''}`, { key: r.id, cls: 'fx-power' }) : btn('up', '▲ Move up', { key: r.id, cls: `is-quiet${i ? '' : ' fx-gone'}`, off: i === 0 })}
    ${btn('flip', `<i></i><span>${{ on: 'Switch off', off: 'Switch on', no_room: 'Stop waiting' }[r.state]}</span>`, { key: r.id, cls: 'fx-switch' })}</li>`;
}

export function fuseBoxScreen(c: CareerEconomyState, v: ScreenView): string {
  const rows = fuseRows(c), limit = powerLimit(c), { used } = poweredItems(c);
  const waiting = rows.some((r) => r.state === 'no_room');
  const loud = rows.filter((r) => r.state === 'on' && r.noise === 'loud').reduce((n, r) => n + r.draw, 0);
  const risk = Math.round(loud * RIG_NOISE_RAID_CHANCE * 100);
  const lamps = Array.from({ length: limit }, (_, i) => `<i class="${i < used ? 'is-lit' : ''}"></i>`).join('');
  return `<div class="fx-box"><div class="fx-lid"><b>MAINS</b><span>${limit > c.powerCapacity ? `Battery Bank: +${BATTERY_POWER} power` : ''}</span></div>
      <div class="fx-meter"><div class="fx-lamps">${lamps}</div><strong>${used} / ${limit}</strong><span>power used</span></div>
      ${rows.length ? `<ol class="fx-rows is-scroll">${rows.map((r, i) => breaker(c, r, i)).join('')}</ol>` : '<p class="fx-none">Nothing here needs power yet. Printers, Power Coolers and Rat Pens show up when you place them.</p>'}
    </div>
    ${mainBtn(v)}
    ${rows.length ? `<p class="is-dim">${waiting ? 'Not enough power for everything. The top breakers get it first, so move up what matters most.' : 'Power goes to the top breakers first.'}
      ${loud ? c.exposure > 0 ? ` LOUD printers together add ${risk}% to today’s raid chance. A Vent Filter near them keeps them QUIET.` : ' LOUD printers draw raids once you have Exposure.' : ''}</p>` : ''}`;
}
