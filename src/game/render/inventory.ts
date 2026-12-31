import type { GameSimulation } from '../sim/simulation';
import type { ItemEntity } from '../data/types';
import { footprint, moveItem, spaces, stow, togglePack, type Space } from '../sim/inventory';
import { isIllicit } from '../modes/economy';
import { icon } from './itemScreenIcons';
import type { LoadoutPictures } from './loadoutPictures';
import './inventory.css';

export class InventoryScreen {
  readonly root = document.createElement('section');
  private selected = '';
  private rotated = false;
  private hint = '';
  private signature = '';
  private wheel = false;
  private dx = 0;
  private dy = 0;
  private choice = -1;

  constructor(container: HTMLElement, private sim: GameSimulation, private pictures: LoadoutPictures, private close: () => void) {
    this.root.className = 'hh-inv';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Player inventory');
    container.append(this.root);
  }

  get open() { return !this.root.hidden; }
  get wheeling() { return this.wheel; }

  toggle() {
    this.root.hidden = this.open;
    this.wheel = false;
    this.selected = this.hint = '';
    this.pictures.resetPortrait();
    if (this.open) this.draw();
    else this.root.replaceChildren();
  }

  private state() {
    const me = this.sim.getLocalAgent();
    return JSON.stringify([me.slots, me.packed, me.backpack, me.masked, me.activeSlot, this.sim.career.cleanCash, this.sim.career.dirtyCash]);
  }

  sync() {
    if (!this.open) return;
    const me = this.sim.getLocalAgent();
    if (!me.alive || me.health <= 0 || (this.wheel && me.vehicleId)) return this.close();
    if (this.signature !== this.state()) {
      if (this.wheel) this.showWheel();
      else { this.pictures.resetPortrait(); this.draw(); }
    }
  }

  rotate() {
    if (!this.selected) return;
    this.rotated = !this.rotated;
    this.hint = '';
    this.draw();
  }

  drop() {
    if (!this.selected || this.sim.getLocalAgent().vehicleId) return;
    this.sim.dropInventoryItem(this.selected);
    this.selected = this.hint = '';
    this.draw();
  }

  private owned(id: string | null) {
    return this.sim.items.find(i => i.id === id && i.holderId === this.sim.getLocalAgent().id && !i.consumed);
  }

  private tile(b: HTMLElement, item: ItemEntity) {
    const art = document.createElement('span');
    art.className = 'inv-art';
    art.innerHTML = icon(item.kind);
    b.append(art);
    void this.pictures.item(art,item);
    b.title = item.label;
    b.setAttribute('aria-label',item.label);
  }

  showWheel() {
    this.wheel = true;
    this.root.hidden = false;
    this.signature = this.state();
    this.dx = this.dy = 0;
    this.choice = -1;
    this.root.innerHTML = '<div class="inv-dial"><div class="inv-hub"><small>QUICK BAR</small><b>Move to select</b></div></div>';
    const dial = this.root.firstElementChild!;
    this.sim.getLocalAgent().slots.forEach((id,i) => {
      const item = this.owned(id);
      const slot = document.createElement('div');
      slot.className = 'inv-spoke';
      if (item) this.tile(slot,item);
      else slot.textContent = 'Empty';
      slot.insertAdjacentHTML('beforeend','<u>' + (i+1) + '</u>');
      dial.append(slot);
    });
  }

  point(x: number, y: number, relative: boolean) {
    const dial = this.root.querySelector<HTMLElement>('.inv-dial')!;
    if (relative) {
      this.dx += x;
      this.dy += y;
    } else {
      const rect = dial.getBoundingClientRect();
      this.dx = x - rect.left - rect.width / 2;
      this.dy = y - rect.top - rect.height / 2;
    }
    const distance = Math.hypot(this.dx,this.dy);
    if (distance > 90) {
      this.dx *= 90/distance;
      this.dy *= 90/distance;
    }
    const angle = Math.atan2(this.dx,-this.dy);
    const index = distance < 14 ? -1 : (Math.round(angle * 3 / (2*Math.PI)) + 3) % 3;
    if (index === this.choice) return;
    this.choice = index;
    dial.dataset.choice = String(index);
    const item = this.owned(this.sim.getLocalAgent().slots[index]);
    dial.querySelector('b')!.textContent = index < 0 ? 'Move to select' : item?.label ?? 'Empty';
  }

  releaseWheel() {
    const i = this.choice;
    this.toggle();
    return this.owned(this.sim.getLocalAgent().slots[i]) ? i : -1;
  }

  private draw() {
    const me = this.sim.getLocalAgent(), items = this.sim.items;
    this.signature = this.state();
    const selected = this.owned(this.selected);
    if (!selected) this.selected = '';
    const panel = document.createElement('div');
    panel.className = 'inv-shell';
    panel.innerHTML = `<header><b>STREET <i>LOADOUT</i></b><span>● LIVE &nbsp; / &nbsp; HARBOR CITY</span>
      <div>CLEAN $${this.sim.career.cleanCash.toLocaleString()} &nbsp; <strong>DIRTY $${this.sim.career.dirtyCash.toLocaleString()}</strong></div></header>
      <main><div class="inv-portrait"></div><div class="inv-gear"></div>
      <div class="inv-storage"><div class="inv-pockets"></div><div class="inv-bag"></div>
      <div class="inv-quick"></div><div class="inv-info"><b></b><small></small><button>Drop</button></div></div></main>
      <footer><button><kbd>Tab</kbd> Close</button><span><kbd>R</kbd> Rotate</span>
      <span><kbd>Ctrl + Click</kbd> Transfer</span><span><kbd>G</kbd> Drop</span><span><kbd>Hold Q</kbd> Quick wheel on foot</span></footer>`;
    const el = (key: string) => panel.querySelector<HTMLElement>(key)!;
    el('footer button').onclick = this.close;
    this.pictures.portrait(el('.inv-portrait'));
    const finish = (ok: boolean, error: string) => {
      if (ok) this.selected = '';
      this.hint = ok ? '' : error;
      this.draw();
    };
    const grid = (parent: HTMLElement, title: string, space: Space | 'quick') => {
      const [cols,rows] = space === 'quick' ? [3,1] : spaces[space];
      const label = document.createElement('h3');
      label.textContent = title;
      const board = document.createElement('div');
      board.className = 'inv-grid';
      board.style.gridTemplateColumns = 'repeat(' + cols + ',1fr)';
      parent.append(label,board);
      let used = 0;
      for (let cell = 0; cell < cols*rows; cell++) {
        const entries = me.packed?.filter(p => p.space === space && p.cell === cell) ?? [];
        const id = space === 'quick' ? me.slots[cell] : entries[0]?.id;
        const item = id && this.owned(id);
        const b = document.createElement('button');
        const [w,h] = item && space !== 'quick' && space !== 'holster' ? footprint(item, entries[0].rotated) : [1,1];
        b.style.gridArea = [Math.floor(cell/cols)+1, cell%cols+1, 'span '+h,'span '+w].join('/');
        b.setAttribute('aria-label', title + ' ' + (cell+1));
        const place = (source: string, rotated: boolean) =>
          finish(moveItem(me, items, source, { space, cell, rotated }), 'Doesn’t fit here');
        if (item) {
          used += w*h;
          b.className = 'inv-filled' + (item.id === this.selected ? ' inv-picked' : '');
          this.tile(b,item);
          if ((h > w && item.kind !== 'bat') || (w > h && item.kind === 'bat')) b.classList.add('inv-turn');
          if (w > h) b.classList.add('inv-horizontal');
          if (isIllicit(item.kind)) b.insertAdjacentHTML('beforeend','<em title="Illicit">!</em>');
          if (entries.length > 1) b.insertAdjacentHTML('beforeend','<small>×'+entries.length+'</small>');
          b.draggable = true;
          b.ondragstart = e => {
            e.dataTransfer!.setData('application/x-harbor-item',item.id);
            e.dataTransfer!.effectAllowed = 'move';
          };
        }
        b.ondragover = e => {
          if (e.dataTransfer?.types.includes('application/x-harbor-item')) e.preventDefault();
        };
        b.ondrop = e => {
          e.preventDefault();
          const source = e.dataTransfer?.getData('application/x-harbor-item');
          if (source) place(source, source === this.selected ? this.rotated : !!me.packed?.find(p => p.id === source)?.rotated);
        };
        if (space === 'quick') b.insertAdjacentHTML('beforeend','<u>'+(cell+1)+'</u>');
        b.onclick = e => {
          if (item && e.ctrlKey) {
            const ok = space === 'quick' ? stow(me, items, item.id) :
              moveItem(me, items, item.id, { space: 'quick', cell: me.slots.indexOf(null) });
            return finish(ok, item.category === 'bulk' ? 'Bulk cargo stays in hand' : 'No free space');
          }
          if (item && (!selected || selected.id !== item.id && selected.kind !== item.kind)) {
            this.selected = item.id;
            this.rotated = entries[0]?.rotated ?? false;
            this.hint = '';
            this.draw();
          } else if (selected) {
            if (selected.id === id && this.rotated === (entries[0]?.rotated ?? false)) return finish(true,'');
            place(selected.id,this.rotated);
          }
        };
        board.append(b);
      }
      if (space !== 'holster') label.insertAdjacentHTML('beforeend','<small>'+used+' / '+cols*rows+'</small>');
    };
    const gear = el('.inv-gear');
    gear.innerHTML = '<h3>Mask</h3><div class="inv-mask"></div>';
    if (me.utilityBelt.mask || me.masked) this.pictures.portrait(el('.inv-mask'),true);
    grid(gear,'Holsters','holster');
    grid(el('.inv-pockets'), 'Pockets', 'pockets');
    grid(el('.inv-quick'), 'Quick Bar', 'quick');
    const bag = el('.inv-bag');
    if (me.backpack) grid(bag, 'Backpack', 'backpack');
    else bag.innerHTML = '<h3>Backpack</h3><div class="inv-empty">5 × 4 · Extra storage</div>';
    const pack = document.createElement('button');
    pack.className = 'inv-pack';
    pack.textContent = me.backpack ? '− Remove' : '+ Wear Backpack';
    pack.onclick = () => finish(togglePack(me), 'Empty the Backpack first');
    bag.append(pack);
    el('.inv-info b').textContent = this.hint || selected?.label || 'Select an item';
    el('.inv-info small').textContent = selected ? (isIllicit(selected.kind) ? '! ILLICIT  ·  ' : '') +
      (selected.category === 'bulk' ? 'Bulk' : footprint(selected,this.rotated).join(' × ')) : 'Drag to move  ·  ! Illicit goods';
    const drop = panel.querySelector<HTMLButtonElement>('.inv-info button')!;
    drop.hidden = !selected || !!me.vehicleId;
    drop.onclick = () => this.drop();
    this.root.replaceChildren(panel);
  }

  dispose() {
    this.pictures.dispose();
    this.root.remove();
  }
}
