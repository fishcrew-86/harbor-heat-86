import { CURFEW_BONUS, deliveryPay, inCurfew } from '../data/curfew';
import { FREIGHT_JOBS } from '../data/economyConfig';
import { offers, type Offer } from '../sim/storefront';
import { hirePrice, FLEET_ROUTES } from '../data/fleetConfig';
import type { FleetContract } from '../data/types';
import { ESSENTIALS, activeEssential, isEssential } from '../data/essentials';
import { type TaxiAction } from '../sim/taxi';
import './burnerPhone.css';
import { BurnerPhone } from './burnerPhone';
import { ITEM_TEMPLATES, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { REAL_ESTATE_TIERS } from '../data/economyConfig';
import { gunAmmoText, GUNS, isGun } from '../data/gunConfig';
import type {
  CityConfig,
  DebugAngleId,
  DebugTargetId,
  ItemEntity,
  UtilityToolId,
  PrinterStatus,
} from '../data/types';
import { STALL_SPEED } from '../sim/planePhysics';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { EXPOSURE_MAX, hiddenCashCap, equippedTools, hiddenCount, stashInTheOpen } from '../modes/economy';
import { formatTownClock, townHours, townWeekday } from '../sim/simClock';
import type { LockerAction, SimSnapshot } from '../sim/simulation';
import { Vector3, type Camera } from 'three';
import type { QualityPresetId } from './graphicsQuality';

export interface HudCallbacks {
  onToggleCamera: () => void;
  onProvokeChase: () => void;
  onSetDebugCamera: (target: DebugTargetId | null, angle: DebugAngleId) => void;
  onTaxi: (action: TaxiAction) => void;
  /** False when the contract wasn't taken yet */
  onAcceptFreight: (index?: number) => boolean;
  onCancelJob: (kind: 'freight' | 'smuggle') => void;
  onPhoneMap: (point?: { label: string; x: number; z: number }) => void;
  onKeyRack: (id: string) => void;
  onOrder: (product: string) => void;
  onPackLaptop: () => void;
  onRouteOrder: () => void;
  onLocker: (action: LockerAction, key?: string) => void;
  onBuyFront: (frontId: string) => void;
  onUpgradeEstate: () => void;
  onDispatch: (action: 'job' | 'pack') => void;
  onHireAiFleet: () => void;
  onAssignFleet: (slot: number, route: FleetContract['assignment']) => void;
  onRepairRespray: () => void;
  onEquipRamBumper: () => void;
  onPayDebt: () => void;
  onTakeStash: () => void;
  onTakeHidden: () => void;
  onStowHeldItem: () => void;
  onPlaceFromInventory: (invId: string) => void;
  onEssential: (action: string, id: string) => void;
  onSetQuality?: (id: QualityPresetId) => void;
}

/** Event-feed lines are shown for this long after they appear, fading out over the last EVENT_FADE_SEC. */
const EVENT_SHOW_SEC = 6;
const EVENT_FADE_SEC = 0.6;
/** How long a returning player sees the key-hint strip before it fades (#134) */
const HINT_SHOW_MS = 20_000;
/** How long the reason [U] did nothing stays up */
const NOTICE_MS = 4000;

/** Counts page loads (sessions) in localStorage; ?sessions=N overrides it for captures. */
function countSession(): number {
  const forced = Number(new URLSearchParams(globalThis.location?.search ?? '').get('sessions'));
  if (forced > 0) return forced;
  try {
    const n = (Number(localStorage.getItem('hh-sessions')) || 0) + 1;
    localStorage.setItem('hh-sessions', String(n));
    return n;
  } catch {
    return 1;
  }
}
/** Alert banners (bridge lockdown, raid) are short, centred and timed instead of sitting in the feed. */
const BANNER_SHOW_SEC = 4.5;
const BANNER_FADE_SEC = 0.8;
const isBannerEvent = (text: string): boolean => /^(BRIDGES LOCKED|RAID ON )/.test(text);
/** Player-facing route text: real arrow glyph instead of ASCII "->". */
const prettyRoute = (s: string): string => s.replace(/\s*->\s*/g, ' → ');

/** Heat pips ramp from amber to hot magenta-red so the level reads at a glance even when empty. */
const HEAT_RAMP = ['#ffd23f', '#ffa53a', '#ff7a3d', '#ff4a4a', '#ff1f6b'];
/** The work week is five rent days; naming them explains the old bare "1/5". */

/**
 * Sets an element's HTML only when it differs from what this helper last wrote there. The HUD rebuilds its
 * panels every frame; rewriting identical markup still throws away and re-creates the DOM nodes, which costs
 * style recalculation, layout and garbage on every frame.
 */
const lastHtml = new WeakMap<Element, string>();
function setHtml(el: Element, html: string): void {
  if (lastHtml.get(el) === html) return;
  lastHtml.set(el, html);
  el.innerHTML = html;
}

const SEG_RECTS: Record<string, [number, number, number, number]> = {
  a: [2.2, 0, 7.6, 2.2],
  b: [9.8, 2.2, 2.2, 6.8],
  c: [9.8, 11, 2.2, 6.8],
  d: [2.2, 17.8, 7.6, 2.2],
  e: [0, 11, 2.2, 6.8],
  f: [0, 2.2, 2.2, 6.8],
  g: [2.2, 8.9, 7.6, 2.2],
};
const SEG_ON: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', $: 'afgcd',
};

/**
 * Procedural 7-segment LED readout (inline SVG, no font assets): lit segments in currentColor,
 * unlit "ghost" segments faintly visible like a real VFD/LCD. Supports digits, ':', ',', '$', '-' and space.
 */
function sevenSeg(text: string, heightPx: number): string {
  const parts: string[] = [];
  let x = 0;
  for (const ch of text) {
    if (ch === ':') {
      parts.push(`<rect x="${x + 0.6}" y="5" width="2.2" height="2.2"/><rect x="${x + 0.6}" y="13" width="2.2" height="2.2"/>`);
      x += 4.6;
      continue;
    }
    if (ch === ',' || ch === '.') {
      parts.push(`<rect x="${x}" y="17.8" width="2.2" height="2.2"/>`);
      x += 3.6;
      continue;
    }
    if (ch === ' ') {
      x += 8;
      continue;
    }
    const on = SEG_ON[ch] ?? '';
    for (const seg of 'abcdefg') {
      const [rx, ry, rw, rh] = SEG_RECTS[seg];
      parts.push(`<rect x="${x + rx}" y="${ry}" width="${rw}" height="${rh}"${on.includes(seg) ? '' : ' class="off"'}/>`);
    }
    if (ch === '$') parts.push(`<rect x="${x + 5.3}" y="-1.6" width="1.4" height="23.2"/>`);
    x += 14.4;
  }
  const w = Math.max(1, x - 2.4);
  return `<svg class="sr-seg" viewBox="-1 -2 ${(w + 3).toFixed(1)} 24" height="${heightPx}" width="${(((w + 3) / 24) * heightPx).toFixed(1)}" aria-hidden="true"><g transform="skewX(-7) translate(1.5 0)">${parts.join('')}</g></svg>`;
}

/** Cash register style LED amount. */
const cashLed = (amount: string, heightPx: number): string => sevenSeg(amount, heightPx);

/** Compass shows the district's short name ("OUTSKIRTS SETTLEMENT & HIDEOUTS" -> "OUTSKIRTS SETTLEMENT") so it never clips. */
const shortDistrict = (name: string): string => (name.length > 22 && name.includes(' & ') ? name.split(' & ')[0] : name);

/** Utility-belt chips: a small procedural glyph + short name instead of a cryptic "✓ MASK · LOCKPICK" string. */
const BELT_ICONS: Record<UtilityToolId, { name: string; path: string }> = {
  mask: { name: 'MASK', path: 'M1 4 Q6 2 11 4 L10.4 7.6 Q8.5 9 6 7.2 Q3.5 9 1.6 7.6 Z M3 5.2 L5 5.6 L4.6 6.6 Z M9 5.2 L7 5.6 L7.4 6.6 Z' },
  rod: { name: 'ROD', path: 'M1 11 L8 1 L10 1 L10 9 L7 9 L7 7 L9 8 L9 2 L3 11 Z' },
  lockpick: { name: 'PICK', path: 'M1 9.5 L7.5 3 L8.5 4 L2 10.5 Z M7.5 3 L9.5 1 L11 2.5 L9 3.4 L8.5 4 Z' },
  keycard: { name: 'CARD', path: 'M1 2.5 H11 V9.5 H1 Z M2 4 H10 V5 H2 Z M2 7 H5 V8.2 H2 Z' },
  jammer: { name: 'JAM', path: 'M2 6 H10 V11 H2 Z M5.4 1 H6.6 V6 H5.4 Z M3.5 2.5 Q6 0.3 8.5 2.5 L8 3 Q6 1.4 4 3 Z' },
  drill: { name: 'DRILL', path: 'M1 3 H7 V7 H1 Z M3 7 H5 L5.6 11 H2.4 Z M7 4.2 H9 V5.8 H7 Z M9 4.6 H11.5 V5.4 H9 Z' },
};

/**
 * One channel per event: cargo pickups / trunk loads get a tag on the cargo itself and every cash payout gets the
 * big payout popup (render/feedbackFx.ts), and a job stage change flashes the objective card. Those lines stay in
 * the sim's event log but are not repeated in the feed.
 */
const FX_OWNED = /^(Picked up |Loaded .+ into .+ trunk|Unloaded .+ from trunk|Opened .+ trunk|Closed .+ trunk|FREIGHT PALLET LOADED!|PASSENGER ON BOARD!)|\+\$\d/;

/** Feed copy for heat events: the compass meter already shows the level, so keep only the reason. */
const feedText = (text: string): string | null => {
  if (/^HEAT \d\/5$/.test(text) || /^Heat cooling in Outskirts/.test(text)) return null;
  if (FX_OWNED.test(text)) return null;
  return text.replace(/^HEAT \d\/5\s+—\s+/, '');
};

const PRINTER_STATUS: Record<PrinterStatus, [string, string]> = {
  printing: ['PRINTING', 'sr-prn-on'],
  daily_max: ['DAILY MAX REACHED', 'sr-prn-wait'],
  full: ['FULL · COLLECT IT', 'sr-prn-wait'],
  no_power: ['NO POWER', 'sr-prn-off'],
};

/** Context prompt: "[E] Do thing · [U] Other" -> keycaps, matching the bottom hint strip. */
const promptHtml = (text: string): string =>
  '<span class="sr-prompt-row">' + esc(text).replace(/\[([A-Z0-9])\]\s*/g, '<kbd>$1</kbd>')
    .split(/\s+·\s+(?![^()]*\))/) // a "·" inside brackets belongs to its part
    .map((part) => `<span class="sr-prompt-part">${part}</span>`).join('') + '</span>';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export class GameHUD {
  /** Cash already credited but not shown yet (the payout bills are still flying in); set each frame by the renderer. */
  private walletKey = '';
  /** While set, the prompt says why [U] did nothing, instead of the usual hint */
  private noticeUntil = 0;
  /** A mouse button is down on the Hideout menu: rebuilding it now would lose the click */
  private hideoutPressed = false;
  private walletOpenUntil = 0;
  public cashDisplayHold = { clean: 0, dirty: 0 };
  /** Set per frame by the game: a delivery is winding down (unloading, then paid), so the job card holds it. */
  public deliveryBeat: 'unloading' | 'delivered' | null = null;
  public readonly root: HTMLDivElement;
  private city: CityConfig;
  private callbacks: HudCallbacks;
  private compassBar: HTMLDivElement;
  private compassAlerts: HTMLDivElement;
  private bannerEl: HTMLDivElement;
  private edgeArrow: HTMLDivElement;
  private bannerSig = '';
  private readonly projVec = new Vector3();
  private lastPinnedKey = '';
  private pinPulseUntil = 0;
  private wasPinInView = false;
  private topLeft: HTMLDivElement;
  private topRight: HTMLDivElement;
  private bottomLeft: HTMLDivElement;
  private bottomRight: HTMLDivElement;
  private promptEl: HTMLDivElement;
  private printerCardEl = document.createElement('div');
  private keyHints: HTMLDivElement;
  private helpModal: HTMLDivElement;
  public readonly phone: BurnerPhone;
  private phoneModal: HTMLDivElement;
  private hideoutModal: HTMLDivElement;
  private debugBar: HTMLDivElement;

  public phoneOpen = false;
  public hideoutOpen = false;
  private helpVisible = false;
  private debugVisible = false;
  private qualityTag = 'AUTO';
  private lastFps = 0;
  private gfxMetaEl: HTMLSpanElement | null = null;
  private latestSnap: SimSnapshot | null = null;
  private lastModalSig = '';
  private objSig = '';
  private lastHeat = -1;
  private heatFlashUntil = 0;
  /** COOLING explainer under the compass, shown for a moment each time the label swaps to COOLING (#134) */
  private wasCooling = false;
  private coolingNoteUntil = 0;

  constructor(container: HTMLElement, city: CityConfig, callbacks: HudCallbacks, showDebugButtons = false) {
    this.city = city;
    this.callbacks = callbacks;
    this.injectStyles();

    this.root = document.createElement('div');
    this.root.className = 'sr-hud';
    container.appendChild(this.root);

    // Top-Center: Subtle Sightline Compass Bar (NO corner GPS minimap!)
    this.compassBar = document.createElement('div');
    this.compassBar.className = 'sr-compass';
    this.root.appendChild(this.compassBar);
    // MASKED / BUSTED tags sit under the bar so the bar itself never changes width
    this.compassAlerts = document.createElement('div');
    this.compassAlerts.className = 'sr-compass-alerts';
    this.root.appendChild(this.compassAlerts);
    // Timed alert banner (bridge lockdown / raid) under the compass
    this.bannerEl = document.createElement('div');
    this.bannerEl.className = 'sr-banner';
    this.root.appendChild(this.bannerEl);
    // Screen-edge arrow pointing at an off-screen objective (positioned by updateObjectiveMarker)
    this.edgeArrow = document.createElement('div');
    this.edgeArrow.className = 'sr-edge';
    this.edgeArrow.style.display = 'none';
    this.root.appendChild(this.edgeArrow);

    // Top-Left: Current Objective card (freight / raid / waypoint) + fading Event Feed
    this.topLeft = document.createElement('div');
    this.topLeft.className = 'sr-top-left';
    const briefBox = document.createElement('div');
    briefBox.className = 'sr-brief';
    briefBox.id = 'sr-brief';
    this.topLeft.appendChild(briefBox);
    const logBox = document.createElement('div');
    logBox.className = 'sr-log';
    logBox.id = 'sr-log';
    this.topLeft.appendChild(logBox);
    this.root.appendChild(this.topLeft);

    // Top-Right: Clean/Dirty Cash Ledger, Day/Rent, Room Sync Pill, Clean Diegetic Shortcuts
    this.topRight = document.createElement('div');
    this.topRight.className = 'sr-panel sr-top-right';
    this.topRight.innerHTML = `
      <div class="sr-top-meta" id="sr-top-meta"></div>
      <div class="sr-funds" id="sr-funds"></div>
    `;
    this.root.appendChild(this.topRight);

    // Bottom-Center: keyboard hint strip (keycaps read as hints, not buttons)
    this.keyHints = document.createElement('div');
    this.keyHints.className = 'sr-keyhints';
    this.keyHints.innerHTML = `
      <span class="sr-hint"><kbd>P</kbd>Phone</span>
      <span class="sr-hint"><kbd>M</kbd>Map</span>
      <span class="sr-hint"><kbd>U</kbd>Hideout</span>
      <span class="sr-hint sr-hint-help"><kbd>H</kbd>Controls</span>
      ${showDebugButtons ? '<button class="sr-btn sr-btn-sm" id="sr-chase-btn">CHASE</button><button class="sr-btn sr-btn-sm" id="sr-dbg-btn">4-ANGLE [V]</button>' : ''}
    `;
    this.root.appendChild(this.keyHints);
    // First session: the hint strip stays. Returning players see it for a moment, then it shrinks to a small [H] Controls
    // keycap, which lists every key, and the strip comes back while the controls card is open (#134). ?sessions=N (captures) overrides the
    // count and shows the settled state at once.
    const forcedSessions = new URLSearchParams(globalThis.location?.search ?? '').has('sessions');
    if (countSession() > 1) setTimeout(() => this.keyHints.classList.add('sr-keyhints-faded'), forcedSessions ? 0 : HINT_SHOW_MS);
    this.keyHints.querySelector('#sr-chase-btn')?.addEventListener('click', callbacks.onProvokeChase);
    this.keyHints.querySelector('#sr-dbg-btn')?.addEventListener('click', () => this.toggleDebugBar());

    // Center-bottom contextual prompt
    this.promptEl = document.createElement('div');
    this.promptEl.className = 'sr-prompt';
    this.printerCardEl.className = 'sr-printer-card';
    this.root.append(this.promptEl, this.printerCardEl);

    // Bottom-Left: 3 Physical Hand Slots + Utility Belt
    this.bottomLeft = document.createElement('div');
    this.bottomLeft.className = 'sr-panel sr-bottom-left';
    this.root.appendChild(this.bottomLeft);

    // Bottom-Right: Speedometer / Vehicle Class / Trunk / Chassis
    this.bottomRight = document.createElement('div');
    this.bottomRight.className = 'sr-panel sr-bottom-right';
    this.root.appendChild(this.bottomRight);

    // === 1980s BRICK PHONE [P] ===
    this.phoneModal = document.createElement('div');
    this.phoneModal.className = 'sr-modal sr-phone-modal';
    this.phone = new BurnerPhone(this.phoneModal, city, callbacks, () => this.togglePhone(false));
    this.phoneModal.style.display = 'none';
    this.root.appendChild(this.phoneModal);

    // === HIDEOUT / RACKS / FRONTS / FREIGHT TERMINAL [U] ===
    this.hideoutModal = document.createElement('div');
    this.hideoutModal.className = 'sr-modal sr-hq-modal';
    this.hideoutModal.style.display = 'none';
    this.hideoutModal.addEventListener('pointerdown', () => {
      this.hideoutPressed = true;
      const release = () => {
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
        setTimeout(() => { this.hideoutPressed = false; }); // the click itself comes right after pointerup
      };
      window.addEventListener('pointerup', release);
      window.addEventListener('pointercancel', release);
    });
    this.root.appendChild(this.hideoutModal);

    // === 4-ANGLE VERIFICATION BAR (Hidden until [V] or ?debug=1) ===
    this.debugBar = document.createElement('div');
    this.debugBar.className = 'sr-debug-bar';
    this.debugBar.style.display = 'none';
    const targets: DebugTargetId[] = ['car', 'exit_bridges', 'canal_stunt', 'outskirts_bays', 'garage_bridge', 'plaza_ramp', 'rooftop_ramp', 'city'];
    const angles: DebugAngleId[] = ['approach', 'side', 'ground', 'overview'];
    let selectedTarget: DebugTargetId = 'exit_bridges';

    const label = document.createElement('span');
    label.textContent = 'VERIFY CAM:';
    label.className = 'sr-dbg-label';
    this.debugBar.appendChild(label);
    const targetSelect = document.createElement('select');
    targetSelect.className = 'sr-select';
    for (const t of targets) {
      const opt = document.createElement('option');
      opt.value = t;
      opt.textContent = t.toUpperCase();
      if (t === selectedTarget) opt.selected = true;
      targetSelect.appendChild(opt);
    }
    targetSelect.onchange = () => {
      selectedTarget = targetSelect.value as DebugTargetId;
      callbacks.onSetDebugCamera(selectedTarget, 'approach');
    };
    this.debugBar.appendChild(targetSelect);
    for (const a of angles) {
      const b = document.createElement('button');
      b.className = 'sr-btn sr-btn-sm';
      b.textContent = a.toUpperCase();
      b.onclick = () => callbacks.onSetDebugCamera(selectedTarget, a);
      this.debugBar.appendChild(b);
    }
    const exitBtn = document.createElement('button');
    exitBtn.className = 'sr-btn sr-btn-sm sr-btn-gold';
    exitBtn.textContent = 'LIVE CAM';
    exitBtn.onclick = () => callbacks.onSetDebugCamera(null, 'approach');
    this.debugBar.appendChild(exitBtn);
    this.root.appendChild(this.debugBar);

    // === CONTROLS HELP [H] ===
    this.helpModal = document.createElement('div');
    this.helpModal.className = 'sr-modal sr-help';
    this.helpModal.style.display = 'none';
    this.helpModal.innerHTML = `
      <div class="sr-modal-head"><span>HARBOR HEAT '86 // FIELD MANUAL</span><button class="sr-btn sr-btn-sm" id="sr-help-close">CLOSE [H]</button></div>
      <div class="sr-help-gfx">
        <span class="sr-help-gfx-lbl">GRAPHICS</span>
        <div class="sr-help-gfx-btns">
          <button class="sr-btn sr-btn-sm" data-quality="low">LOW</button>
          <button class="sr-btn sr-btn-sm" data-quality="medium">MEDIUM</button>
          <button class="sr-btn sr-btn-sm" data-quality="high">HIGH</button>
        </div>
        <span class="sr-help-gfx-meta" id="sr-help-gfx-meta">-- FPS · AUTO</span>
      </div>
      <div class="sr-help-grid">
        <div><b>W / S / A / D</b></div><div>Drive / Steer · On foot: Walk + Strafe, Mouse to look (click the game once to capture the mouse, on foot and driving; Esc to release)</div>
        <div><b>ALT (hold)</b></div><div>Driving: look around with the mouse; let go and the camera swings back behind the car</div>
        <div><b>F11</b></div><div>Full screen: keeps browser shortcuts (Ctrl+W, Alt, Tab) out of the game. Hold Esc to leave</div>
        <div><b>SPACE / SHIFT</b></div><div>Handbrake Drift (Shift does nothing in a car) · On foot: Jump / Sprint</div>
        <div><b>Left / Right Mouse</b></div><div>On foot: Fire the gun in hand, hold for automatics (draws it from another slot) / Hold to Aim over the shoulder</div>
        <div><b>R / Q</b></div><div>On foot with a gun: Reload / Fit or remove its suppressor</div>
                <div><b>E</b></div><div>Interact: Enter / Exit Vehicle, Rear Trunk, Pick Up, Heist, Chop Shop, Recycling, Money Printers (hold to pick up), Hideout Cash Drop, Fence</div>
        <div><b>G</b></div><div>Drop / Toss held item</div>
        <div><b>T</b></div><div>Hand Off held item to a nearby driver</div>
        <div><b>X</b></div><div>Mask up for weapons and heists. Remove inside your hideout.</div>
        <div><b>P / M / U</b></div><div>Burner Phone [P] · GPS World Map [M] · Hideout Terminal [U]</div>
        <div><b>1 / 2 / 3 · C / R</b></div><div>Switch Hand Slots · Camera Mode · Recover (when Heat = 0)</div>
      </div>
      <div class="sr-help-tip">TIP: Cross any GREEN-gantry City Exit Bridge back into Outskirts to clear Heat, or launch a fast Coupe off the Secret Canal Stunt Crossing (East Waterfront)!</div>
    `;
    this.root.appendChild(this.helpModal);
    this.helpModal.querySelector('#sr-help-close')?.addEventListener('click', () => this.toggleHelp());
    this.gfxMetaEl = this.helpModal.querySelector('#sr-help-gfx-meta');
    this.helpModal.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.quality as QualityPresetId | undefined;
        if (id) callbacks.onSetQuality?.(id);
      });
    });
  }

  public setGraphicsQuality(id: QualityPresetId, tag?: string): void {
    if (tag) this.qualityTag = tag;
    this.helpModal.querySelectorAll<HTMLButtonElement>('[data-quality]').forEach((btn) => {
      btn.classList.toggle('sr-btn-active', btn.dataset.quality === id);
    });
    this.refreshGfxMeta(true);
  }

  public setFps(fps: number): void {
    if (fps === this.lastFps) return;
    this.lastFps = fps;
    if (this.helpVisible) this.refreshGfxMeta(false);
  }

  private refreshGfxMeta(force: boolean): void {
    if (!this.gfxMetaEl || (!force && !this.helpVisible)) return;
    const fpsText = this.lastFps > 0 ? `${this.lastFps} FPS` : '-- FPS';
    this.gfxMetaEl.textContent = `${fpsText} · ${this.qualityTag}`;
  }

  public isAnyModalBlockingPointer(): boolean {
    return this.phoneOpen || this.hideoutOpen || this.helpVisible;
  }

  public setVisible(visible: boolean): void {
    this.root.style.display = visible ? 'block' : 'none';
  }

  public isHelpOpen(): boolean {
    return this.helpVisible;
  }

  public isDebugBarOpen(): boolean {
    return this.debugVisible;
  }

  public toggleHelp(force?: boolean): void {
    this.helpVisible = force ?? !this.helpVisible;
    if (this.helpVisible) {
      this.togglePhone(false);
      this.toggleHideout(false);
    }
    this.helpModal.style.display = this.helpVisible ? 'block' : 'none';
    this.keyHints.classList.toggle('sr-keyhints-help', this.helpVisible);
    if (this.helpVisible) this.refreshGfxMeta(true);
  }

  public toggleDebugBar(): void {
    this.debugVisible = !this.debugVisible;
    this.debugBar.style.display = this.debugVisible ? 'flex' : 'none';
    if (!this.debugVisible) this.callbacks.onSetDebugCamera(null, 'approach'); // never leave the player on a fixed camera
  }

  public togglePhone(force?: boolean): void {
    this.phoneOpen = force !== undefined ? force : !this.phoneOpen;
    if (this.phoneOpen) {
      this.toggleHelp(false);
      this.hideoutOpen = false;
      this.hideoutModal.style.display = 'none';
    }
    this.phoneModal.style.display = this.phoneOpen ? 'block' : 'none';
    if (this.phoneOpen && this.latestSnap) this.phone.open(this.latestSnap);
  }

  public toggleHideout(force?: boolean): void {
    const next = force !== undefined ? force : !this.hideoutOpen;
    // Restrict Hideout Terminal [U] to Outskirts Settlement (keeps bridge extraction meaningful!)
    if (next && this.latestSnap && !this.latestSnap.inOutskirts) {
      this.noticeUntil = performance.now() + NOTICE_MS;
      return;
    }
    this.hideoutOpen = next;
    if (this.hideoutOpen) {
      this.toggleHelp(false);
      this.phoneOpen = false;
      this.phoneModal.style.display = 'none';
    }
    this.hideoutModal.style.display = this.hideoutOpen ? 'block' : 'none';
    if (this.hideoutOpen && this.latestSnap) this.renderHideoutModal(this.latestSnap);
  }



  private keyPanel({ keyRack, career }: SimSnapshot) {
    if (!keyRack.inside) return '';
    const title = '<div class="sr-hq-sec">KEY RACK · ROAD VEHICLES</div>';
    if (!keyRack.placed) return title + '<button class="sr-btn sr-btn-sm" data-place-inv="keys">Place starter Key Rack · Free</button>';
    if (!keyRack.near) return title + 'Move within 3 m to manage vehicles.';
    const rows = keyRack.cars.map(car => {
      const action = car.impounded ? 'Impounded' : car.stored ? 'Take key' :
        car.tow ? 'Tow · leave cargo' : 'Hang key';
      const cost = car.fee ? ` · ${car.repair ? 'repair included · ' : ''}$${car.fee} Clean` : '';
      const status = car.id === career.roadKey ? 'KEY IN HAND' : car.stored ? 'STORED' : 'OUT';
      return `<div class="sr-action-row"><b>${esc(car.label)} · ${status}</b>
        <button class="sr-btn sr-btn-sm" data-road-key="${esc(car.id)}" ${car.impounded ? 'disabled' : ''}>${action}${cost}</button></div>`;
    });
    return `<section class="sr-locker sr-key-rack">${title}${rows.join('')}<button class="sr-btn sr-btn-sm" data-road-key="pack">Pack Key Rack</button></section>`;
  }

  private storeTab: Offer['tab'] = 'Tools';

  private storefront(snap: SimSnapshot): string {
    const { laptop, career: c, localAgent: me } = snap;
    const order = c.order;
    const eta = order?.remaining ? `Inbound · ${Math.ceil(order.remaining)}s` : 'Ready for pickup';
    const status = order ? `<div class="sr-action-row"><button class="sr-btn sr-btn-sm" data-route-order>
      ${esc(order.label)} · ${order.carrier ? 'Return home' : eta + ' · Chrome Alley'} · PIN GPS</button></div>` : '';
    if (!laptop.near) return status + `<div class="sr-hq-sec">${laptop.placed ? 'Use [U] beside your laptop to order gear' : 'Place your laptop desk from inventory to order gear'}</div>`;
    const held = snap.items.filter(i => !i.consumed && me.slots.includes(i.id));
    const tabs = ['Tools', 'Weapons', 'Hideout'].map(t =>
      `<button class="sr-btn sr-btn-sm ${t === this.storeTab ? 'sr-btn-active' : ''}" data-shop-tab="${t}">${t}</button>`);
    const rows = offers(c, held, !!snap.locker.placed).filter(o => o.tab === this.storeTab).map(o =>
      `<button class="sr-btn sr-btn-sm" style="display:flex;width:100%;justify-content:space-between;gap:12px;text-align:left" data-sku="${o.product}" ${order || o.blocked ? 'disabled' : ''}>
        <span>${esc(o.label)} · ${o.bulky ? 'VAN' : 'HAND'} · ${o.illicit ? 'ILLICIT' : 'LEGAL'}</span>
        <b>${o.blocked ?? `$${o.price.toLocaleString()} ${o.dirty ? 'DIRTY' : 'CLEAN'}`}</b></button>`);
    return `<section style="border:1px solid #40897c;background:#0b2126;padding:12px;color:#88ffcf">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <strong>DARKWEB STOREFRONT</strong><button class="sr-btn sr-btn-sm" data-pack-desk>Pack desk</button>
      </div>
      <p style="font-size:12px">Chrome Alley · 15s delivery · One order at a time. Police can seize illicit parcels.</p>
      ${status}<div class="sr-action-row">${tabs.join('')}</div>
      <div style="display:grid;gap:4px;margin-top:8px">${rows.join('')}</div>
    </section>`;
  }

  private lockerPanel({ career: c, locker, localAgent: me, items }: SimSnapshot): string {
    if (!locker.inside) return '';
    const button = (action: LockerAction, label: string, key = '') =>
      `<button class="sr-btn sr-btn-sm" data-locker="${action}" data-key="${esc(key)}">${esc(label)}</button>`;
    const packed = c.placeableInventory.find(i => i.kind === 'tool_locker');
    const header = '<div class="sr-hq-sec">TOOL LOCKER · BELT ' + equippedTools(me.utilityBelt).length + '/3</div>';
    if (!locker.placed) return header + (packed
      ? `<button class="sr-btn sr-btn-sm" data-place-inv="${esc(packed.id)}">Place Tool Locker</button>`
      : 'Order at the laptop.')
      + (c.storedGear.length ? ' · Place to recover stored gear' : '');
    if (!locker.near) return header + 'Move within 3 m to change gear.';
    const rows = c.storedGear.map((g, i) => {
      const label = 'tool' in g ? UTILITY_TOOL_SHOP[g.tool].label : GUNS[g.gun.kind].shortLabel;
      return `<div class="sr-gear-row"><span>${g.hidden ? 'SAFE' : 'LOCKER'} · ${label}</span>
        ${button('take', 'Take', String(i))}${button('protect', g.hidden ? 'To locker' : 'Hide in safe', String(i))}</div>`;
    });
    const store = equippedTools(me.utilityBelt).map(t => button('store', 'Store ' + UTILITY_TOOL_SHOP[t].label, t));
    for (const i of items) if (me.slots.includes(i.id) && isGun(i.kind)) store.push(button('store', 'Store ' + GUNS[i.kind].shortLabel, i.id));
    return `<section class="sr-locker">${header}<div class="sr-action-row">${store.join('')}</div>
      ${rows.join('')}<div class="sr-gear-row"><span>Hide contraband in the safe to protect it from raids.</span>${button('pack', 'Pack empty locker')}</div></section>`;
  }

  private renderHideoutModal(snap: SimSnapshot): void {
    const c = snap.career;
    const estate = REAL_ESTATE_TIERS[c.realEstateTier];
    const nextEstate = c.realEstateTier < 3 ? REAL_ESTATE_TIERS[(c.realEstateTier + 1) as 2 | 3] : null;

    const bed = activeEssential(c, true);
    const stash = activeEssential(c, false);
    const button = (action: string, label: string, id = '') =>
      `<button class="sr-btn sr-btn-sm" data-essential="${action}" data-unit="${esc(id)}">${esc(label)}</button>`;
    const frontsHtml = this.city.frontBusinesses
      .map((fb) => {
        const owned = c.ownedFrontIds.includes(fb.id);
        return `<button class="sr-btn sr-btn-sm ${owned ? 'sr-btn-active' : ''}" data-front="${fb.id}">${fb.name} ${owned ? `OWNED · ${Math.round(fb.launderRate * 100)}% BACK · RAID RISK ${Math.round(fb.raidRiskPerDrop * 100)}%` : `${Math.round(fb.launderRate * 100)}% BACK · RAID RISK ${Math.round(fb.raidRiskPerDrop * 100)}% · $${fb.costClean.toLocaleString()} CLEAN${c.ownedFrontIds.length === 0 ? ` or $${(fb.costClean * 3).toLocaleString()} DIRTY (3x, first front)` : ''}`}</button>`;
      })
      .join('');

    this.hideoutModal.innerHTML = `
      <div class="sr-modal-head"><span>OUTSKIRTS HIDEOUT TERMINAL — BAY ${c.bayIndex} (${estate.name})</span><button class="sr-btn sr-btn-sm" id="sr-hq-close">CLOSE [U]</button></div>
      <div class="sr-hq-stats">
        <span>WALLET: <b style="color:#34d399">$${c.cleanCash.toLocaleString()}</b> · BANK: <b style="color:#34d399">$${c.bankCash.toLocaleString()}</b></span>
        <span>DIRTY: <b style="color:#f5b700">$${c.dirtyCash.toLocaleString()}</b> · STASH: <b style="color:#f5b700">$${c.hideoutDirtyCash.toLocaleString()}</b></span>
        <span>DEBT: <b style="color:#f87171">$${c.loanSharkDebt.toLocaleString()}</b></span>
        <span>POWER: <b>${c.powerUsed}/${c.powerCapacity}</b></span>
        <span>AI FLEET: <b>${c.aiFleetCount}/${estate.maxAiFleet}</b></span>
      </div>

      ${snap.dispatch.near ? `<section class="sr-locker sr-dispatch">
      <div class="sr-hq-sec">FREIGHT DISPATCH · CLEAN CASH TO BANK</div>
      <div style="font-size:12px;line-height:1.6;color:#dad4ea">
        ${Object.values(FLEET_ROUTES).map(r => `${r.name} · $${r.gross} less $${r.upkeep} upkeep · ${r.theft * 100}% theft`).join('<br>')}<br>
        6% breakdown · $250 repair. Heat raises inspection delays. Orders change at the yard.
      </div>
      <div class="sr-action-row"><button class="sr-btn sr-btn-sm" id="sr-hq-fleet">Hire Fleet Van ($${hirePrice(c.aiFleetCount).toLocaleString()}C)</button></div>
      ${snap.fleetRuns.map(r => `<div class="sr-action-row">
        <b>#${r.slot} · ${r.status} · Next ${r.contract.assignment === 'park' ? 'Park' : FLEET_ROUTES[r.contract.assignment].name} · ${r.contract.deliveries} loads · $${r.contract.earnings.toLocaleString()} net${r.contract.expenses ? ` · $${r.contract.expenses} due` : ''}</b>
        ${(['east','pier','park'] as const).map(route => `<button class="sr-btn sr-btn-sm ${r.contract.assignment === route ? 'sr-btn-active' : ''}" data-fleet="${r.slot}" data-route="${route}">${route === 'park' ? 'Park' : FLEET_ROUTES[route].name}</button>`).join('')}
      </div>`).join('')}


        <div class="sr-hq-sec">JOB BOARD · ${c.clockPausedInOutskirts ? 'VANS PAUSED IN OUTSKIRTS' : 'LIVE GPS'}</div>
        <button class="sr-btn sr-btn-sm" id="sr-hq-job">Drive ${esc(snap.nextContract.title)} · $${snap.nextContract.payoutClean.toLocaleString()}</button>
        <button class="sr-btn sr-btn-sm" id="sr-pack-screen">Pack screen</button>
      </section>` : ''}
      ${this.keyPanel(snap)}
      ${this.storefront(snap)}
      ${this.lockerPanel(snap)}
      <div class="sr-hq-sec">HIDDEN STORAGE · A POLICE RAID WON'T FIND WHAT'S HIDDEN</div>
      <div class="sr-hq-stats">
        <span>CASH HIDDEN: <b style="color:#f5b700">$${c.safeDirtyCash.toLocaleString()} / $${hiddenCashCap(c).toLocaleString()}</b></span>
        ${stashInTheOpen(c, this.city) > 0 ? `<span>IN THE OPEN: <b style="color:#f87171">$${stashInTheOpen(c, this.city).toLocaleString()}</b></span>` : ''}
        <span>ITEMS: <b>${hiddenCount(c)}/${snap.locker.capacity}</b>${c.hiddenItems.length > 0 ? ` · ${c.hiddenItems.map((h) => ITEM_TEMPLATES[h.kind]?.shortLabel ?? h.kind).join(', ')}` : hiddenCount(c) ? ' · Gear in safe' : ' · [E] with a crate or duffel in hand to hide it'}</span>
      </div>
      ${c.hiddenItems.length > 0 ? `<div class="sr-action-row"><button class="sr-btn sr-btn-sm" id="sr-hq-hidden">Take out the ${ITEM_TEMPLATES[c.hiddenItems[c.hiddenItems.length - 1].kind]?.shortLabel ?? 'item'}</button></div>` : ''}

      <div class="sr-hq-sec">CHROME ALLEY FRONTS · LAUNDER IN PERSON AT THE COUNTER ($10,000 A DAY EACH)</div>
      <div class="sr-action-row">${frontsHtml}
      </div>

      <div class="sr-hq-sec">MOTOR TOWN FREIGHT EMPIRE, FLEET &amp; REAL ESTATE</div>
      <div class="sr-action-row">

        <button class="sr-btn sr-btn-sm" id="sr-hq-respray">Repair &amp; Respray (up to $800C)</button>
        <button class="sr-btn sr-btn-sm" id="sr-hq-bumper">Van Ram Bumper ($2,500C)</button>
        ${nextEstate ? `<button class="sr-btn sr-btn-sm sr-btn-gold" id="sr-hq-estate">Upgrade -> ${nextEstate.name} ($${nextEstate.costClean.toLocaleString()}C)</button>` : ''}
        ${c.loanSharkDebt > 0 ? `<button class="sr-btn sr-btn-sm sr-btn-gold" id="sr-hq-debt">Pay Loan Shark Debt ($${c.loanSharkDebt.toLocaleString()}C)</button>` : ''}
        <button class="sr-btn sr-btn-sm" id="sr-hq-stow">Stow Held Item -&gt; Placeable Inventory</button>
      </div>
      <div class="sr-hq-section">
        <div class="sr-hq-title">HOME · USE BESIDE EACH ITEM</div>
        <div class="sr-action-row">
          ${bed ? button('sleep', 'Rest 3s · 120 HP for 10 min') + button('pack', 'Pack bed', bed.id) : 'Place a bed to rest'}
          ${stash && isEssential(stash.kind) ? `<button class="sr-btn sr-btn-sm" id="sr-hq-stash">Take $${c.hideoutDirtyCash.toLocaleString()} · [E] deposit up to $${ESSENTIALS[stash.kind].capacity.toLocaleString()}</button>` + button('pack', 'Pack stash', stash.id) : 'Place a stash for Dirty Cash'}
          ${button('hide', 'Put Dirty Cash in Hidden Safe')}${button('recover', 'Take from Hidden Safe')}
        </div>
      </div>
      <div class="sr-hq-section">
        <div class="sr-hq-title">PLACEABLE INVENTORY (${c.placeableInventory.length}) · [B] PLACEMENT MODE</div>
        ${
          c.placeableInventory.length === 0
            ? '<div style="font-size:11px;opacity:.7;padding:4px 0">No unplaced items stored. Hold an item inside your Hideout and click Stow above, or press [B] to place from hands.</div>'
            : `<div class="sr-action-row">${c.placeableInventory
                .map((it) => {
                  const lbl = ITEM_TEMPLATES[it.kind]?.shortLabel ?? it.kind;
                  return `<button class="sr-btn sr-btn-sm" data-place-inv="${esc(it.id)}">Place ${esc(lbl)}</button>` + (isEssential(it.kind) && it.value ? button('sell', `Sell ${lbl} · $${Math.floor(it.value / 2)}C`, it.id) : '');
                })
                .join('')}</div>`
        }
      </div>
    `;

    this.hideoutModal.querySelectorAll<HTMLElement>('[data-shop-tab]').forEach(el => {
      el.onclick = () => {
        this.storeTab = el.dataset.shopTab as Offer['tab'];
        this.renderHideoutModal(snap);
      };
    });
    this.hideoutModal.querySelectorAll<HTMLElement>('[data-sku]').forEach(el => {
      el.onclick = () => this.callbacks.onOrder(el.dataset.sku!);
    });
    this.hideoutModal.querySelector('[data-route-order]')?.addEventListener('click', this.callbacks.onRouteOrder);
    this.hideoutModal.querySelector('[data-pack-desk]')?.addEventListener('click', this.callbacks.onPackLaptop);
    this.hideoutModal.querySelectorAll<HTMLButtonElement>('[data-locker]').forEach(el => {
      el.onclick = () => this.callbacks.onLocker(el.dataset.locker as LockerAction, el.dataset.key);
    });
    this.hideoutModal.querySelector('#sr-hq-close')?.addEventListener('click', () => this.toggleHideout(false));
    this.hideoutModal.querySelectorAll('[data-front]').forEach((el) => {
      el.addEventListener('click', () => { this.callbacks.onBuyFront(el.getAttribute('data-front')!); });
    });
    this.hideoutModal.querySelector('#sr-pack-screen')?.addEventListener('click', () => this.callbacks.onDispatch('pack'));
    this.hideoutModal.querySelector('#sr-hq-job')?.addEventListener('click', () => { this.callbacks.onDispatch('job'); this.toggleHideout(false); });
    this.hideoutModal.querySelectorAll<HTMLElement>('[data-fleet]').forEach(el => {
      el.onclick = () => this.callbacks.onAssignFleet(Number(el.dataset.fleet), el.dataset.route as FleetContract['assignment']);
    });
    this.hideoutModal.querySelector('#sr-hq-fleet')?.addEventListener('click', this.callbacks.onHireAiFleet);
    this.hideoutModal.querySelector('#sr-hq-respray')?.addEventListener('click', this.callbacks.onRepairRespray);
    this.hideoutModal.querySelector('#sr-hq-bumper')?.addEventListener('click', this.callbacks.onEquipRamBumper);
    this.hideoutModal.querySelector('#sr-hq-estate')?.addEventListener('click', this.callbacks.onUpgradeEstate);
    this.hideoutModal.querySelector('#sr-hq-debt')?.addEventListener('click', this.callbacks.onPayDebt);
    this.hideoutModal.querySelector('#sr-hq-stash')?.addEventListener('click', this.callbacks.onTakeStash);
    this.hideoutModal.querySelector('#sr-hq-hidden')?.addEventListener('click', this.callbacks.onTakeHidden);
    this.hideoutModal.querySelector('#sr-hq-stow')?.addEventListener('click', this.callbacks.onStowHeldItem);
    this.hideoutModal.querySelectorAll<HTMLButtonElement>('[data-road-key]').forEach(el => {
      el.onclick = () => this.callbacks.onKeyRack(el.dataset.roadKey!);
    });
    this.hideoutModal.querySelectorAll('[data-place-inv]').forEach((el) => {
      el.addEventListener('click', () => {
        this.callbacks.onPlaceFromInventory(el.getAttribute('data-place-inv')!);
        this.toggleHideout(false);
      });
    });
    this.hideoutModal.querySelectorAll<HTMLElement>('[data-essential]').forEach(el => {
      el.onclick = () => {
        this.callbacks.onEssential(el.dataset.essential!, el.dataset.unit!);
        if (el.dataset.essential === 'sleep') this.toggleHideout(false);
      };
    });
  }

  public update(snap: SimSnapshot): void {
    this.latestSnap = snap;

    // Top Compass Bar: fixed width. Row 1 = heading, district, heat ramp, zone; row 2 = heading tape with objective tick.
    const deg = ((Math.atan2(Math.sin(snap.localAgent.yaw), -Math.cos(snap.localAgent.yaw)) * 180) / Math.PI + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const cardinal = dirs[Math.round(deg / 45) % 8];
    const heat = snap.career.heat;
    const heatPips = HEAT_RAMP.map((c, i) => `<span class="sr-heat-pip ${i < heat ? 'sr-heat-on' : ''}" style="--pip:${c}"></span>`).join('');
    // One heat readout (here). It blinks for a moment when the level changes; in the Safe Zone it reads COOLING.
    const now = performance.now();
    if (this.lastHeat >= 0 && heat !== this.lastHeat) this.heatFlashUntil = now + 1600;
    this.lastHeat = heat;
    const heatFlash = now < this.heatFlashUntil && Math.floor(now / 160) % 2 === 0;
    const cooling = snap.inOutskirts && heat > 0;
    const heatLabel = cooling ? 'COOLING' : 'HEAT';
    if (cooling && !this.wasCooling) this.coolingNoteUntil = now + 6000;
    this.wasCooling = cooling;
    const wp = snap.career.pinnedWaypoint;
    let relBearing: number | null = null;
    let distStr = '';
    if (wp) {
      const dx = wp.x - snap.localAgent.pos.x;
      const dz = wp.z - snap.localAgent.pos.z;
      const dist = Math.hypot(dx, dz);
      const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
      relBearing = ((bearing - deg + 540) % 360) - 180;
      distStr = dist >= 1000 ? `${(dist / 1000).toFixed(1)} KM` : `${Math.round(dist)} M`;
    }

    setHtml(this.compassBar, `
      <div class="sr-cmp-row">
        <span class="sr-cardinal"><b>${cardinal}</b>${String(Math.round(deg) % 360).padStart(3, '0')}°</span>
        <span class="sr-district"><span class="sr-chrome" title="${esc(snap.currentDistrict)}">${esc(shortDistrict(snap.currentDistrict))}</span></span>
        <span class="sr-heat-wrap ${heat >= 3 ? 'sr-heat-hot' : ''} ${heatFlash ? 'sr-heat-flash' : ''}" title="${cooling ? `Police heat ${heat}/5: it cools down while you stay in the Safe Zone` : `Police heat ${heat}/5`}"><span class="sr-heat-lbl">${heatLabel}</span>${heatPips}</span>
        ${snap.inOutskirts ? '<span class="sr-zone sr-zone-safe">SAFE ZONE</span>' : '<span class="sr-zone sr-zone-city">CITY</span>'}
      </div>
      ${this.renderTape(deg, relBearing)}
    `);
    const alerts: string[] = [];
    if (now < this.coolingNoteUntil) alerts.push('<span class="sr-tag-mint">SAFE ZONE: HEAT COOLS DOWN HERE</span>');
    if (snap.career.restedSec > 0) alerts.push(`<span>WELL RESTED · ${Math.ceil(snap.career.restedSec)}s</span>`);
    if (snap.localAgent.masked) alerts.push('<span class="sr-tag-red">MASKED</span>');
    if (snap.career.bustedTimer > 0.2) alerts.push(`<span class="sr-tag-red">BUSTED ${Math.round((snap.career.bustedTimer / 3.5) * 100)}%</span>`);
    const stop = snap.policeStop;
    if (stop) {
      const label = stop.carId ? 'VEHICLE SEARCH' : 'POLICE SEARCH';
      alerts.push(stop.anchor
        ? `<span class="sr-tag-red">${label} · STAY STILL <progress max="1" value="${stop.progress.toFixed(2)}" style="width:108px;vertical-align:middle;accent-color:#ffc34b"></progress></span>`
        : `<span class="sr-tag-red">POLICE · ${stop.carId ? 'PULL OVER' : 'STOP'} · ${Math.ceil(stop.pullOverSec)}s</span>`);
    }
    setHtml(this.compassAlerts, alerts.join(''));

    // Objective card: what to do now, where it is, how far, which way
    const briefEl = this.topLeft.querySelector('#sr-brief') as HTMLDivElement;
    const hour = townHours(snap.townClock);
    const fj = snap.career.activeFreightJob;
    const raid = snap.career.activeRaid;
    let objKicker = 'NO ACTIVE JOB';
    let objMain = 'Press <kbd>P</kbd> to find work on the phone';
    let objSub = '';
    let objTone = 'idle';
    const run = snap.career.activeSmuggleRun;
    if (run) {
      // a smuggling run by air (#256)
      objKicker = 'SMUGGLING RUN';
      const airborne = Boolean(snap.localVehicle && VEHICLE_ARCHETYPES[snap.localVehicle.archetype].air && !snap.localVehicle.grounded);
      objMain = airborne ? `<kbd class="sr-kbd-big">G</kbd> drops a crate over the <b>${esc(run.dropName)}</b>` : `Fly the crates to the <b>${esc(run.dropName)}</b>`;
      objSub = `${airborne ? 'Under 90 m &amp; 150 km/h · ' : ''}${run.delivered}/${run.crates} delivered <span class="sr-obj-pay">$${deliveryPay(run.payPerCrate, hour).toLocaleString()} DIRTY / CRATE</span>`;
      objTone = 'job';
    } else if (fj) {
      const stop = fj.pickedUp ? fj.dropoffNodeId : fj.pickupNodeId;
      const target = this.city.freightNodes.find(n => n.id === stop)?.name ?? wp?.label ?? '';
      const verb = fj.kind === 'taxi' ? (fj.pickedUp ? 'Drop off at' : 'Pick up fare at') : fj.pickedUp ? 'Deliver to' : 'Pick up at';
      objKicker = snap.taxi ? `TAXI · ${snap.taxi.rider.toUpperCase()} · ${Math.ceil(snap.taxi.patience)}s` : 'FREIGHT JOB';
      if (fj.kind === 'pallet') {
        const offer = FREIGHT_JOBS[fj.offerIndex ?? 0];
        const remaining = Math.ceil(offer.deadline - (fj.transitSec ?? 0));
        const budget = Math.ceil(offer.routeMeters - (fj.traveled ?? 0));
        objKicker = fj.pickedUp ? `${remaining > 0 ? remaining + 's' : 'LATE'} · ${budget >= 0 ? budget + 'm left' : 'DETOUR'}`
          : offer.cargo === 'heavy' ? '2 LOADS · TRUCK' : 'VAN OR TRUCK';
      }
      objMain = `${verb} <b>${esc(target || 'destination')}</b>`;
      objSub = `${esc(prettyRoute(fj.title))} <span class="sr-obj-pay">$${(fj.kind === 'pallet' ? deliveryPay(fj.payoutClean, hour) : fj.payoutClean).toLocaleString()}</span>`;
      objTone = 'job';
    } else if (this.deliveryBeat) {
      // the job stays on the card until its payout has landed
      objKicker = 'FREIGHT JOB';
      objMain = this.deliveryBeat === 'unloading' ? 'Unloading at the dock…' : '<b>Delivered</b> · paid';
      objTone = 'job';
    } else if (wp) {
      objKicker = 'WAYPOINT';
      objMain = `<b>${esc(wp.label)}</b>`;
      objTone = 'job';
    }
    const navHtml =
      relBearing !== null
        ? `<span class="sr-obj-nav"><span class="sr-obj-dial"><svg viewBox="0 0 20 20" style="transform:rotate(${relBearing.toFixed(1)}deg)"><path d="M10 2.5 L16 12 L10 9.2 L4 12 Z" fill="currentColor"/><rect x="9" y="12.5" width="2" height="4" fill="currentColor" opacity="0.55"/></svg></span>${distStr}</span>`
        : '';
    briefEl.className = `sr-brief sr-obj-${objTone}`;
    setHtml(briefEl, `
      <div class="sr-obj-head"><span class="sr-obj-kicker sr-chrome">${objKicker}</span><span class="sr-stripes"></span>${navHtml}</div>
      <div class="sr-obj-body">
        <div class="sr-obj-main">${objMain}</div>
        ${objSub ? `<div class="sr-obj-sub">${objSub}</div>` : ''}
        ${raid ? `<div class="sr-obj-raid">RAID ON ${esc(raid.frontName)} · ${Math.ceil(raid.timeRemainingSec)}s</div>` : ''}
      </div>
    `);
    // A changed objective flashes the card itself instead of repeating it in the feed
    const objSig = fj?.kind === 'pallet' && objTone === 'job'
      ? `${fj.id}|${fj.pickedUp}|${objMain}`
      : `${objKicker}|${objMain}`;
    if (objSig !== this.objSig) {
      const first = this.objSig === '';
      if (!first && objTone !== 'idle') briefEl.animate?.([{ filter: 'brightness(2.2)', transform: 'translateX(-6px)' }, { filter: 'brightness(1)', transform: 'translateX(0)' }], { duration: 450, easing: 'ease-out' });
      this.objSig = objSig;
    }

    // Alert banner: newest bridge-lockdown / raid line, shown briefly in its own slab under the compass
    const banner = snap.hud.eventLog.find((e) => isBannerEvent(e.text) && e.age < BANNER_SHOW_SEC);
    const bannerSig = banner ? String(banner.id) : '';
    if (bannerSig !== this.bannerSig) {
      this.bannerSig = bannerSig;
      if (banner) {
        const [head, tail] = banner.text.split(/\s+—\s+/);
        setHtml(this.bannerEl, `<span class="sr-banner-head">${esc(head)}</span>${tail ? `<span class="sr-banner-tail">${esc(tail)}</span>` : ''}`);
        this.bannerEl.animate?.([{ transform: 'translateX(-50%) scaleX(0.2)', opacity: 0 }, { transform: 'translateX(-50%) scaleX(1)', opacity: 1 }], { duration: 220, easing: 'ease-out' });
      }
    }
    this.bannerEl.style.display = banner ? 'flex' : 'none';
    if (banner) this.bannerEl.style.opacity = Math.max(0, Math.min(1, (BANNER_SHOW_SEC - banner.age) / BANNER_FADE_SEC)).toFixed(2);

    // Event feed: newest 3 lines, each fades out a few seconds after it appears. Lines the objective card
    // already shows are dropped, and the onboarding hint waits until there is no fresh objective to read.
    const logEl = this.topLeft.querySelector('#sr-log') as HTMLDivElement;
    // Repeats of the same line collapse into one entry with a x2/x3 count.
    const feed: { text: string; tone: string; age: number; count: number }[] = [];
    for (const e of snap.hud.eventLog) {
      if (e.age >= EVENT_SHOW_SEC || (fj && e.text.startsWith('ACCEPTED CONTRACT')) || e.text.startsWith('Welcome to') || isBannerEvent(e.text)) continue;
      const text = feedText(e.text);
      if (!text) continue;
      const same = feed.find((f) => f.text === text);
      if (same) same.count++;
      else feed.push({ text, tone: e.tone, age: e.age, count: 1 });
    }
    setHtml(logEl, feed
      .slice(0, 3)
      .map((e) => {
        const op = Math.max(0, Math.min(1, (EVENT_SHOW_SEC - e.age) / EVENT_FADE_SEC));
        return `<div class="sr-log-item sr-tone-${e.tone}" style="opacity:${op.toFixed(2)}">${esc(e.text)}${e.count > 1 ? ` <b class="sr-log-count">×${e.count}</b>` : ''}</div>`;
      })
      .join(''));

    // Top-Right wallet: small LED plate. Head = Town Clock weekday/week; LCD = Town Clock (drives sky & curfew) + cash.
    // The Outskirts only pause the personal rent clock, not the Town Clock.
    const metaEl = this.topRight.querySelector('#sr-top-meta') as HTMLDivElement;
    const paused = snap.career.clockPausedInOutskirts;
    const clock = formatTownClock(snap.townClock);
    const { weekday, week } = townWeekday(snap.townClock);
    setHtml(metaEl, `
      <div class="sr-band"><span class="sr-band-title">${weekday}</span><span class="sr-band-right">WEEK ${week}</span></div>
    `);

    const fundsEl = this.topRight.querySelector('#sr-funds') as HTMLDivElement;
    const debt = snap.career.loanSharkDebt;
    const cleanCash = Math.max(0, snap.career.cleanCash - this.cashDisplayHold.clean);
    const clean = `$${cleanCash.toLocaleString()}`;
    const dirtyCash = Math.max(0, snap.career.dirtyCash - this.cashDisplayHold.dirty);
    const dirty = `$${dirtyCash.toLocaleString()}`;
    const foot: string[] = [`<span>RENT $${snap.career.dailyRent.toLocaleString()}/DAY</span>`];
    // what's safe from robbery and busts, under the cash you're carrying
    const safe = [`<span class="sr-safe-clean">BANK $${snap.career.bankCash.toLocaleString()}</span>`];
    // Only cash explicitly put into Hidden Storage is safe in a raid.
    const openStash = stashInTheOpen(snap.career, this.city);
    const hiddenStash = snap.career.safeDirtyCash;
    if (hiddenStash > 0) safe.push(`<span class="sr-safe-dirty">SAFE $${hiddenStash.toLocaleString()}</span>`);
    if (debt > 0) foot.push(`<span class="sr-debt">OWED $${debt.toLocaleString()}</span>`);
    // Exposure only shows once the police have something on you (#45)
    const exposure = snap.career.exposure;
    const exposureRow =
      exposure > 0
        ? `<div class="sr-exposure ${exposure >= 6 ? 'sr-exposure-high' : ''}" title="Exposure rises when police seize illicit goods. Drops with quiet days and legit work."><span>EXPOSURE</span><b>${exposure}/${EXPOSURE_MAX}</b></div>`
        : '';
    const raidRow = [
      inCurfew(hour) ? `<div class="sr-exposure sr-curfew" title="22:00–05:00 · Freight and smuggling deliveries"><span>CURFEW</span><b>+${CURFEW_BONUS}% CARGO</b></div>` : '',
      snap.career.hideoutRaidAtSec !== null ? `<div class="sr-exposure sr-exposure-high" title="Police were tipped off: they raid your hideout later today"><span>RAID TODAY</span><b>HIDE IT</b></div>` : '',
      openStash > 0 ? `<div class="sr-exposure" title="Dirty Cash in the stash: a raid can take it"><span>STASH IN THE OPEN</span><b>$${openStash.toLocaleString()}</b></div>` : '',
    ].join('');
    if (snap.peerCount > 1) foot.push(`<span>${snap.peerCount} CREW</span>`);
    // Open before the payout animation targets the cash row. Keep it open through the count-up.
    const walletKey = `${snap.career.cleanCash}|${snap.career.dirtyCash}|${snap.career.bankCash}|${hiddenStash}|${openStash}|${debt}`;
    if (this.walletKey && (this.walletKey !== walletKey || this.cashDisplayHold.clean || this.cashDisplayHold.dirty)) this.walletOpenUntil = now + 4000;
    this.walletKey = walletKey;
    const expanded = now < this.walletOpenUntil;
    const compact = (value: number) => value < 1e6 ? '$' + value.toLocaleString() :
      '$' + (value / 1e6).toFixed(1) + 'M';
    setHtml(fundsEl, `
      <div class="sr-lcd">
        <div class="sr-lcd-row"><span class="sr-lcd-lbl">TIME</span><span class="sr-clock" id="sr-clock">${sevenSeg(clock, 17)}<span class="sr-vh">${clock}</span></span></div>
        ${expanded ? `<div class="sr-lcd-sub">ON YOU</div>
        <div class="sr-lcd-row"><span class="sr-lcd-lbl sr-lbl-clean">CLEAN</span><span class="sr-cash sr-cash-clean">${cashLed(clean, 13)}<span class="sr-vh">${clean}</span></span></div>
        <div class="sr-lcd-row"><span class="sr-lcd-lbl sr-lbl-dirty">DIRTY</span><span class="sr-cash sr-cash-dirty">${cashLed(dirty, 13)}<span class="sr-vh">${dirty}</span></span></div>` : `
        <div class="sr-pocket">
          <span class="sr-lbl-clean"><small>C</small> ${compact(cleanCash)}</span>
          <span class="sr-lbl-dirty"><small>D</small> ${compact(dirtyCash)}</span>
        </div>`}
      </div>
      ${expanded ? `<div class="sr-fund-safe" title="Kept safe: Bank (clean) and hideout stash (dirty)"><span class="sr-safe-lbl">SAFE</span>${safe.join('')}</div>` : ''}
      ${paused ? '<div class="sr-clk-stop" title="The Town Clock keeps running; rent day only advances in the City">RENT CLOCK PAUSED</div>' : ''}
      ${expanded || debt > 0 || snap.peerCount > 1 ? `<div class="sr-fund-foot">${foot.join('')}</div>` : ''}
      ${exposureRow}
      ${raidRow}
    `);

    const card = snap.printerCard;
    this.printerCardEl.style.opacity = card ? '1' : '0';
    if (card) {
      const [state, tone] = PRINTER_STATUS[card.status];
      setHtml(this.printerCardEl, `
        <div class="sr-band"><span class="sr-band-title">${card.name.toUpperCase()}</span><span class="sr-prn-state ${tone}">${state}</span></div>
        <div class="sr-prn-row"><span>TODAY</span><b>$${card.printedToday.toLocaleString()} / $${card.dailyMax.toLocaleString()}</b></div>
        <div class="sr-bar"><div class="sr-bar-fill sr-fill-green" style="width:${Math.round((card.printedToday / card.dailyMax) * 100)}%"></div></div>
        <div class="sr-prn-row"><span>${card.holdProgress > 0.25 ? 'PICKING UP' : 'CASH INSIDE'}</span><b class="sr-prn-cash">$${card.stored.toLocaleString()}</b></div>
        <div class="sr-prn-hold"><div style="width:${Math.round(card.holdProgress * 100)}%"></div></div>
      `);
    }

    if (now < this.noticeUntil) {
      setHtml(this.promptEl, promptHtml('The Hideout Terminal only works in the Outskirts, across an Exit Bridge.'));
      this.promptEl.style.opacity = '1';
    } else if (snap.contextPrompt) {
      // taking a wallet (#380) shows how long is left to hold [E]
      const bar = snap.robProgress === null ? '' : `<div class="sr-prn-hold"><div style="width:${Math.round(snap.robProgress * 100)}%"></div></div>`;
      const html = promptHtml(snap.contextPrompt) + bar;
      setHtml(this.promptEl, html);
      this.promptEl.style.opacity = '1';
    } else {
      this.promptEl.style.opacity = '0';
    }

    // Bottom-Left: 3 Physical Hand Slots + Utility Belt Pills
    const itemMap = new Map<string, ItemEntity>(snap.items.map((i) => [i.id, i]));
    const slotHtml = snap.localAgent.slots
      .map((id, idx) => {
        const it = id ? itemMap.get(id) : null;
        const active = idx === snap.localAgent.activeSlot;
        let sub = 'EMPTY';
        if (it) {
          if (isGun(it.kind)) sub = !snap.localAgent.masked ? 'Hidden · [X] Mask' : `${snap.localAgent.reload?.gunId === it.id ? 'Reloading' : gunAmmoText(it)} · ${it.suppressor === 'fitted' ? 'Silent ' : ''}${GUNS[it.kind].shortLabel}`; // ammo first: the slot cuts off long names
          else sub = it.label;
        }
        return `<div class="sr-slot ${active ? 'sr-slot-active' : ''} ${it ? '' : 'sr-slot-empty'}"><span class="sr-slot-num">${idx + 1}</span><span class="sr-slot-label">${esc(sub)}</span></div>`;
      })
      .join('');

    const { mullet, bass, butterfly } = snap.career.fish;
    const beltBadges = (Object.keys(snap.localAgent.utilityBelt) as UtilityToolId[])
      .filter((k) => snap.localAgent.utilityBelt[k] && BELT_ICONS[k])
      .map((k) => `<span class="sr-belt-chip"><svg viewBox="0 0 12 12"><path d="${BELT_ICONS[k].path}" fill="currentColor" fill-rule="evenodd"/></svg>${BELT_ICONS[k].name}</span>`)
      .join('');

    // Hands can't be used from a car, so the panel fades out while driving (#29)
    this.bottomLeft.classList.toggle('sr-drive-hide', Boolean(snap.localVehicle));
    setHtml(this.bottomLeft, `
      <div class="sr-band"><span class="sr-band-title">HANDS</span>${beltBadges ? `<span class="sr-belt" title="Tools on your belt">${beltBadges}</span>` : ''}</div>
      ${mullet + bass + butterfly ? `<div class="sr-catch">Mullet ${mullet} · Bass ${bass} · <span>★ Butterflyfish ${butterfly}</span></div>` : ''}
      <div class="sr-slots">${slotHtml}</div>
    `);

    // Bottom-Right: Vehicle Telemetry & Trunk Status
    const v = snap.localVehicle;
    if (v) {
      const spec = VEHICLE_ARCHETYPES[v.archetype];
      const kmh = Math.round(Math.abs(v.speed) * 3.6);
      const gearLabel = v.gear === -1 ? 'R' : String(v.gear);
      const hpPct = Math.round((v.health / v.maxHealth) * 100);
      const kmhStr = String(kmh).padStart(3, '0');
      setHtml(this.bottomRight, `
        <div class="sr-band"><span class="sr-band-title">${esc(spec.name.toUpperCase())}</span><span class="sr-band-right">${spec.air ? 'HOLD' : 'TRUNK'} ${v.trunkSlots.length}/${spec.trunkCapacity}</span></div>
        <div class="sr-speed-row">
          <span class="sr-speed">${sevenSeg(kmhStr, 30)}<span class="sr-vh">${kmh}</span></span>
          <span class="sr-unit">KM/H</span>
          ${spec.air
            ? `<span class="sr-gear"><small>ALT M</small>${Math.max(0, Math.round(v.pos.y))}</span><span class="sr-gear"><small>PWR</small>${Math.round((v.power ?? 0) * 100)}</span>${
              !v.grounded && v.speed < STALL_SPEED + 3 ? '<span class="sr-tag-red sr-stall">STALL</span>' : ''}`
            : `<span class="sr-gear"><small>GEAR</small>${gearLabel}</span>`}
          ${v.hasRamBumper ? '<span class="sr-tag-gold">RAM</span>' : ''}
          ${v.disabled ? '<span class="sr-tag-red">DISABLED</span>' : ''}
        </div>
        <div class="sr-bar-row"><span>ARMOR</span><div class="sr-bar"><div class="sr-bar-fill sr-fill-green" style="width:${hpPct}%"></div></div></div>
      `);
    } else {
      const hp = Math.round(snap.localAgent.health);
      setHtml(this.bottomRight, `
        <div class="sr-band"><span class="sr-band-title">${snap.localAgent.insideBuildingId ? 'INTERIOR' : snap.localAgent.vehicleId ? 'PASSENGER' : 'ON FOOT'}</span><span class="sr-band-right">HP ${hp}%</span></div>
        <div class="sr-bar-row"><span>HEALTH</span><div class="sr-bar"><div class="sr-bar-fill sr-fill-green" style="width:${Math.max(0, Math.min(100, hp))}%"></div></div></div>
      `);
    }

    // Live-refresh Hideout & Brick Phone modals whenever relevant state changes (no stale UI!)
    if (this.phoneOpen) this.phone.update(snap);
    if (this.hideoutOpen) {
      const c = snap.career;
      const beltSig = JSON.stringify([snap.dispatch.near, snap.keyRack, c.roadKey, snap.laptop.near, c.order?.product, c.order?.carrier, Math.ceil(c.order?.remaining ?? 0), snap.localAgent.utilityBelt, snap.localAgent.slots, c.storedGear, snap.locker.inside, snap.locker.near, c.hiddenItems.length]);
      const raidSec = c.activeRaid ? Math.ceil(c.activeRaid.timeRemainingSec) : 0;
      const sig = `${c.taxiMedallion}|${snap.taxi?.carId}|${c.activeFreightJob?.pickedUp}|${c.cleanCash}|${c.bankCash}|${c.dirtyCash}|${c.hideoutDirtyCash}|${c.safeDirtyCash}|${c.loanSharkDebt}|${c.day}|${c.powerUsed}/${c.powerCapacity}|${c.ownedFrontIds.length}|${c.aiFleetCount}|${snap.fleetRuns.map(r => [r.status, r.contract.assignment, r.contract.earnings, r.contract.expenses]).join()}|${c.realEstateTier}|${c.placeableInventory.length}|${beltSig}|${raidSec}`;
      if (sig !== this.lastModalSig && !this.hideoutPressed) {
        this.lastModalSig = sig;
        this.renderHideoutModal(snap);
      }
    }
  }

  /** Heading tape: ±75° of ticks around the current heading, with the objective as a large chevron (clamped to the edge when outside the tape). */
  private renderTape(deg: number, rel: number | null): string {
    const span = 150;
    const half = span / 2;
    const names: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    const parts: string[] = [];
    for (let a = Math.ceil((deg - half) / 15) * 15; a <= deg + half; a += 15) {
      const pct = ((a - deg + half) / span) * 100;
      const norm = ((a % 360) + 360) % 360;
      const name = names[norm];
      parts.push(name
        ? `<span class="sr-tape-lbl ${name.length === 1 ? 'sr-tape-major' : ''}" style="left:${pct.toFixed(2)}%">${name}</span>`
        : `<span class="sr-tape-tick" style="left:${pct.toFixed(2)}%"></span>`);
    }
    if (rel !== null) {
      const off = Math.abs(rel) > half - 6;
      const pct = ((Math.max(-half + 6, Math.min(half - 6, rel)) + half) / span) * 100;
      const glyph = off
        ? `<svg viewBox="0 0 12 12"><path d="${rel < 0 ? 'M9 1 L3 6 L9 11 Z' : 'M3 1 L9 6 L3 11 Z'}" fill="currentColor"/></svg>`
        : '<svg viewBox="0 0 12 12"><path d="M1 2 L11 2 L6 10 Z" fill="currentColor"/></svg>';
      parts.push(`<span class="sr-tape-obj ${off ? 'sr-tape-obj-off' : ''}" style="left:${pct.toFixed(2)}%">${glyph}</span>`);
    }
    return `<div class="sr-tape"><span class="sr-tape-center"></span>${parts.join('')}</div>`;
  }

  /**
   * Screen-edge objective arrow: after the camera has moved this frame, project the pinned waypoint;
   * when it is behind the camera or outside the view, show a clamped arrow + distance at the screen edge.
   */
  public updateObjectiveMarker(camera: Camera): void {
    const snap = this.latestSnap;
    const wp = snap?.career.pinnedWaypoint;
    const host = this.root.parentElement;
    if (!snap || !wp || !host || this.root.style.display === 'none') {
      this.edgeArrow.style.display = 'none';
      return;
    }
    const pinKey = `${wp.label}|${wp.x.toFixed(1)}|${wp.z.toFixed(1)}`;
    const now = performance.now();
    if (pinKey !== this.lastPinnedKey) {
      this.lastPinnedKey = pinKey;
      this.pinPulseUntil = now + 1800;
      this.wasPinInView = false;
    }
    const dist = Math.hypot(wp.x - snap.localAgent.pos.x, wp.z - snap.localAgent.pos.z);
    if (dist < 6) {
      this.edgeArrow.style.display = 'none';
      this.wasPinInView = false;
      return;
    }
    const W = host.clientWidth;
    const H = host.clientHeight;
    camera.updateMatrixWorld();
    const hail = snap.taxi?.pickup;
    const markerY = hail && wp.x === hail.x && wp.z === hail.z ? hail.baseY + 2.8 : 1.5;
    const view = this.projVec.set(wp.x, markerY, wp.z).applyMatrix4(camera.matrixWorldInverse);
    const behind = view.z > -0.5;
    let nx: number;
    let ny: number;
    if (!behind) {
      const ndc = this.projVec.set(wp.x, markerY, wp.z).project(camera);
      if (Math.abs(ndc.x) < 0.92 && Math.abs(ndc.y) < 0.9) {
        if (!this.wasPinInView) {
          this.wasPinInView = true;
          this.pinPulseUntil = now + 1500;
        }
        const distStr = dist >= 1000 ? `${(dist / 1000).toFixed(1)} KM` : `${Math.round(dist)} M`;
        const scale = 1 - 0.22 * Math.min(1, dist / 100);
        const nearCenter = Math.abs(ndc.x) < 0.24 && Math.abs(ndc.y) < 0.24;
        const pulsing = now < this.pinPulseUntil;
        this.edgeArrow.classList.add('sr-edge-pin');
        this.edgeArrow.classList.toggle('sr-edge-side', nearCenter);
        this.edgeArrow.classList.toggle('sr-edge-pulse', pulsing);
        this.edgeArrow.style.display = 'flex';
        this.edgeArrow.style.left = `${(((ndc.x + 1) / 2) * W).toFixed(0)}px`;
        this.edgeArrow.style.top = `${(((1 - ndc.y) / 2) * H).toFixed(0)}px`;
        this.edgeArrow.style.setProperty('--pin-scale', scale.toFixed(2));
        const name = dist < 60 ? `<span class="sr-edge-name">${esc(wp.label.replace(/^[A-Z ]+:\s*/, ''))}</span> · ` : '';
        setHtml(this.edgeArrow, `<span class="sr-edge-arrow"><svg viewBox="0 0 24 24"><path d="M12 22 L3 5 L12 9.5 L21 5 Z" fill="currentColor"/></svg></span><span class="sr-edge-dist">${name}${distStr}</span>`);
        return;
      }
      this.wasPinInView = false;
      nx = ndc.x;
      ny = ndc.y;
    } else {
      this.wasPinInView = false;
      const sx = view.x;
      nx = Math.abs(sx) < 0.01 ? 0 : Math.sign(sx) * 2;
      ny = Math.abs(sx) < 0.01 ? -2 : -0.4;
    }
    // Clamp onto an inset rectangle that keeps clear of the compass (top) and the bottom panels
    const left = 46;
    const right = W - 46;
    const top = 120;
    const bottom = H - 150;
    const cx = W / 2;
    const cy = (top + bottom) / 2;
    const dx = nx * (W / 2);
    const dy = -ny * (H / 2);
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const tx = Math.abs(ux) > 1e-6 ? ((ux > 0 ? right : left) - cx) / ux : Infinity;
    const ty = Math.abs(uy) > 1e-6 ? ((uy > 0 ? bottom : top) - cy) / uy : Infinity;
    const t = Math.min(tx, ty);
    const px = cx + ux * t;
    const py = cy + uy * t;
    const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
    const distStr = dist >= 1000 ? `${(dist / 1000).toFixed(1)} KM` : `${Math.round(dist)} M`;
    this.edgeArrow.classList.remove('sr-edge-pin', 'sr-edge-side', 'sr-edge-pulse');
    this.edgeArrow.style.removeProperty('--pin-scale');
    this.edgeArrow.style.display = 'flex';
    this.edgeArrow.style.left = `${px.toFixed(0)}px`;
    this.edgeArrow.style.top = `${py.toFixed(0)}px`;
    setHtml(this.edgeArrow, `<span class="sr-edge-arrow" style="transform:rotate(${angle.toFixed(1)}deg)"><svg viewBox="0 0 24 24"><path d="M22 12 L5 3 L9.5 12 L5 21 Z" fill="currentColor"/></svg></span><span class="sr-edge-dist">${distStr}</span>`);
  }

  private injectStyles(): void {
    if (document.getElementById('sr-hud-styles')) return;
    const style = document.createElement('style');
    style.id = 'sr-hud-styles';
    style.textContent = `
      * { box-sizing: border-box; }
      html, body, #app { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #14171c; font-family: 'Segoe UI', 'Inter', system-ui, monospace; }
      .sr-hud { --hh-panel: rgba(17, 10, 31, 0.9); --hh-ink: #fdf3e7; --hh-dim: #b6a6c9; --hh-gold: #ffd23f; --hh-pink: #ff4f9a; --hh-cyan: #45d6ff; --hh-mint: #4ff0b0; --hh-purple: #b06bff; --hh-void: #160b24;
        --hh-display: 'Arial Black', 'Helvetica Neue', Impact, sans-serif;
        --hh-label: 'Bahnschrift', 'DIN Alternate', 'DIN Condensed', 'Arial Narrow', 'Roboto Condensed', sans-serif;
        --hh-mono: 'Consolas', 'Lucida Console', 'Courier New', monospace;
        --acc: var(--hh-gold);
        font-family: var(--hh-label); font-stretch: condensed; }
      .sr-hud kbd { display: inline-block; min-width: 17px; padding: 1px 4px 2px; margin: 0 2px; border-radius: 0; background: linear-gradient(#f4ead8, #cdbfa9); color: #1c1030; font: 700 11px/1.15 var(--hh-label); font-stretch: normal; text-align: center; box-shadow: inset -1px -1px 0 #9d8e78, inset 1px 1px 0 #fff, 0 2px 0 #5a4c66; vertical-align: 1px; }
      .sr-vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
      .sr-seg { display: block; overflow: visible; fill: currentColor; filter: drop-shadow(0 0 3px currentColor); }
      .sr-seg .off { fill: currentColor; opacity: 0.1; filter: none; }

      /* Period frame: hard edges, bevel, hard drop shadow, accent side bar, colour band header, faint scanlines */
      .sr-panel, .sr-brief, .sr-compass { position: absolute; background: var(--hh-panel); border: 1px solid #05020a; border-radius: 0; box-shadow: inset 1px 1px 0 rgba(255,255,255,0.14), inset -1px -1px 0 rgba(0,0,0,0.6), 4px 4px 0 rgba(5,2,10,0.55); }
      .sr-panel, .sr-brief { padding: 0 10px 8px 14px; overflow: hidden; }
      .sr-panel::before, .sr-brief::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 5px; background: var(--acc); }
      .sr-panel::after, .sr-brief::after, .sr-compass::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: repeating-linear-gradient(0deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 3px); }
      .sr-band { position: relative; display: flex; align-items: center; gap: 8px; height: 23px; margin: 0 -10px 6px -9px; padding: 0 9px 0 9px; background: var(--acc); color: var(--hh-void); white-space: nowrap; box-shadow: inset 0 -2px 0 rgba(0,0,0,0.25); }
      .sr-band-title { font: italic 900 13px/1 var(--hh-display); font-stretch: condensed; letter-spacing: 0.16em; text-transform: uppercase; overflow: hidden; text-overflow: ellipsis; }
      .sr-band-right { margin-left: auto; font: 700 12px/1 var(--hh-label); letter-spacing: 0.1em; }
      .sr-stripes { flex: 0 0 34px; height: 12px; transform: skewX(-28deg); background: linear-gradient(90deg, var(--hh-void) 0 2px, #ffd23f 2px 7px, var(--hh-void) 7px 9px, #ff8a3d 9px 14px, var(--hh-void) 14px 16px, #ff4f9a 16px 21px, var(--hh-void) 21px 23px, #b06bff 23px 28px, var(--hh-void) 28px 30px, #45d6ff 30px 34px); }

      .sr-compass { top: 10px; left: max(368px, calc(50% - 280px)); width: min(560px, calc(100vw - 368px - 210px)); padding: 0; overflow: hidden; } /* never under the objective card or the wallet */
      .sr-cmp-row { display: flex; align-items: center; gap: 10px; height: 26px; padding: 0 8px 0 0; white-space: nowrap; }
      .sr-cardinal { flex: 0 0 66px; align-self: stretch; display: flex; align-items: center; justify-content: center; gap: 4px; background: var(--hh-gold); color: var(--hh-void); font: 700 12px/1 var(--hh-label); letter-spacing: 0.04em; }
      .sr-cardinal b { font-size: 14px; }
      .sr-district { flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; padding: 2px 4px 2px 2px; }
      .sr-district .sr-chrome { font-size: 13.5px; }
      .sr-chrome { font-family: var(--hh-display); font-style: italic; font-weight: 900; letter-spacing: 0.05em; text-transform: uppercase; color: #f4f7ff; background: linear-gradient(180deg, #ffffff 0%, #e6f4ff 36%, #8f7fb8 49%, #3a2560 52%, #ff9fd0 64%, #fff3fb 100%); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; filter: drop-shadow(1px 1px 0 #5a1846) drop-shadow(0 0 1px rgba(0,0,0,0.6)); }
      .sr-heat-wrap { flex: 0 0 auto; display: flex; align-items: center; gap: 3px; }
      .sr-heat-lbl { font: 700 12px/1 var(--hh-label); letter-spacing: 0.14em; color: #e2d6f0; margin-right: 3px; }
      .sr-heat-hot .sr-heat-lbl { color: #ff6b6b; }
      .sr-heat-pip { width: 9px; height: 12px; transform: skewX(-14deg); border: 1px solid var(--pip); opacity: 0.45; }
      .sr-heat-on { background: var(--pip); opacity: 1; box-shadow: 0 0 6px var(--pip); }
      .sr-zone { flex: 0 0 80px; text-align: center; font: 700 12px/1 var(--hh-label); letter-spacing: 0.12em; padding: 4px 0 3px; }
      .sr-zone-safe { background: var(--hh-mint); color: #062a1c; }
      .sr-zone-city { background: var(--hh-pink); color: var(--hh-void); }
      .sr-heat-flash .sr-heat-lbl { background: #ff1f6b; color: #fff; }
      .sr-heat-lbl { padding: 2px 3px 1px; }
      .sr-tape { position: relative; height: 18px; background: rgba(5,2,10,0.55); border-top: 1px solid rgba(255,255,255,0.08); overflow: hidden; }
      .sr-tape-tick { position: absolute; bottom: 0; width: 1px; height: 5px; background: rgba(253,243,231,0.4); }
      .sr-tape-lbl { position: absolute; top: 2px; transform: translateX(-50%); font: 700 12.5px/1 var(--hh-label); color: #d6cae4; letter-spacing: 0.05em; }
      .sr-tape-major { color: var(--hh-ink); font-size: 13px; }
      .sr-tape-center { position: absolute; left: 50%; bottom: 0; width: 0; height: 0; margin-left: -5px; border-left: 5px solid transparent; border-right: 5px solid transparent; border-bottom: 5px solid var(--hh-gold); }
      .sr-tape-obj { position: absolute; top: 1px; height: 16px; margin-left: -8px; color: var(--hh-pink); filter: drop-shadow(0 0 3px rgba(255,79,154,0.9)); }
      .sr-tape-obj svg { display: block; width: 16px; height: 16px; flex: 0 0 16px; }
      .sr-tape-obj-off svg { animation: sr-blink 1s steps(2) infinite; }
      @keyframes sr-blink { 50% { opacity: 0.3; } }
      .sr-compass-alerts { position: absolute; top: 60px; left: 50%; transform: translateX(-50%); display: flex; gap: 6px; }
      .sr-banner { position: absolute; top: 92px; left: 50%; transform: translateX(-50%); display: none; align-items: stretch; white-space: nowrap; pointer-events: none; box-shadow: 5px 5px 0 rgba(5,2,10,0.6); }
      .sr-banner::before, .sr-banner::after { content: ''; width: 18px; background: repeating-linear-gradient(-45deg, #160b24 0 5px, #ffd23f 5px 10px); }
      .sr-banner-head { padding: 7px 12px 6px; background: #e0173f; color: #fff; font: italic 900 17px/1 var(--hh-display); letter-spacing: 0.06em; text-shadow: 2px 2px 0 #5c0718; }
      .sr-banner-tail { padding: 7px 12px 6px; background: #160b24; color: var(--hh-gold); font: 700 14px/1.15 var(--hh-label); letter-spacing: 0.12em; display: flex; align-items: center; }
      .sr-edge { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 2px; pointer-events: none; color: var(--hh-pink); }
      .sr-edge-pin { transform: translate(-50%, -100%) scale(var(--pin-scale, 1)); transform-origin: 50% 100%; flex-direction: column-reverse; } .sr-edge-pin.sr-edge-side { flex-direction: row; transform: translate(-22px, -100%) scale(var(--pin-scale, 1)); gap: 6px; align-items: flex-start; } .sr-edge-pin.sr-edge-side .sr-edge-dist { opacity: 0.85; } .sr-edge-pin.sr-edge-pulse .sr-edge-arrow { animation: sr-pin-pop 0.55s ease-in-out infinite; } @keyframes sr-pin-pop { 50% { transform: scale(1.18); filter: drop-shadow(0 0 12px rgba(255,210,63,1)) drop-shadow(2px 2px 0 #160b24); } } .sr-edge-name { color: var(--hh-gold); text-transform: uppercase; } .sr-edge-pin .sr-edge-dist { font-size: 14px; padding: 4px 7px 3px; } .sr-edge-pin .sr-edge-arrow { color: var(--hh-gold); width: 44px; height: 44px; filter: drop-shadow(0 0 0 #160b24) drop-shadow(0 0 2px #160b24) drop-shadow(0 0 6px rgba(255,210,63,0.9)) drop-shadow(2px 2px 0 #160b24); } .sr-edge-pin .sr-edge-dist { border-left-color: var(--hh-gold); }
      .sr-edge-arrow { display: block; width: 38px; height: 38px; filter: drop-shadow(0 0 4px rgba(255,79,154,0.95)) drop-shadow(2px 2px 0 #160b24); animation: sr-pulse 1s ease-in-out infinite; }
      .sr-edge-arrow svg { display: block; width: 100%; height: 100%; }
      .sr-edge-dist { white-space: nowrap; font: 700 12px/1 var(--hh-label); letter-spacing: 0.08em; color: #fff; background: rgba(22,11,36,0.92); border-left: 3px solid var(--hh-pink); padding: 3px 5px 2px; }
      @keyframes sr-pulse { 50% { opacity: 0.65; } }

      .sr-top-left { position: absolute; top: 14px; left: 14px; width: 340px; pointer-events: none; }
      .sr-brief { position: relative; --acc: var(--hh-pink); padding-bottom: 10px; }
      .sr-obj-head { position: relative; display: flex; align-items: center; gap: 9px; height: 26px; margin: 0 -10px 8px -9px; padding: 0 9px; background: #160b24; white-space: nowrap; }
      .sr-obj-head::after { content: ''; position: absolute; left: 0; right: 0; bottom: -3px; height: 3px; background: var(--acc); }
      .sr-obj-kicker { font-size: 15px; line-height: 1; overflow: hidden; text-overflow: ellipsis; padding-right: 2px; }
      .sr-obj-idle { --acc: #6f5a92; }
      .sr-obj-idle .sr-obj-head::after { opacity: 0.45; }
      .sr-obj-idle .sr-stripes { opacity: 0.6; }
      .sr-obj-nav { margin-left: auto; display: flex; align-items: center; gap: 6px; padding: 3px 7px 3px 4px; background: var(--hh-pink); font: 700 14px/1 var(--hh-label); letter-spacing: 0.06em; color: var(--hh-void); }
      .sr-obj-dial { display: inline-flex; width: 17px; height: 17px; border-radius: 50%; background: var(--hh-void); color: var(--hh-gold); }
      .sr-obj-dial svg { width: 100%; height: 100%; }
      .sr-obj-main { font: 400 17px/1.2 var(--hh-label); color: var(--hh-ink); text-shadow: 0 1px 1px rgba(0,0,0,0.6); }
      .sr-obj-main b { color: var(--hh-gold); font-weight: 700; }
      .sr-obj-idle .sr-obj-main { font-size: 15px; }
      .sr-obj-sub { margin-top: 4px; font: 400 13px/1.2 var(--hh-label); color: #ddd0ee; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sr-obj-pay { color: var(--hh-mint); font-weight: 700; margin-left: 4px; }
      .sr-obj-raid { margin-top: 6px; padding: 3px 6px; font: 700 12px/1.2 var(--hh-label); letter-spacing: 0.08em; color: #fff; background: #d6223b; }
      .sr-log { margin-top: 8px; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
      .sr-log-item { max-width: 340px; font-size: 13px; line-height: 1.25; padding: 3px 9px 3px 8px; background: rgba(17,10,31,0.92); box-shadow: 3px 3px 0 rgba(5,2,10,0.45); text-shadow: 0 1px 1px rgba(0,0,0,0.6); transition: opacity 0.2s; }
      .sr-log-count { color: #fff; font-weight: 700; }
      .sr-tone-gold { color: #ffe27a; border-left: 4px solid #ffd23f; }
      .sr-tone-alert { color: #ffb3b3; border-left: 4px solid #ff3b3b; }
      .sr-tone-success { color: #8ff5cb; border-left: 4px solid #4ff0b0; }
      .sr-tone-info { color: #e7dcf5; border-left: 4px solid #b06bff; }

      .sr-panel { pointer-events: auto; }
      .sr-top-right { top: 14px; right: 14px; width: 186px; --acc: var(--hh-gold); }
      .sr-clk-stop { margin-top: 5px; padding: 3px 0 2px; text-align: center; background: var(--hh-mint); color: #062a1c; font: 700 12px/1.1 var(--hh-label); letter-spacing: 0.02em; white-space: nowrap; }
      .sr-lcd { display: flex; flex-direction: column; gap: 3px; padding: 5px 6px; background: #0a060e; border: 1px solid #05020a; box-shadow: inset 2px 2px 0 rgba(0,0,0,0.85), inset -1px -1px 0 rgba(255,255,255,0.08); }
      .sr-lcd-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .sr-lcd-lbl { font: 700 13px/1 var(--hh-label); letter-spacing: 0.12em; color: #efe4d2; text-shadow: 0 1px 0 rgba(0,0,0,0.6); }
      .sr-bottom-left { bottom: 14px; left: 14px; width: 330px; --acc: var(--hh-purple); transition: opacity 0.25s, transform 0.25s; }
      .sr-bottom-left.sr-drive-hide { opacity: 0; transform: translateY(10px); pointer-events: none; }
      .sr-bottom-right { bottom: 14px; right: 14px; width: 226px; --acc: var(--hh-cyan); }
      .sr-clock { display: inline-flex; color: #ff6a3d; }
      .sr-clock-held { color: #c46a4c; }
      .sr-clock-held .sr-seg { filter: none; }
      .sr-pocket { display: flex; justify-content: space-between; gap: 4px; padding-top: 4px; border-top: 1px solid #393047; font: 700 14px/1 var(--hh-label); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .sr-pocket small { font-size: 11px; opacity: .85; }
      .sr-funds { display: flex; flex-direction: column; }
      .sr-lbl-clean { color: #6dffc4; } .sr-lbl-dirty { color: #ffdf5e; }
      .sr-fund-safe { margin-top: 5px; display: flex; justify-content: flex-end; gap: 8px; font: 700 12px/1.2 var(--hh-label); letter-spacing: 0.06em; }
      .sr-safe-lbl { color: var(--hh-ink); background: rgba(255,255,255,0.12); padding: 0 4px; margin-right: auto; }
      .sr-safe-clean { color: var(--hh-mint); } .sr-safe-dirty { color: var(--hh-gold); }
      .sr-lcd-sub { font: 700 12px/1 var(--hh-label); letter-spacing: 0.14em; color: #d6cae4; margin: 3px 0 1px; border-top: 1px solid rgba(255,255,255,0.12); padding-top: 3px; }
      .sr-cash { display: inline-flex; }
      .sr-cash-clean { color: var(--hh-mint); } .sr-cash-dirty { color: var(--hh-gold); }
      .sr-fund-foot { display: flex; justify-content: space-between; gap: 6px; margin-top: 5px; font: 700 12px/1 var(--hh-label); letter-spacing: 0.08em; color: #e2d6f0; white-space: nowrap; }
      .sr-debt { color: #ff6b8a; }
      .sr-exposure.sr-curfew { background: #28264e; color: #a2edff; border-color: #9187ff; padding-bottom: 4px; }
      .sr-exposure { display: flex; justify-content: space-between; margin-top: 5px; padding: 4px 4px 0; border-top: 1px solid rgba(255,255,255,0.12); font: 700 12px/1 var(--hh-label); letter-spacing: 0.08em; color: #ffb86b; } .sr-exposure-high { color: #fff1e6; background: rgba(255,112,48,0.32); border-top-color: #ff7a3d; padding-bottom: 3px; }
      .sr-mode-row, .sr-action-row { display: flex; gap: 5px; flex-wrap: wrap; }
      .sr-btn { background: #2d2246; color: #f3e8ff; border: 1px solid #05020a; border-radius: 0; padding: 5px 8px; font: 700 11.5px/1.1 var(--hh-label); letter-spacing: 0.05em; cursor: pointer; box-shadow: inset 1px 1px 0 rgba(255,255,255,0.18), inset -1px -1px 0 rgba(0,0,0,0.5); }
      .sr-btn:hover { background: #4a3672; }
      .sr-btn-active { background: #ffd23f; color: #1c1030; }
      .sr-btn-sm { padding: 4px 7px; font-size: 11px; }
      .sr-btn-gold { background: #ffd23f; color: #1c1030; }
      .sr-keyhints { position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%); display: flex; gap: 16px; align-items: center; white-space: nowrap; padding: 6px 14px 6px 12px; background: var(--hh-panel); border-left: 5px solid var(--hh-gold); box-shadow: inset 1px 1px 0 rgba(255,255,255,0.12), 4px 4px 0 rgba(5,2,10,0.55); font: 700 12.5px/1 var(--hh-label); letter-spacing: 0.1em; color: #fff; }
      .sr-keyhints .sr-btn { pointer-events: auto; }
      .sr-keyhints { transition: opacity 0.6s, transform 0.6s; }
      .sr-keyhints.sr-keyhints-faded:not(.sr-keyhints-help) { opacity: 0.8; gap: 0; padding: 5px 10px 5px 8px; font-size: 11.5px; }
      .sr-keyhints.sr-keyhints-faded:not(.sr-keyhints-help) > :not(.sr-hint-help) { display: none; }
      .sr-hint { display: inline-flex; align-items: center; gap: 3px; text-transform: uppercase; }
      .sr-prompt { position: absolute; bottom: 64px; display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 5px 2px; width: max-content; left: 50%; transform: translateX(-50%); max-width: min(680px, calc(100vw - 390px)); box-sizing: border-box; text-align: center; background: var(--hh-panel); border-left: 5px solid var(--hh-gold); color: #ffe9a8; padding: 7px 16px; font: 700 13.5px/1.25 var(--hh-label); letter-spacing: 0.03em; transition: opacity 0.15s; box-shadow: 4px 4px 0 rgba(5,2,10,0.55); }
      .sr-kbd-big { font-size: 15px !important; min-width: 24px !important; padding: 3px 7px 4px !important; margin-right: 6px !important; } .sr-prompt kbd { font-size: 13px; min-width: 20px; padding: 2px 5px 3px; margin: 0 7px 0 0; }
      .sr-printer-card { position: absolute; top: 46%; left: calc(50% + 150px); width: 236px; background: var(--hh-panel); padding: 0 10px 10px 9px; transition: opacity 0.15s; box-shadow: 4px 4px 0 rgba(5,2,10,0.55); }
      .sr-printer-card .sr-bar { margin-top: 5px; }
      .sr-prn-state { font: 700 12px/1 var(--hh-label); padding: 4px 7px; margin: 0 -9px 0 auto; background: var(--hh-void); white-space: nowrap; } .sr-prn-on { color: #4ade80; } .sr-prn-wait { color: #ffc24a; } .sr-prn-off { color: #ff7a70; }
      .sr-prn-row { display: flex; justify-content: space-between; padding: 8px 0 0; font: 700 13.5px/1.2 var(--hh-label); color: #ffe9a8; } .sr-prn-cash { font-size: 18px; color: #f5b700; }
      .sr-prn-hold { height: 4px; margin-top: 6px; } .sr-prn-hold div { height: 100%; background: var(--hh-gold); }
      .sr-prompt .sr-prn-hold { flex: 0 0 100%; margin-top: 0; }
      /* Smaller windows: the prompt goes above the corner panels, and the key hints between them */
      @media (max-width: 1400px) { .sr-prompt { bottom: 94px; } }
      @media (max-width: 1100px) { .sr-keyhints { left: 352px; right: 246px; transform: none; justify-content: center; gap: 10px; padding: 6px 8px; } .sr-printer-card { left: calc(50% + 70px); } }
      /* the divider at the start of each line falls outside the row and is cut off, so a wrapped prompt has none left over */
      .sr-prompt-row { display: flex; flex-wrap: wrap; row-gap: 5px; overflow: hidden; margin-right: -22px; text-align: left; }
      .sr-prompt-part { position: relative; left: -11px; padding: 1px 10px 2px; background: linear-gradient(rgba(255,233,168,0.4), rgba(255,233,168,0.4)) 0 50% / 1px 14px no-repeat; }
      .sr-belt { margin-left: auto; display: flex; gap: 3px; }
      .sr-belt-chip { display: inline-flex; align-items: center; gap: 3px; padding: 2px 4px 2px 3px; background: var(--hh-void); color: #f3e8ff; font: 700 12px/1 var(--hh-label); letter-spacing: 0.06em; }
      .sr-belt-chip svg { width: 11px; height: 11px; color: var(--hh-gold); }
      .sr-catch { padding: 5px 0; color: #8bf5dc; font: 700 13px/1.2 var(--hh-label); }
      .sr-catch span { color: var(--hh-gold); }
      .sr-slots { display: flex; gap: 5px; }
      .sr-slot { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; padding: 4px 6px 4px 4px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12); font-size: 12px; color: var(--hh-ink); }
      .sr-slot-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sr-slot-empty { color: rgba(253,243,231,0.75); letter-spacing: 0.12em; font-size: 12px; border-style: dashed; background: transparent; }
      .sr-slot-active { flex: 1.8; border-color: var(--hh-gold); background: rgba(255,210,63,0.14); color: #ffe9a8; font-weight: 700; }
      .sr-slot-num { flex: 0 0 16px; height: 16px; display: inline-flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.12); color: var(--hh-ink); font: 700 12px/1 var(--hh-label); }
      .sr-slot-active .sr-slot-num { background: var(--hh-gold); color: var(--hh-void); }
      .sr-speed-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
      .sr-speed { color: #ff6a3d; }
      .sr-unit { font: 700 12.5px/1 var(--hh-label); color: #ddd2ea; letter-spacing: 0.12em; align-self: flex-end; margin-bottom: 2px; }
      .sr-gear { margin-left: auto; display: flex; flex-direction: column; align-items: center; min-width: 34px; padding: 2px 5px 3px; background: var(--hh-void); border: 1px solid rgba(69,214,255,0.5); color: var(--hh-cyan); font: 700 17px/1 var(--hh-label); }
      .sr-gear small { font-size: 11px; letter-spacing: 0.12em; color: #ddd2ea; margin-bottom: 1px; }
      .sr-tag-gold { font: 700 10.5px/1 var(--hh-label); padding: 3px 5px; background: var(--hh-gold); color: #1c1030; letter-spacing: 0.08em; }
      .sr-tag-mint { font: 700 12px/1 var(--hh-label); padding: 4px 7px; background: var(--hh-mint); color: #062a1c; letter-spacing: 0.08em; box-shadow: 3px 3px 0 rgba(5,2,10,0.5); }
      .sr-stall { animation: sr-stall-blink 0.5s steps(1) infinite; } @keyframes sr-stall-blink { 50% { opacity: 0.25; } } .sr-tag-red { font: 700 11px/1 var(--hh-label); padding: 3px 6px; background: #e11d48; color: #fff; letter-spacing: 0.1em; box-shadow: 3px 3px 0 rgba(5,2,10,0.5); }
      .sr-bar-row { display: flex; align-items: center; gap: 8px; font: 700 12.5px/1 var(--hh-label); letter-spacing: 0.1em; color: #ddd2ea; margin-top: 4px; }
      .sr-bar-row span { width: 50px; letter-spacing: 0.04em; }
      .sr-bar { position: relative; flex: 1; height: 8px; background: rgba(255,255,255,0.08); overflow: hidden; }
      .sr-bar::after { content: ''; position: absolute; inset: 0; background: repeating-linear-gradient(90deg, transparent 0 7px, rgba(17,10,31,0.95) 7px 9px); }
      .sr-bar-fill { height: 100%; transition: width 0.08s; }
      .sr-fill-gold { background: linear-gradient(90deg, #ff8a3d, #ffd23f); }
      .sr-fill-green { background: linear-gradient(90deg, #1fbf85, #4ff0b0); }
      .sr-modal { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); pointer-events: auto; background: rgba(17, 10, 31, 0.97); border: 1px solid #05020a; border-top: 4px solid var(--hh-gold); border-radius: 0; padding: 14px 16px; box-shadow: 6px 6px 0 rgba(5,2,10,0.6), 0 18px 50px rgba(0,0,0,0.5); }
      .sr-modal-head { display: flex; justify-content: space-between; align-items: center; font: 700 13px/1.2 var(--hh-label); color: var(--hh-gold); margin-bottom: 10px; letter-spacing: 0.1em; }
      .sr-hq-modal { color: #f8f5ff; width: 640px; max-height: 82vh; overflow-y: auto; }
      /* Keep the hinged doors in view while using the locker. */
      @media (min-width: 1100px) {
        .sr-hq-modal:has(.sr-locker) { left: 1vw; transform: translateY(-50%); width: min(32vw, 520px); box-sizing: border-box; }
      }
      .sr-hq-modal:has(.sr-dispatch) { top: 46%; max-height: 66vh; box-sizing: border-box; }
      .sr-dispatch .sr-btn.sr-btn-active { color: #14222d; background: #ffcb56; border-color: #fff3ba; }
      .sr-hq-modal:has(.sr-key-rack) { top: 46%; max-height: 66vh; box-sizing: border-box; }
      .sr-locker { background: #103134; border-left: 3px solid #51d7bd; padding: 1px 10px 6px; margin-top: 8px; }
      .sr-locker .sr-hq-sec { color: #8cebd2; }
      .sr-gear-row { color:#ecfff8; display:flex; align-items:center; gap:6px; margin-top:5px; font: 12px var(--hh-label); }
      .sr-gear-row span { flex:1; }
      .sr-hq-stats { display: flex; gap: 12px; flex-wrap: wrap; font-size: 12px; padding: 6px 8px; background: rgba(255,255,255,0.06); margin-bottom: 10px; }
      .sr-hq-sec { font: 700 11px/1.2 var(--hh-label); color: #b6a6c9; margin: 10px 0 5px; letter-spacing: 0.1em; }
      .sr-help { width: 490px; }
      .sr-help-gfx { display: flex; align-items: center; gap: 8px; padding: 7px 9px; margin-bottom: 10px; background: rgba(255,255,255,0.06); border-left: 3px solid var(--hh-cyan); }
      .sr-help-gfx-lbl { font: 700 11px/1 var(--hh-label); letter-spacing: 0.12em; color: #ddd2ea; }
      .sr-help-gfx-btns { display: flex; gap: 4px; }
      .sr-help-gfx-meta { margin-left: auto; font: 700 11px/1 var(--hh-label); letter-spacing: 0.08em; color: var(--hh-cyan); white-space: nowrap; }
      .sr-help-grid { display: grid; grid-template-columns: 140px 1fr; gap: 6px 12px; font-size: 12.5px; color: var(--hh-ink); }
      .sr-help-tip { margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.12); font-size: 12px; color: #fcd34d; line-height: 1.4; }
      .sr-debug-bar { position: absolute; top: 76px; left: 50%; transform: translateX(-50%); pointer-events: auto; display: flex; align-items: center; gap: 6px; background: rgba(15, 20, 26, 0.92); border: 1px solid #26b5c4; padding: 6px 10px; }
      .sr-dbg-label { font-size: 10px; font-weight: 800; color: #67e8f9; }
      .sr-select { background: #1e293b; color: #f8fafc; border: 1px solid rgba(255,255,255,0.2); font-size: 11px; padding: 3px 6px; }
    `;
    document.head.appendChild(style);
  }
}
