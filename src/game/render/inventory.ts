import type { GameSimulation } from '../sim/simulation';
import { footprint, moveItem, spaces, stow, togglePack, type Space } from '../sim/inventory';
import { isIllicit } from '../modes/economy';
import { icon } from './itemScreenIcons';
import './inventory.css';

// Distinct silhouettes for inventory goods that have no shop tile.
const glyphs: Record<string, string> = {
  bat: 'M4 19 15 4Q18 0 21 3T20 8L6 21M3 18l4 4',
  lab_sample: 'M8 3h8M10 3v7L4 20q0 2 2 2h12q2 0 2-2l-6-10V3M7 15h10M10 18h2',
  street_package: 'M3 7h18v12H3zM3 7l9 7 9-7M3 19l6-7m6 0 6 7',
  cyber_stash: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  cash_dirty: 'M2 5h20v13H2zM9 11.5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M5 11h1m12 0h1',
  organ_cooler: 'M3 7h18v14H3zM8 7V3h8v4M9 14h6m-3-3v6',
  garbage_bag: 'M9 6 7 2h10l-2 4M8 7h8q10 14 1 14H7Q-2 21 8 7Z',
};

export class InventoryScreen {
  readonly root = document.createElement('section');
  private selected = '';
  private rotated = false;
  private hint = '';
  private signature = '';

  constructor(container: HTMLElement, private sim: GameSimulation, private close: () => void) {
    this.root.className = 'hh-inv';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Player inventory');
    container.append(this.root);
  }

  get open() { return !this.root.hidden; }

  toggle() {
    this.root.hidden = this.open;
    this.selected = this.hint = '';
    if (this.open) this.draw();
  }

  sync() {
    if (!this.open) return;
    const me = this.sim.getLocalAgent();
    if (!me.alive || me.health <= 0) return this.close();
    if (this.signature !== JSON.stringify([me.slots, me.packed, me.backpack, me.masked])) this.draw();
  }

  rotate() {
    if (!this.selected) return;
    this.rotated = !this.rotated;
    this.hint = '';
    this.draw();
  }

  private draw() {
    const me = this.sim.getLocalAgent(), items = this.sim.items;
    this.signature = JSON.stringify([me.slots, me.packed, me.backpack, me.masked]);
    const owned = (id: string) => items.find(i => i.id === id && i.holderId === me.id && !i.consumed);
    const selected = owned(this.selected);
    if (!selected) this.selected = '';
    const panel = document.createElement('div');
    panel.className = 'inv-shell';
    panel.innerHTML = `<header><b>INVENTORY</b><span>● LIVE</span><button>Tab ×</button></header>
      <main><div></div><div></div></main><footer><strong></strong><button>Drop</button></footer>
      <aside>Click to select &amp; place &nbsp; · &nbsp; R Rotate &nbsp; · &nbsp; Ctrl + click Quick transfer</aside>`;
    panel.querySelector('button')!.onclick = this.close;
    const [left,right] = panel.querySelectorAll<HTMLElement>('main > div');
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
      for (let cell = 0; cell < cols*rows; cell++) {
        const entries = me.packed?.filter(p => p.space === space && p.cell === cell) ?? [];
        const id = space === 'quick' ? me.slots[cell] : entries[0]?.id;
        const item = id && owned(id);
        const b = document.createElement('button');
        const [w,h] = item && space !== 'quick' && space !== 'holster' ? footprint(item, entries[0].rotated) : [1,1];
        b.style.gridArea = [Math.floor(cell/cols)+1, cell%cols+1, 'span '+h,'span '+w].join('/');
        b.setAttribute('aria-label', title + ' ' + (cell+1));
        if (item) {
          b.className = 'inv-filled' + (item.id === this.selected ? ' inv-picked' : '');
          b.title = item.label;
          b.setAttribute('aria-label', item.label);
          const glyph = glyphs[item.kind];
          const picture = glyph ? '<svg viewBox="0 0 24 24"><path d="' + glyph + '"/></svg>' : icon(item.kind);
          b.innerHTML = picture + (isIllicit(item.kind) ? '<em title="Illicit">!</em>' : '') +
            (entries.length > 1 ? '<small>×' + entries.length + '</small>' : '');
        }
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
            finish(moveItem(me, items, selected.id, { space, cell, rotated: this.rotated }), 'Doesn’t fit here');
          }
        };
        board.append(b);
      }
    };
    grid(left, 'Quick Bar', 'quick');
    grid(left, 'Pockets', 'pockets');
    const mask = document.createElement('div');
    mask.className = 'inv-mask';
    mask.innerHTML = icon('mask') + (me.masked ? 'Mask on' : me.utilityBelt.mask ? 'Mask ready' : 'No mask');
    left.append(mask);
    grid(right, 'Weapon holsters', 'holster');
    const pack = document.createElement('button');
    pack.className = 'inv-pack';
    pack.textContent = me.backpack ? 'Backpack   −   Remove' : '+   Wear Backpack';
    pack.onclick = () => finish(togglePack(me), 'Empty the Backpack first');
    right.append(pack);
    if (me.backpack) grid(right, 'Backpack', 'backpack');
    else right.insertAdjacentHTML('beforeend','<div class="inv-empty">5 × 4<br>Extra storage</div>');
    const info = panel.querySelector('strong')!;
    info.textContent = this.hint || (selected ? selected.label + '  ·  ' + (selected.category === 'bulk' ? 'Bulk' :
      footprint(selected,this.rotated).join(' × ')) : 'Select an item     ·     ! Illicit goods');
    const drop = panel.querySelector<HTMLButtonElement>('footer button')!;
    drop.disabled = !selected || !!me.vehicleId;
    drop.onclick = () => { this.sim.dropInventoryItem(this.selected); finish(true,''); };
    this.root.replaceChildren(panel);
  }
}
