import type { RoomSyncAdapter } from '../net/roomSync';
import type { RideAlong } from '../sim/rideAlong';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

/** A passenger-only keyboard panel. Never takes the mouse or pauses the simulation. */
export class PassengerCargo {
  private panel = document.createElement('section');
  private open = false;
  private cursor = 0;
  private picked = -1;
  private revision = -1;
  private previous = '';

  constructor(root: HTMLElement, private ride: RideAlong, private room: RoomSyncAdapter) {
    this.panel.hidden = true;
    this.panel.style.cssText = 'position:absolute;left:4%;top:45%;transform:translateY(-50%);background:#180d29ed;border-left:5px solid #47e7ec;padding:16px;color:#fff3dd;font:700 15px/1.6 monospace;min-width:280px;pointer-events:none;z-index:4';
    root.append(this.panel);
  }

  private driver() {
    return this.ride.ride && this.room.peers.get(this.ride.ride.driverId);
  }

  key(code: string, repeat: boolean) {
    const driver = this.driver();
    if (!driver) return false;
    if (code === 'KeyI' || (this.open && code === 'Escape')) {
      if (!repeat) {
        this.open = !this.open;
        this.cursor = 0;
        this.picked = -1;
      }
      return true;
    }
    if (!this.open || !['ArrowDown', 'ArrowUp', 'Enter', 'NumpadEnter'].includes(code)) return false;
    const view = driver.car?.cargo;
    if (!view?.labels.length || view.revision !== this.revision) return true;
    if (code.startsWith('Arrow')) {
      this.cursor = (view.labels.length + this.cursor + (code === 'ArrowDown' ? 1 : -1)) % view.labels.length;
    } else if (!repeat) {
      if (this.picked < 0) this.picked = this.cursor;
      else {
        if (this.cursor !== this.picked) this.room.swapCargo(driver.peerId, view.revision, this.picked, this.cursor);
        this.picked = -1;
      }
    }
    return true;
  }

  update(visible: boolean) {
    const driver = this.driver();
    if (!visible || !driver) this.open = false;
    this.panel.hidden = !this.open;
    if (!this.open || !driver) return;
    const view = driver.car?.cargo;
    const labels = view?.labels ?? [];
    if (this.revision !== view?.revision) {
      this.picked = -1;
      this.cursor = Math.max(0, Math.min(this.cursor, labels.length - 1));
      this.revision = view?.revision ?? -1;
    }
    const lines = [
      'CARGO  /  ' + driver.name + '    ' + labels.length + '/' + VEHICLE_ARCHETYPES[driver.archetype].trunkCapacity,
      ...labels.map((label, i) => (this.picked === i ? '* ' : '  ') + (i + 1) + '  ' + label + (i === labels.length - 1 ? '  / OUT FIRST' : '')),
      ...(!labels.length ? [view ? 'Empty trunk' : 'Waiting for driver...'] : []),
      labels.length ? 'Up/Down   Enter ' + (this.picked < 0 ? 'select' : 'swap') + '   I close' : 'I close',
    ];
    const key = JSON.stringify([lines, this.cursor]);
    if (key === this.previous) return;
    this.previous = key;
    this.panel.replaceChildren(...lines.map((line, i) => {
      const row = document.createElement('div');
      row.textContent = line;
      row.style.cssText = 'padding:4px 8px;white-space:pre';
      if (!i) row.style.color = '#47e7ec';
      else if (i === lines.length - 1) row.style.color = '#ff94c4';
      else if (labels.length && i === this.cursor + 1) row.style.cssText += ';background:#ffd164;color:#180d29';
      return row;
    }));
  }
}
