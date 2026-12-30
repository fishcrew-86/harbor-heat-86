import './gpsMinimap.css';
import { CONTROL_GROUPS, type ControlRow } from '../data/controls';
import { ControlTooltipTracker, type ControlTipId } from './controlTooltips';
import { CURFEW_BONUS, deliveryPay, inCurfew } from '../data/curfew';
import { formatSupplyHud } from '../sim/townSupply';
import { civilianCarName, isTrafficTheft } from '../sim/carTheft';
import { coolerPayLeft } from '../sim/freight';
import { FREIGHT_JOBS } from '../data/economyConfig';
import { saleValue } from '../sim/fishing';
import { offers, type Offer } from '../sim/storefront';
import { hirePrice, FLEET_ROUTES } from '../data/fleetConfig';
import type { FleetContract } from '../data/types';
import { ESSENTIALS, activeEssential, isEssential } from '../data/essentials';
import { cabRate, type TaxiAction } from '../sim/taxi';
import { cabCard } from './cabCard';
import type { StreetOrderAction } from '../sim/streetOrderRuns';
import { parcelIsPinned, parcelStep } from '../sim/storeParcel';
import { streetOrderJobKicker, streetOrderQuote } from '../sim/streetOrders';
import { launderTimeLeft } from '../modes/frontSafe';
import { crewMarkers } from './crewMarkers';
import { clearOfPanels } from './edgeArrow';
import './burnerPhone.css';
import './menuFeel.css';
import { fitToWindow } from './fitToWindow';
import { currentInterfaceScale } from './interfaceScale';
import { amountMoved, costMoney, listenForPresses, menuClosed, menuOpened, type Purse } from './menuFeel';
import { BurnerPhone } from './burnerPhone';
import { ItemScreenUI } from './itemScreens';
import { ITEM_TEMPLATES, UTILITY_TOOL_SHOP, handLabel } from '../data/itemConfig';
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
import { computeCargoLoadRatio, computePlaneCargoFactors } from '../sim/cargoWeight';
import { cardShowsSmuggleRun } from '../sim/jobCard';
import { STALL_SPEED } from '../sim/planePhysics';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { EXPOSURE_MAX, hiddenCashCap, equippedTools, hiddenCount, hideoutRaidChance, stashInTheOpen } from '../modes/economy';
import { formatTownClock, townHours, townWeekday } from '../sim/simClock';
import type { LockerAction, SimSnapshot } from '../sim/simulation';
import { guidePoint, hasNewText, TRUCK_PIN } from '../sim/welcomeTexts';
import { Vector3, type Camera } from 'three';
import type { QualityPresetId } from './graphicsQuality';
import {
  formatBannerHeadline,
  formatMinimalPrompt,
  formatRentFooter,
  formatSlotLabel,
  shouldShowIdleObjective,
  shouldShowOnFootHealth,
} from './hudMinimal';

export interface HudCallbacks {
  onToggleCamera: () => void;
  onProvokeChase: () => void;
  onSetDebugCamera: (target: DebugTargetId | null, angle: DebugAngleId) => void;
  onTaxi: (action: TaxiAction) => void;
  onStreetOrder: (action: StreetOrderAction, id: string) => void;
  /** False when the contract wasn't taken yet */
  onAcceptFreight: (index?: number) => boolean;
  onCancelJob: (kind: 'freight' | 'smuggle') => void;
  onPhoneMap: (point?: { label: string; x: number; z: number }) => void;
  /** The Texts app (#563) */
  onTexts: (action: 'read' | 'stop') => void;
  /** A button on the open item screen (#542) */
  onScreen: (action: string, key: string) => void;
  onSetQuality?: (id: QualityPresetId) => void;
}

/** Event-feed lines are shown for this long after they appear, fading out over the last EVENT_FADE_SEC. */
const EVENT_SHOW_SEC = 5;
const EVENT_FADE_SEC = 0.6;
/** How long a returning player sees the key-hint strip before it fades (#134) */
const HINT_SHOW_MS = 20_000;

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
  cutters: { name: 'CUT', path: 'M2 1 L6 5 L10 1 L10.6 2 L7 6.2 L9.6 11 L8 11.4 L6 7.4 L4 11.4 L2.4 11 L5 6.2 L1.4 2 Z' },
  crowbar: { name: 'CROW', path: 'M2 10 L8 4 Q9.5 2.5 11 4 L9.8 5.2 Q9.2 4.6 8.5 5.2 L3.2 10.5 Z M2 10 L1.2 11.2 L2.8 11 L3.2 10.5 Z' },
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

/** Context prompt: "[E] Do thing · [B] Other" -> keycaps, matching the bottom hint strip. */
const promptHtml = (text: string): string => {
  const formatted = esc(text)
    .replace(/\[\s*\/\s*\]/g, '<kbd>[</kbd><kbd>]</kbd>')
    .replace(/\[([A-Z0-9])\]\s*/g, '<kbd>$1</kbd>');
  return '<span class="sr-prompt-row">' + formatted
    .split(/\s+·\s+(?![^()]*\))/) // a "·" inside brackets belongs to its part
    .map((part) => `<span class="sr-prompt-part">${part}</span>`).join('') + '</span>';
};

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export class GameHUD {
  /** Cash already credited but not shown yet (the payout bills are still flying in); set each frame by the renderer. */
  private walletKey = '';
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
  readonly gpsCorner = document.createElement('div');
  private bottomRight: HTMLDivElement;
  private promptEl: HTMLDivElement;
  private printerCardEl = document.createElement('div');
  /** Seconds until the Gem Exchange's bell (#558), and the flash and arrow of being shot */
  private storeAlarmEl = document.createElement('div');
  private lockpickEl = document.createElement('div');
  private hurtEl = document.createElement('div');
  private hurts: number | undefined;
  private keyHints: HTMLDivElement;
  private helpModal: HTMLDivElement;
  private tipToastEl: HTMLDivElement;
  private tooltips = new ControlTooltipTracker();
  private lastTipSig = '';
  private hudStartMs = performance.now();
  public readonly phone: BurnerPhone;
  private phoneModal: HTMLDivElement;
  /** What a usable item opens with [E] (#542) */
  public readonly screens: ItemScreenUI;
  private debugBar: HTMLDivElement;

  public phoneOpen = false;
  private helpVisible = false;
  private debugVisible = false;
  private mapOpen = false;
  private sessionCount = 1;
  private lastHudMs: number | null = null;
  private idleVisibleSec = 0;
  private qualityTag = 'AUTO';
  private lastFps = 0;
  private gfxMetaEl: HTMLSpanElement | null = null;
  private latestSnap: SimSnapshot | null = null;
  private objSig = '';
  private shownCash: Purse | null = null;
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
    listenForPresses(this.root);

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
      <span class="sr-hint sr-hint-help"><kbd>H</kbd>Controls</span>
      ${showDebugButtons ? '<button class="sr-btn sr-btn-sm" id="sr-chase-btn">CHASE</button><button class="sr-btn sr-btn-sm" id="sr-dbg-btn">4-ANGLE [V]</button>' : ''}
    `;
    this.root.appendChild(this.keyHints);
    // First session: the hint strip stays. Returning players see it for a moment, then it shrinks to a small [H] Controls
    // keycap, which lists every key, and the strip comes back while the controls card is open (#134). ?sessions=N (captures) overrides the
    // count and shows the settled state at once.
    const forcedSessions = new URLSearchParams(globalThis.location?.search ?? '').has('sessions');
    this.sessionCount = countSession();
    if (this.sessionCount > 1) setTimeout(() => this.keyHints.classList.add('sr-keyhints-faded'), forcedSessions ? 0 : HINT_SHOW_MS);
    this.keyHints.querySelector('#sr-chase-btn')?.addEventListener('click', callbacks.onProvokeChase);
    this.keyHints.querySelector('#sr-dbg-btn')?.addEventListener('click', () => this.toggleDebugBar());

    // Center-bottom contextual prompt
    this.promptEl = document.createElement('div');
    this.promptEl.className = 'sr-prompt';
    this.printerCardEl.className = 'sr-printer-card';
    this.root.append(this.promptEl, this.printerCardEl);

    this.storeAlarmEl.className = 'sr-store-alarm';
    this.hurtEl.className = 'sr-hurt';
    this.root.append(this.hurtEl, this.storeAlarmEl);
    this.lockpickEl.className = 'sr-lockpick';
    this.lockpickEl.style.display = 'none';
    this.root.appendChild(this.lockpickEl);

    // Bottom-Left: 3 Physical Hand Slots + Utility Belt
    this.bottomLeft = document.createElement('div');
    this.bottomLeft.className = 'sr-panel sr-bottom-left';
    this.root.appendChild(this.bottomLeft);

    // Bottom-Right: Speedometer / Vehicle Class / Trunk / Chassis
    this.bottomRight = document.createElement('div');
    this.bottomRight.className = 'sr-panel sr-bottom-right';
    this.gpsCorner.className = 'sr-gps-corner';
    this.gpsCorner.appendChild(this.bottomRight);
    this.root.appendChild(this.gpsCorner);

    // === 1980s BRICK PHONE [P] ===
    this.phoneModal = document.createElement('div');
    this.phoneModal.className = 'sr-modal sr-phone-modal';
    this.phone = new BurnerPhone(this.phoneModal, city, callbacks, () => this.togglePhone(false));
    this.phoneModal.style.display = 'none';
    this.root.appendChild(this.phoneModal);

    // === ITEM SCREENS [E] ===
    const screenEl = document.createElement('div');
    this.root.appendChild(screenEl);
    this.screens = new ItemScreenUI(screenEl, callbacks.onScreen);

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
    const groupById = (id: string) => CONTROL_GROUPS.find((g) => g.id === id)?.rows ?? [];
    const renderKeys = (keys: string[]) => keys.map((k) => `<kbd class="sr-help-kbd">${esc(k)}</kbd>`).join('');
    const renderRows = (rows: readonly ControlRow[]) =>
      rows.map((r) => `<div class="sr-help-row"><span class="sr-help-keys">${renderKeys(r.keys)}</span><span class="sr-help-does">${esc(r.does)}</span></div>`).join('');
    const card = (title: string, accent: string, rows: readonly ControlRow[], extra = '') =>
      `<section class="sr-help-card" style="--card-accent:${accent}"><div class="sr-help-card-title">${title}</div>${renderRows(rows)}${extra}</section>`;
    const vehicleExtras = `
      <div class="sr-help-sub">BOAT &amp; PLANE</div>
      ${renderRows([
        { keys: ['W', 'S'], does: 'Boat throttle/reverse · Plane engine power' },
        { keys: ['↑', '↓'], does: 'Plane pitch (or move mouse)' },
        { keys: ['Space'], does: 'Boat tight turn · Plane wheel brakes' },
        { keys: ['G'], does: 'Plane: drop smuggling crate' },
      ])}
    `;
    this.helpModal = document.createElement('div');
    this.helpModal.className = 'sr-modal sr-help';
    this.helpModal.style.display = 'none';
    this.helpModal.innerHTML = `
      <div class="sr-modal-head">
        <span class="sr-help-title"><span>HARBOR HEAT '86 // FIELD MANUAL</span><span class="sr-help-tag">CONTROLS</span></span>
        <button class="sr-btn sr-btn-sm" id="sr-help-close">CLOSE [H]</button>
      </div>
      <div class="sr-help-gfx">
        <span class="sr-help-gfx-lbl">GRAPHICS</span>
        <div class="sr-help-gfx-btns">
          <button class="sr-btn sr-btn-sm" data-quality="low">LOW</button>
          <button class="sr-btn sr-btn-sm" data-quality="medium">MEDIUM</button>
          <button class="sr-btn sr-btn-sm" data-quality="high">HIGH</button>
        </div>
        <span class="sr-help-gfx-meta" id="sr-help-gfx-meta">-- FPS · AUTO</span>
      </div>
      <div class="sr-help-cards">
        <div class="sr-help-col">
          ${card('ON FOOT', '#ffd23f', groupById('foot'))}
          ${card('HIDEOUT &amp; PLACING', '#5be9c8', groupById('place'))}
        </div>
        <div class="sr-help-col">
          ${card('DRIVING &amp; VEHICLES', '#5ad8ff', groupById('car'), vehicleExtras)}
          ${card('MENUS &amp; CAMERA', '#f9a8d4', groupById('any'))}
        </div>
      </div>
      <div class="sr-help-tip"><b>FIELD TIP:</b> Cross any GREEN-gantry City Exit Bridge into the Outskirts to cool off Heat, or launch a fast Coupe off the Secret Canal Stunt Crossing (Neon Pier Docks, the star on your map).</div>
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

    // === FIRST-TIME CONTEXTUAL CONTROL TOOLTIP ===
    this.tipToastEl = document.createElement('div');
    this.tipToastEl.className = 'sr-tip-toast';
    this.tipToastEl.style.display = 'none';
    this.root.appendChild(this.tipToastEl);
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
    return this.phoneOpen || this.screens.isOpen || this.helpVisible;
  }

  public setMapOpen(open: boolean): void {
    this.mapOpen = open;
    if (open) this.tooltips.markSeen('map');
  }

  public markControlTipSeen(id: ControlTipId): void {
    this.tooltips.markSeen(id);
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

  /** After the window or the interface size changes: fit whatever is open */
  public fitMenus(): void {
    this.screens.fit();
    if (this.helpVisible) fitToWindow(this.helpModal, currentInterfaceScale());
  }

  public toggleHelp(force?: boolean): void {
    const was = this.helpVisible;
    this.helpVisible = force ?? !this.helpVisible;
    if (this.helpVisible !== was) (this.helpVisible ? menuOpened : menuClosed)();
    if (this.helpVisible) {
      this.tooltips.markSeen('help');
      this.togglePhone(false);
      this.callbacks.onScreen('close', '');
    }
    this.helpModal.style.display = this.helpVisible ? 'block' : 'none';
    this.keyHints.classList.toggle('sr-keyhints-help', this.helpVisible);
    this.fitMenus();
    if (this.helpVisible) this.refreshGfxMeta(true);
  }

  public toggleDebugBar(): void {
    this.debugVisible = !this.debugVisible;
    this.debugBar.style.display = this.debugVisible ? 'flex' : 'none';
    if (!this.debugVisible) this.callbacks.onSetDebugCamera(null, 'approach'); // never leave the player on a fixed camera
  }

  public togglePhone(force?: boolean): void {
    const was = this.phoneOpen;
    this.phoneOpen = force !== undefined ? force : !this.phoneOpen;
    if (this.phoneOpen !== was) (this.phoneOpen ? menuOpened : menuClosed)();
    if (this.phoneOpen) {
      this.tooltips.markSeen('phone');
      this.toggleHelp(false);
      this.callbacks.onScreen('close', '');
    }
    this.phoneModal.style.display = this.phoneOpen ? 'block' : 'none';
    if (this.phoneOpen && this.latestSnap) this.phone.open(this.latestSnap);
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
    const goal = guidePoint(snap.career, this.city, snap.localAgent);
    if (goal) {
      const dx = goal.x - snap.localAgent.pos.x;
      const dz = goal.z - snap.localAgent.pos.z;
      const dist = Math.hypot(dx, dz);
      const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
      relBearing = ((bearing - deg + 540) % 360) - 180;
      distStr = dist >= 1000 ? `${(dist / 1000).toFixed(1)} KM` : `${Math.round(dist)} M`;
    }

    // spots friends pinned (#398)
    const crewPins = crewMarkers(snap.peers, wp).flatMap(({ pin, color }) => pin ? [{
      color,
      rel: (((Math.atan2(pin.x - snap.localAgent.pos.x, snap.localAgent.pos.z - pin.z) * 180) / Math.PI - deg + 540) % 360) - 180,
    }] : []);

    setHtml(this.compassBar, `
      <div class="sr-cmp-row">
        <span class="sr-cardinal"><b>${cardinal}</b>${String(Math.round(deg) % 360).padStart(3, '0')}°</span>
        <span class="sr-district" title="${esc(snap.currentDistrict)}">${esc(shortDistrict(snap.currentDistrict))}</span>
        ${heat > 0 ? `<span class="sr-heat-wrap ${heat >= 3 ? 'sr-heat-hot' : ''} ${heatFlash ? 'sr-heat-flash' : ''}" title="${cooling ? `Police heat ${heat}/5: cooling in the Safe Zone` : `Police heat ${heat}/5`}"><span class="sr-heat-lbl">${heatLabel}</span>${heatPips}</span>` : ''}
        ${snap.inOutskirts ? '<span class="sr-zone sr-zone-safe">SAFE</span>' : ''}
      </div>
      ${this.renderTape(deg, relBearing, crewPins)}
    `);
    const alerts: string[] = [];
    if (now < this.coolingNoteUntil) alerts.push('<span class="sr-tag-mint">SAFE ZONE · HEAT COOLS</span>');
    if (snap.career.restedSec > 0) alerts.push(`<span class="sr-tag-neutral">RESTED ${Math.ceil(snap.career.restedSec)}s</span>`);
    if (snap.localAgent.masked) alerts.push('<span class="sr-tag-red">MASKED</span>');
    // Prominent arrest warning banner (#711)
    if (snap.career.bustedTimer > 0.2) {
      const pct = Math.min(100, Math.round((snap.career.bustedTimer / 3.5) * 100));
      alerts.push(`<span class="sr-tag-red sr-arrest-banner">GETTING ARRESTED — BREAK FREE! ${pct}% <span class="sr-arrest-bar"><i style="width:${pct}%"></i></span></span>`);
    }
    const stop = snap.policeStop;
    if (stop) {
      const label = stop.carId ? 'VEHICLE SEARCH' : 'POLICE SEARCH';
      alerts.push(stop.anchor
        ? `<span class="sr-tag-red">${label} · STAY STILL <progress max="1" value="${stop.progress.toFixed(2)}" style="width:96px;vertical-align:middle;accent-color:#ffd164"></progress></span>`
        : `<span class="sr-tag-red">POLICE · ${stop.carId ? 'PULL OVER' : 'STOP'} · ${Math.ceil(stop.pullOverSec)}s</span>`);
    }
    setHtml(this.compassAlerts, alerts.join(''));

    // Objective card: ultra-slim idle hint (auto-hides after 8 s on first session), compact active strip with the only distance readout.
    const briefEl = this.topLeft.querySelector('#sr-brief') as HTMLDivElement;
    const hour = townHours(snap.townClock);
    const fj = snap.career.activeFreightJob;
    const raid = snap.career.activeRaid;
    let objKicker = '';
    let objMain = '';
    let objSub = '';
    let objTone = 'idle';
    // A new player's first card (#563)
    if (hasNewText(snap.career)) {
      objKicker = 'NEW TEXT';
      objMain = 'Pick up your phone'; // the text itself says to press P
      objTone = 'job';
    }
    const run = snap.career.activeSmuggleRun;
    const airborne = Boolean(snap.localVehicle && VEHICLE_ARCHETYPES[snap.localVehicle.archetype].air && !snap.localVehicle.grounded);
    const street = snap.streetOrder;
    const parcel = parcelIsPinned(snap.career) ? parcelStep(snap) : null;
    if (street) {
      objKicker = streetOrderJobKicker(street);
      objMain = !street.pickedUp ? `Collect at the <b>${esc(street.supplierLabel)} dead-drop</b>`
        : `${street.handoff === 'meet' ? `Meet ${esc(street.buyerName)} at` : `Leave ${esc(street.buyerName)}'s package at`} <b>${esc(street.dropLabel)}</b>`;
      objSub = `${esc(street.itemLabel)} <span class="sr-obj-pay">$${streetOrderQuote(street, hour).toLocaleString()} CLEAN</span>`;
      objTone = 'job';
    } else if (run && cardShowsSmuggleRun(this.city, snap.career, airborne)) {
      // a smuggling run by air (#256, #6 hazards)
      const hz = snap.smuggleHazard;
      const doneDrops = run.delivered >= run.crates;
      objKicker = hz?.radarLocked
        ? `RADAR LOCK · ${hz.radarGraceLeft.toFixed(1)}s`
        : doneDrops && hz?.airstripHot && heat > 0
          ? 'AIRSTRIP HOT'
          : 'SMUGGLING RUN';
      if (doneDrops) {
        objMain = hz?.airstripHot && heat > 0
          ? 'Shake your Heat, then land at the <b>County Airstrip</b>'
          : 'Return to the <b>County Airstrip</b> to collect escrow';
        objSub = `All ${run.crates} delivered · <span class="sr-obj-pay">ESCROW $${(hz?.escrowCleanCash ?? 0).toLocaleString()} CLEAN</span>`;
      } else {
        objMain = airborne ? `<kbd class="sr-kbd-big">G</kbd> drops a crate over the <b>${esc(run.dropName)}</b>` : `Fly the crates to the <b>${esc(run.dropName)}</b>`;
        const escrowTxt = hz && hz.escrowCleanCash > 0 ? ` · ESCROW $${hz.escrowCleanCash.toLocaleString()}` : '';
        const radarTxt = hz?.radarLocked ? `<strong style="color:#f87171">DIVE &lt;${hz.ceilingM}m!</strong> · ` : '';
        objSub = `${radarTxt}${airborne && !hz?.radarLocked ? '<strong style="color:#fde68a;font-size:1.05em">Under 90 m &amp; 150 km/h</strong> · ' : ''}${run.delivered}/${run.crates} delivered${escrowTxt} <span class="sr-obj-pay">$${deliveryPay(run.payPerCrate, hour).toLocaleString()} CLEAN / CRATE</span>`;
      }
      if (snap.smuggleCratesGone && !doneDrops) {
        objMain = 'Crates lost: re-buy at a <b>hangar office</b>';
        objSub = `${run.delivered}/${run.crates} delivered to the ${esc(run.dropName)} · $1,000 Clean / crate`;
      }
      objTone = hz?.radarLocked || (doneDrops && hz?.airstripHot && heat > 0) ? 'alert' : 'job';
    } else if (fj) {
      const stop = fj.pickedUp ? fj.dropoffNodeId : fj.pickupNodeId;
      const target = this.city.freightNodes.find(n => n.id === stop)?.name ?? wp?.label ?? '';
      const verb = fj.kind === 'taxi' ? (fj.pickedUp ? 'Drop off' : 'Pick up fare') : fj.pickedUp ? 'Deliver' : 'Pick up';
      objKicker = 'FREIGHT';
      if (fj.kind === 'pallet') {
        const offer = FREIGHT_JOBS[fj.offerIndex ?? 0];
        const remaining = Math.ceil(offer.deadline - (fj.transitSec ?? 0));
        const budget = Math.ceil(offer.routeMeters - (fj.traveled ?? 0));
        objKicker = fj.pickedUp ? `${remaining > 0 ? remaining + 's' : 'LATE'} · ${budget >= 0 ? budget + 'm' : 'DETOUR'}`
          : offer.cargo === 'heavy' ? 'TRUCK · 2 LOADS' : 'VAN / TRUCK';
        if (offer.illegal) {
          objKicker = !fj.pickedUp ? 'ILLEGAL LOAD'
            : remaining > 0 ? `COLD FOR ${remaining}s` : 'PAY FALLING';
        }
      }
      const coldShare = coolerPayLeft(fj, snap.items); // watch the pay melt away, by warmth and knocks
      objMain = `${verb} · <b>${esc(target || 'destination')}</b>`;
      objSub = `${esc(prettyRoute(fj.title))} <span class="sr-obj-pay">$${(fj.kind === 'pallet' ? deliveryPay(fj.payoutClean * coldShare, hour) : fj.payoutClean).toLocaleString()}</span>${coldShare < 1 ? ` <s>$${deliveryPay(fj.payoutClean, hour).toLocaleString()}</s>` : ''}`;
      if (snap.taxi) {
        const card = cabCard(snap.taxi, fj, cabRate(snap));
        objKicker = card.kicker;
        objSub = card.sub;
      }
      if (!fj.pickedUp && fj.kind === 'pallet' && wp?.label === TRUCK_PIN) {
        objKicker = 'FIRST, A TRUCK';
        objMain = goal?.exit ? 'Way out: <b>the garage door</b>' : `Get in the <b>${esc(TRUCK_PIN)}</b>`;
        objSub = goal?.exit ? `Then get in the ${esc(TRUCK_PIN)}` : `Then pick up at ${esc(target)}`;
      }
      objTone = 'job';
    } else if (this.deliveryBeat) {
      objKicker = 'FREIGHT';
      objMain = this.deliveryBeat === 'unloading' ? 'Unloading…' : '<b>Delivered</b>';
      objTone = 'job';
    } else if (parcel) {
      // a laptop order on its way home (#672)
      objKicker = `YOUR ORDER${parcel.car ? ` · IN YOUR ${parcel.car.toUpperCase()}` : ''}`;
      objMain = `${esc(parcel.text)} <b>${esc(parcel.spot)}</b>`;
      objSub = `${esc(parcel.name)}${snap.career.order?.illicit ? ' · illicit' : ''}`;
      objTone = 'job';
    } else if (wp) {
      objKicker = 'WAYPOINT';
      objMain = `<b>${esc(wp.label)}</b>`;
      objTone = 'job';
    }
    const modalOpen = this.phoneOpen || this.screens.isOpen || this.helpVisible || this.mapOpen;
    if (objTone === 'idle' && !raid && !modalOpen && this.root.style.display !== 'none') {
      if (this.lastHudMs !== null) this.idleVisibleSec += Math.min(0.25, Math.max(0, (now - this.lastHudMs) / 1000));
    }
    this.lastHudMs = now;
    const showBrief = objTone !== 'idle' || Boolean(raid) || (!modalOpen && shouldShowIdleObjective(this.idleVisibleSec, this.sessionCount));
    briefEl.style.display = showBrief ? '' : 'none';
    const navHtml = relBearing !== null && objTone !== 'idle' ? `<span class="sr-obj-nav">${distStr}</span>` : '';
    briefEl.className = `sr-brief sr-obj-${objTone}`;
    if (objTone === 'idle' && !raid) {
      setHtml(briefEl, `<div class="sr-obj-idle-line"><kbd>P</kbd> Find work</div>`);
    } else {
      setHtml(briefEl, `
        <div class="sr-obj-head"><span class="sr-obj-kicker">${objKicker}</span>${navHtml}</div>
        <div class="sr-obj-main">${objMain}</div>
        ${objSub ? `<div class="sr-obj-sub">${objSub}</div>` : ''}
        ${run && fj ? `<div class="sr-obj-sub">Also open: ${objKicker !== 'SMUGGLING RUN' ? 'Smuggling run' : fj.kind === 'taxi' ? 'Cab fare' : 'Freight'} · see Journal on <kbd>P</kbd></div>` : ''}
        ${raid ? `<div class="sr-obj-raid">RAID · ${esc(raid.frontName)} · ${Math.ceil(raid.timeRemainingSec)}s</div>` : ''}
      `);
    }
    // A changed objective flashes the card itself instead of repeating it in the feed
    const objSig = fj?.kind === 'pallet' && objTone === 'job'
      ? `${fj.id}|${fj.pickedUp}|${objMain}`
      : street ? `${street.id}|${objMain}`
      : `${objKicker}|${objMain}`;
    if (objSig !== this.objSig) {
      const first = this.objSig === '';
      if (!first && objTone !== 'idle') briefEl.animate?.([{ filter: 'brightness(1.6)' }, { filter: 'brightness(1)' }], { duration: 300, easing: 'ease-out' });
      this.objSig = objSig;
    }

    // Alert banner: newest bridge-lockdown / raid line, shown briefly under the compass
    const banner = snap.hud.eventLog.find((e) => isBannerEvent(e.text) && e.age < BANNER_SHOW_SEC);
    const bannerSig = banner ? String(banner.id) : '';
    if (bannerSig !== this.bannerSig) {
      this.bannerSig = bannerSig;
      if (banner) {
        const [head, tail] = banner.text.split(/\s+—\s+/);
        setHtml(this.bannerEl, `<span class="sr-banner-head">${esc(formatBannerHeadline(head))}</span>${tail ? `<span class="sr-banner-tail">${esc(tail)}</span>` : ''}`);
        this.bannerEl.animate?.([{ transform: 'translateX(-50%) scaleX(0.85)', opacity: 0 }, { transform: 'translateX(-50%) scaleX(1)', opacity: 1 }], { duration: 180, easing: 'ease-out' });
      }
    }
    this.bannerEl.style.display = banner ? 'flex' : 'none';
    if (banner) this.bannerEl.style.opacity = Math.max(0, Math.min(1, (BANNER_SHOW_SEC - banner.age) / BANNER_FADE_SEC)).toFixed(2);

    // Event feed: newest 2 compact lines, 5 s TTL. Suppress "Placed ..." lines while an item screen is open.
    const logEl = this.topLeft.querySelector('#sr-log') as HTMLDivElement;
    const feed: { text: string; tone: string; age: number; count: number }[] = [];
    for (const e of snap.hud.eventLog) {
      if (e.age >= EVENT_SHOW_SEC || (fj && e.text.startsWith('ACCEPTED CONTRACT')) || e.text.startsWith('Welcome to') || isBannerEvent(e.text)) continue;
      if (snap.screen && /^Placed\s/.test(e.text)) continue;
      const text = feedText(e.text);
      if (!text) continue;
      const same = feed.find((f) => f.text === text);
      if (same) same.count++;
      else feed.push({ text, tone: e.tone, age: e.age, count: 1 });
    }
    setHtml(logEl, feed
      .slice(0, 2)
      .map((e) => {
        const op = Math.max(0, Math.min(1, (EVENT_SHOW_SEC - e.age) / EVENT_FADE_SEC));
        return `<div class="sr-log-item sr-tone-${e.tone}" style="opacity:${op.toFixed(2)}">${esc(e.text)}${e.count > 1 ? ` <b class="sr-log-count">×${e.count}</b>` : ''}</div>`;
      })
      .join(''));

    // Top-Right wallet: crisp tabular sans, bright readable clock, spelled-out CLEAN / DIRTY (no C/D or 7-seg SVGs).
    const metaEl = this.topRight.querySelector('#sr-top-meta') as HTMLDivElement;
    const paused = snap.career.clockPausedInOutskirts;
    const clock = formatTownClock(snap.townClock);
    const { weekday } = townWeekday(snap.townClock);
    setHtml(metaEl, `<div class="sr-top-clock"><span>${weekday}</span><span class="sr-clock" id="sr-clock">${clock}</span></div>`);

    const fundsEl = this.topRight.querySelector('#sr-funds') as HTMLDivElement;
    const debt = snap.career.loanSharkDebt;
    const cleanCash = Math.max(0, snap.career.cleanCash - this.cashDisplayHold.clean);
    const dirtyCash = Math.max(0, snap.career.dirtyCash - this.cashDisplayHold.dirty);
    const compact = (value: number) => value < 1e6 ? '$' + value.toLocaleString() : '$' + (value / 1e6).toFixed(1) + 'M';
    const clean = compact(cleanCash);
    const dirty = compact(dirtyCash);
    const safe = [`<span class="sr-safe-clean">BANK $${snap.career.bankCash.toLocaleString()}</span>`];
    const openStash = stashInTheOpen(snap.career, this.city);
    const hiddenStash = snap.career.safeDirtyCash;
    if (hiddenStash > 0) safe.push(`<span class="sr-safe-dirty">HIDDEN $${hiddenStash.toLocaleString()}</span>`);

    const walletKey = `${snap.career.cleanCash}|${snap.career.dirtyCash}|${snap.career.bankCash}|${hiddenStash}|${openStash}|${debt}`;
    if (this.walletKey && (this.walletKey !== walletKey || this.cashDisplayHold.clean || this.cashDisplayHold.dirty)) this.walletOpenUntil = now + 4000;
    this.walletKey = walletKey;
    const expanded = now < this.walletOpenUntil;
    const rentText = formatRentFooter(snap.career.dailyRent, paused, expanded);
    const foot: string[] = [];
    if (rentText) foot.push(`<span class="${paused ? 'sr-clk-stop' : ''}">${rentText}</span>`);
    if (debt > 0) foot.push(`<span class="sr-debt">OWED $${debt.toLocaleString()}</span>`);
    if (snap.peerCount > 1) foot.push(`<span>${snap.peerCount} CREW</span>`);

    const exposure = snap.career.exposure;
    const raidPct = Math.round(hideoutRaidChance(snap.career) * 100);
    const supplyJob = street
      ? { kind: 'street' as const }
      : fj?.kind === 'taxi'
        ? { kind: 'taxi' as const }
        : fj?.kind === 'pallet'
          ? { kind: 'freight' as const, illegal: Boolean(FREIGHT_JOBS[fj.offerIndex ?? 0]?.illegal) }
          : null;
    const supplyHud = formatSupplyHud(snap.career.townSupply, snap.career.day, supplyJob);
    const extraRows = [
      supplyHud ? `<div class="sr-meta-row" title="${esc(supplyHud.title)}"><span>${esc(supplyHud.label)}</span><b>${esc(supplyHud.value)}</b></div>` : '',
      exposure > 0 || heat >= 5 ? `<div class="sr-meta-row ${exposure >= 6 || raidPct >= 30 ? 'sr-meta-hot' : ''}"><span>EXPOSURE</span><b>${exposure}/${EXPOSURE_MAX} · ${raidPct}%</b></div>` : '',
      inCurfew(hour) ? `<div class="sr-meta-row sr-meta-curfew"><span>CURFEW</span><b>+${CURFEW_BONUS}% CARGO</b></div>` : '',
      snap.career.hideoutRaidAtSec !== null ? `<div class="sr-meta-row sr-meta-hot"><span>RAID TODAY</span><b>HIDE IT</b></div>` : '',
      openStash > 0 ? `<div class="sr-meta-row"><span>STASH OPEN</span><b>$${openStash.toLocaleString()}</b></div>` : '',
    ].join('');

    setHtml(fundsEl, `
      <div class="sr-lcd">
        <div class="sr-lcd-row"><span class="sr-lcd-lbl sr-lbl-clean">CLEAN</span><span class="sr-cash sr-cash-clean">${clean}</span></div>
        <div class="sr-lcd-row"><span class="sr-lcd-lbl sr-lbl-dirty">DIRTY</span><span class="sr-cash sr-cash-dirty">${dirty}</span></div>
      </div>
      ${expanded ? `<div class="sr-fund-safe">${safe.join('')}</div>` : ''}
      ${foot.length ? `<div class="sr-fund-foot">${foot.join('')}</div>` : ''}
      ${extraRows}
    `);
    // paying shows on the wallet too; being paid already has its own show (feedbackFx.ts)
    const shownCash = { clean: cleanCash, dirty: dirtyCash, bank: snap.career.bankCash };
    if (this.shownCash && costMoney(this.shownCash, shownCash)) {
      if (cleanCash < this.shownCash.clean) amountMoved(fundsEl.querySelector('.sr-cash-clean'), 'down');
      if (dirtyCash < this.shownCash.dirty) amountMoved(fundsEl.querySelector('.sr-cash-dirty'), 'down');
    }
    this.shownCash = shownCash;

    const card = snap.printerCard;
    this.printerCardEl.style.opacity = card && !this.isAnyModalBlockingPointer() && !this.mapOpen ? '1' : '0';
    if (card) {
      const [state, tone] = PRINTER_STATUS[card.status];
      setHtml(this.printerCardEl, `
        <div class="sr-prn-head"><span>${esc(card.name)}</span><span class="sr-prn-state ${tone}">${state}</span></div>
        <div class="sr-bar"><div class="sr-bar-fill sr-fill-green" style="width:${Math.round((card.printedToday / card.dailyMax) * 100)}%"></div></div>
        <div class="sr-prn-row"><span>TODAY $${card.printedToday.toLocaleString()} / $${card.dailyMax.toLocaleString()}</span><b class="sr-prn-cash">INSIDE $${card.stored.toLocaleString()}</b></div>
      `);
    }

    const modalBlocking = this.isAnyModalBlockingPointer() || this.mapOpen;
    const isPlacement = Boolean(snap.contextPrompt?.startsWith('PLACEMENT MODE:'));
    this.keyHints.classList.toggle('sr-hide-hints', isPlacement);
    this.promptEl.classList.toggle('sr-placement-bar', isPlacement);
    if (snap.contextPrompt && !modalBlocking) {
      const bar = snap.robProgress === null ? '' : `<div class="sr-prn-hold"><div style="width:${Math.round(snap.robProgress * 100)}%"></div></div>`;
      const promptText = formatMinimalPrompt(snap.contextPrompt, Boolean(card));
      setHtml(this.promptEl, promptHtml(promptText) + bar);
      this.promptEl.style.opacity = '1';
    } else {
      this.promptEl.style.opacity = '0';
    }

    const alarmSec = snap.storeAlarmSec;
    this.storeAlarmEl.style.display = alarmSec === null ? 'none' : 'flex';
    if (alarmSec !== null) setHtml(this.storeAlarmEl, `<span>ALARM IN</span><b>${Math.ceil(alarmSec)}</b>`);
    const { hurts = 0, hurtFrom, pos, yaw } = snap.localAgent;
    if (this.hurts !== undefined && hurts > this.hurts && hurtFrom) {
      const turn = yaw - Math.atan2(hurtFrom.x - pos.x, hurtFrom.z - pos.z); // clockwise on screen from straight ahead
      setHtml(this.hurtEl, `<i style="transform:rotate(${turn.toFixed(2)}rad)"></i>`);
      this.hurtEl.getAnimations().forEach((a) => a.cancel());
      this.hurtEl.animate([{ opacity: 1 }, { opacity: 0.85, offset: 0.35 }, { opacity: 0 }], { duration: 900 });
    }
    this.hurts = hurts;

    // Bottom-Left: single compact row with dedicated [X] MASK indicator and nowrap hand slots
    const itemMap = new Map<string, ItemEntity>(snap.items.map((i) => [i.id, i]));
    const slotHtml = snap.localAgent.slots
      .map((id, idx) => {
        const it = id ? itemMap.get(id) : null;
        const active = idx === snap.localAgent.activeSlot;
        let sub = '—';
        if (it) {
          if (isGun(it.kind)) sub = !snap.localAgent.masked ? formatSlotLabel('Hidden · Hold [X]') : `${snap.localAgent.reload?.gunId === it.id ? 'Reloading' : gunAmmoText(it)} · ${it.suppressor === 'fitted' ? 'Silent ' : ''}${GUNS[it.kind].shortLabel}`;
          else sub = formatSlotLabel(handLabel(it));
        }
        return `<div class="sr-slot ${active ? 'sr-slot-active' : ''} ${it ? '' : 'sr-slot-empty'}"><span class="sr-slot-num">${idx + 1}</span><span class="sr-slot-label">${esc(sub)}</span></div>`;
      })
      .join('');

    const catches = snap.career.catches;
    const beltSvg = (k: UtilityToolId) => `<svg class="sr-belt-ico" viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="${BELT_ICONS[k].path}"/></svg>`;
    const beltBadges = (Object.keys(snap.localAgent.utilityBelt) as UtilityToolId[])
      .filter((k) => k !== 'mask' && snap.localAgent.utilityBelt[k] && BELT_ICONS[k] && !(k === 'drill' && snap.drillOut)) // it's on the safe (#558)
      .map((k) => `<span class="sr-belt-chip" title="${BELT_ICONS[k].name}">${beltSvg(k)}${BELT_ICONS[k].name}</span>`)
      .join('');
    const maskChip = `<span class="sr-mask-chip ${snap.localAgent.masked ? 'sr-mask-on' : ''}" title="Hold [X] to ${snap.localAgent.masked ? 'remove mask inside hideout' : 'mask up'}">${beltSvg('mask')}HOLD <kbd>X</kbd> MASK</span>`;

    // Hands can't be used in a car or while placing hideout items
    this.bottomLeft.classList.toggle('sr-drive-hide', Boolean(snap.localVehicle) || isPlacement);
    setHtml(this.bottomLeft, `
      <div class="sr-hands-meta">${maskChip}${beltBadges ? `<span class="sr-belt">${beltBadges}</span>` : ''}${catches.length ? `<span class="sr-catch">Catch ${catches.length} fish · $${saleValue(snap.career).toLocaleString()}</span>` : ''}</div>
      <div class="sr-slots">${slotHtml}</div>
    `);

    // Bottom-Right: slim vehicle telemetry, or on-foot HP bar ONLY when damaged / wanted / masked
    const v = snap.localVehicle;
    if (v) {
      const spec = VEHICLE_ARCHETYPES[v.archetype];
      const kmh = Math.round(Math.abs(v.speed) * 3.6);
      const gearLabel = v.gear === -1 ? 'R' : String(v.gear);
      const hpPct = Math.round((v.health / v.maxHealth) * 100);
      const stalling = spec.air && !v.disabled && !v.grounded && v.speed < STALL_SPEED * computePlaneCargoFactors(computeCargoLoadRatio(v)).stallSpeedScale + 3; // a load stalls sooner
      const hz = snap.smuggleHazard;
      const radarBadge = spec.air && hz?.radarLocked ? `<span class="sr-tag-red">RADAR ${hz.radarGraceLeft.toFixed(1)}s</span>` : '';
      this.bottomRight.style.display = 'block';
      this.bottomRight.className = 'sr-panel sr-bottom-right';
      setHtml(this.bottomRight, `
        <div class="sr-veh-head"><span>${esc(isTrafficTheft(v) ? civilianCarName(v.archetype) : spec.name)}</span>${radarBadge || (stalling ? '<span class="sr-tag-red sr-stall">STALL</span>' : `<span class="sr-veh-cap">${spec.air ? 'CARGO' : 'TRUNK'} ${v.trunkSlots.length}/${spec.trunkCapacity}</span>`)}</div>
        <div class="sr-speed-row"><span class="sr-speed">${kmh}</span><span class="sr-unit">km/h</span>${v.disabled ? '' : spec.air
          ? `<span class="sr-air-stats">ALT ${Math.max(0, Math.round(v.pos.y))}m · PWR ${Math.round((v.power ?? 0) * 100)}%</span>`
          : `<span class="sr-gear">G${gearLabel}</span>`}${v.hasRamBumper ? '<span class="sr-tag-gold">RAM</span>' : ''}${v.disabled ? '<span class="sr-tag-red">DISABLED</span>' : ''}</div>
        <div class="sr-bar-row"><span>ARMOR</span><div class="sr-bar"><div class="sr-bar-fill sr-fill-green" style="width:${hpPct}%"></div></div></div>
        ${snap.radioSting ? `<div class="sr-radio-sting" style="margin-top:4px;font:700 10px/1.2 var(--hh-ui);color:#fde68a">ON AIR · ${esc(snap.radioSting)}</div>` : ''}
      `);
    } else {
      const hp = Math.round(snap.localAgent.health);
      const showHp = shouldShowOnFootHealth(hp, heat, snap.localAgent.masked);
      this.bottomRight.style.display = showHp ? 'block' : 'none';
      this.bottomRight.className = 'sr-panel sr-bottom-right sr-hp-only';
      if (showHp) {
        setHtml(this.bottomRight, `
          <div class="sr-bar-row"><span>HP ${hp}%</span><div class="sr-bar"><div class="sr-bar-fill ${hp <= 35 ? 'sr-fill-red' : 'sr-fill-green'}" style="width:${Math.max(0, Math.min(100, hp))}%"></div></div></div>
        `);
      }
    }

    // 3-tumbler car lockpick minigame overlay (#723)
    const lp = snap.carLockpick;
    if (lp) {
      this.lockpickEl.style.display = 'flex';
      const pips = Array.from({ length: lp.totalTumblers }, (_, i) =>
        `<span class="sr-lp-pip ${i < lp.tumbler ? 'is-done' : ''}"></span>`).join('');
      const leftPct = Math.max(0, (lp.targetCenter - lp.targetHalf) * 100).toFixed(1);
      const widthPct = Math.min(100, lp.targetHalf * 200).toFixed(1);
      const cursorPct = Math.max(0, Math.min(100, lp.cursor * 100)).toFixed(1);
      setHtml(this.lockpickEl, `
        <div class="sr-lp-title">LOCKPICKING ${esc(lp.vehicleLabel.toUpperCase())}</div>
        <div class="sr-lp-pips">${pips}<span class="sr-lp-count">${lp.tumbler}/${lp.totalTumblers}</span></div>
        <div class="sr-lp-track">
          <div class="sr-lp-sweet" style="left:${leftPct}%;width:${widthPct}%"></div>
          <div class="sr-lp-pin" style="left:${cursorPct}%"></div>
        </div>
        <div class="sr-lp-help"><kbd>SPACE</kbd>/<kbd>E</kbd> Strike Pin · <kbd>G</kbd> Smash Window (30s Alarm)</div>
      `);
    } else {
      this.lockpickEl.style.display = 'none';
    }

    // Live-refresh modals whenever state changes
    if (this.phoneOpen) this.phone.update(snap);
    this.screens.update(snap);

    // First-time contextual control tooltip (never overlaps modals/map/screens)
    const tipBlocked = this.helpVisible || this.phoneOpen || this.mapOpen || Boolean(snap.screen) || !snap.localAgent.alive || alarmSec !== null || Boolean(snap.contextPrompt?.startsWith('PLACEMENT MODE:'));
    const nowSec = Math.max(0, (now - this.hudStartMs) / 1000);
    const tip = this.tooltips.update(snap, nowSec, tipBlocked);
    const tipSig = tip ? tip.id : '';
    if (tipSig !== this.lastTipSig) {
      this.lastTipSig = tipSig;
      if (tip) {
        const keyHtml = tip.keys.map((k) => `<kbd class="sr-tip-kbd">${esc(k)}</kbd>`).join('');
        this.tipToastEl.innerHTML = `<span class="sr-tip-keys">${keyHtml}</span><span class="sr-tip-body"><b>${esc(tip.title)}</b><small>${esc(tip.detail)}</small></span><button type="button" class="sr-tip-close" aria-label="Dismiss tip">&times;</button>`;
        this.tipToastEl.querySelector('.sr-tip-close')?.addEventListener('click', () => {
          this.tooltips.dismissActive(Math.max(0, (performance.now() - this.hudStartMs) / 1000));
          this.lastTipSig = '';
          this.tipToastEl.style.display = 'none';
        });
        this.tipToastEl.style.display = 'flex';
      } else {
        this.tipToastEl.style.display = 'none';
      }
    }
  }

  /** Heading tape: ±75° of ticks around the current heading, with the objective as a large chevron (clamped to the edge when outside the tape). */
  private renderTape(deg: number, rel: number | null, crewPins: { color: string; rel: number }[]): string {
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
    for (const pin of crewPins) {
      const at = Math.max(-half + 3, Math.min(half - 3, pin.rel));
      parts.push(`<span class="sr-tape-crew" style="left:${(((at + half) / span) * 100).toFixed(2)}%;color:${pin.color}"><svg viewBox="0 0 10 14"><path d="M5 13 L1.2 7 A4.2 4.2 0 1 1 8.8 7 Z" fill="currentColor" stroke="#05020a" stroke-width="1"/></svg></span>`);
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
    const wp = snap && guidePoint(snap.career, this.city, snap.localAgent);
    const host = this.root.parentElement;
    if (!snap || !wp || !host || this.root.style.display === 'none' || this.isAnyModalBlockingPointer() || this.mapOpen) {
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
        setHtml(this.edgeArrow, `<span class="sr-edge-arrow"><svg viewBox="0 0 24 24"><path d="M12 22 L3 5 L12 9.5 L21 5 Z" fill="currentColor" stroke="#11131a" stroke-width="1.6" stroke-linejoin="round"/></svg></span><span class="sr-edge-dist">${name}${distStr}</span>`);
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
    // Clamp onto an inset rectangle that keeps clear of the compact compass and bottom bars
    const left = 36;
    const right = W - 36;
    const z = currentInterfaceScale();
    const top = 66 * z;
    const bottom = H - 108 * z;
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
    const corner = this.gpsCorner.getBoundingClientRect();
    const py = clearOfPanels(px, cy + uy * t, this.topRight.getBoundingClientRect(), corner);
    const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
    this.edgeArrow.classList.remove('sr-edge-pin', 'sr-edge-side', 'sr-edge-pulse');
    this.edgeArrow.style.removeProperty('--pin-scale');
    this.edgeArrow.style.display = 'flex';
    this.edgeArrow.style.left = `${px.toFixed(0)}px`;
    this.edgeArrow.style.top = `${py.toFixed(0)}px`;
    // Chevron-only when off-screen so distance lives only once on the Objective Card
    setHtml(this.edgeArrow, `<span class="sr-edge-arrow" style="transform:rotate(${angle.toFixed(1)}deg)"><svg viewBox="0 0 24 24"><path d="M22 12 L5 3 L9.5 12 L5 21 Z" fill="currentColor" stroke="#11131a" stroke-width="1.6" stroke-linejoin="round"/></svg></span>`);
  }

  private injectStyles(): void {
    if (document.getElementById('sr-hud-styles')) return;
    const style = document.createElement('style');
    style.id = 'sr-hud-styles';
    style.textContent = `
      * { box-sizing: border-box; }
      html, body, #app { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #14171c; font-family: 'Segoe UI', 'Inter', system-ui, monospace; }
      .sr-hud {
        --hh-panel: rgba(12, 14, 20, 0.68);
        --hh-hairline: rgba(255, 255, 255, 0.12);
        --hh-blur: blur(6px);
        --hh-ink: #f3f5fa;
        --hh-dim: rgba(243, 245, 250, 0.68);
        --hh-gold: #ffd23f;
        --hh-pink: #ff5c8a;
        --hh-cyan: #57d6ff;
        --hh-mint: #52f0b0;
        --hh-red: #ff5a6e;
        --hh-purple: #b06bff;
        --hh-void: #12151d;
        --hh-ui: 'Segoe UI', 'Inter', system-ui, -apple-system, sans-serif;
        --hh-label: 'Bahnschrift', 'DIN Alternate', 'Segoe UI', sans-serif;
        --hh-display: 'Arial Black', 'Helvetica Neue', Impact, sans-serif;
        --hh-mono: 'Consolas', 'Lucida Console', 'Courier New', monospace;
        font-family: var(--hh-ui);
        font-variant-numeric: tabular-nums;
      }
      .sr-hud kbd { display: inline-block; min-width: 16px; padding: 1px 4px; margin: 0 2px; border-radius: 3px; background: rgba(255,255,255,0.16); border: 1px solid rgba(255,255,255,0.28); color: #f8fafc; font: 700 10.5px/1.15 var(--hh-ui); text-align: center; vertical-align: 1px; }
      .sr-vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

      /* Minimalist translucent perimeter scrims: crisp hairline borders, soft blur, zero scanlines or offset slabs */
      .sr-panel, .sr-brief, .sr-compass {
        position: absolute;
        background: var(--hh-panel);
        backdrop-filter: var(--hh-blur);
        -webkit-backdrop-filter: var(--hh-blur);
        border: 1px solid var(--hh-hairline);
        border-radius: 4px;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.28);
      }
      .sr-panel, .sr-brief { padding: 6px 9px; overflow: hidden; }

      .sr-compass { top: 10px; left: 50%; transform: translateX(-50%); width: min(360px, calc(100vw - 440px)); padding: 0; overflow: hidden; }
      .sr-cmp-row { display: flex; align-items: center; gap: 8px; height: 22px; padding: 0 8px; white-space: nowrap; font-size: 11px; }
      .sr-cardinal { flex: 0 0 auto; display: flex; align-items: baseline; gap: 3px; color: var(--hh-gold); font-weight: 700; letter-spacing: 0.02em; }
      .sr-cardinal b { font-size: 11.5px; }
      .sr-district { flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--hh-ink); font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; font-size: 10.5px; }
      .sr-heat-wrap { flex: 0 0 auto; display: flex; align-items: center; gap: 2px; }
      .sr-heat-lbl { font: 700 10px/1 var(--hh-ui); letter-spacing: 0.08em; color: var(--hh-gold); margin-right: 2px; padding: 1px 3px; border-radius: 2px; }
      .sr-heat-hot .sr-heat-lbl { color: var(--hh-red); }
      .sr-heat-pip { width: 6px; height: 8px; border-radius: 1px; border: 1px solid var(--pip); opacity: 0.35; }
      .sr-heat-on { background: var(--pip); opacity: 1; }
      .sr-zone { flex: 0 0 auto; font: 700 10px/1 var(--hh-ui); letter-spacing: 0.08em; padding: 2px 5px; border-radius: 2px; }
      .sr-zone-safe { background: rgba(82, 240, 176, 0.2); color: var(--hh-mint); border: 1px solid rgba(82, 240, 176, 0.45); }
      .sr-heat-flash .sr-heat-lbl { background: var(--hh-red); color: #fff; }
      .sr-tape { position: relative; height: 12px; border-top: 1px solid rgba(255,255,255,0.08); overflow: hidden; }
      .sr-tape-tick { position: absolute; bottom: 0; width: 1px; height: 3px; background: rgba(243,245,250,0.32); }
      .sr-tape-lbl { position: absolute; top: 1px; transform: translateX(-50%); font: 600 10px/1 var(--hh-ui); color: rgba(243,245,250,0.68); letter-spacing: 0.04em; }
      .sr-tape-major { color: var(--hh-ink); font-weight: 700; }
      .sr-tape-center { position: absolute; left: 50%; bottom: 0; width: 0; height: 0; margin-left: -3px; border-left: 3px solid transparent; border-right: 3px solid transparent; border-bottom: 3px solid var(--hh-gold); }
      .sr-tape-obj { position: absolute; top: 0; height: 12px; margin-left: -5px; color: var(--hh-gold); }
      .sr-tape-crew { position: absolute; top: 0; margin-left: -4px; }
      .sr-tape-crew svg { display: block; width: 9px; height: 12px; }
      .sr-tape-obj svg { display: block; width: 10px; height: 11px; flex: 0 0 10px; }
      .sr-tape-obj-off svg { animation: sr-blink 1s steps(2) infinite; }
      @keyframes sr-blink { 50% { opacity: 0.35; } }
      .sr-compass-alerts { position: absolute; top: 50px; left: 50%; transform: translateX(-50%); display: flex; gap: 5px; pointer-events: none; }
      .sr-banner { position: absolute; top: 76px; left: 50%; transform: translateX(-50%); display: none; align-items: center; gap: 8px; padding: 5px 12px; background: rgba(20, 12, 16, 0.84); backdrop-filter: var(--hh-blur); border: 1px solid rgba(255, 90, 110, 0.55); border-radius: 4px; white-space: nowrap; pointer-events: none; box-shadow: 0 4px 14px rgba(0,0,0,0.35); }
      .sr-banner-head { color: #ff6b7d; font: 800 12px/1 var(--hh-ui); letter-spacing: 0.08em; }
      .sr-banner-tail { color: var(--hh-ink); font: 600 11px/1 var(--hh-ui); letter-spacing: 0.06em; opacity: 0.9; }

      .sr-edge { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 2px; pointer-events: none; color: var(--hh-gold); }
      .sr-edge-pin { transform: translate(-50%, -100%) scale(var(--pin-scale, 1)); transform-origin: 50% 100%; flex-direction: column-reverse; }
      .sr-edge-pin.sr-edge-side { flex-direction: row; transform: translate(-18px, -100%) scale(var(--pin-scale, 1)); gap: 5px; align-items: flex-start; }
      .sr-edge-pin.sr-edge-pulse .sr-edge-arrow { animation: sr-pin-pop 0.55s ease-in-out infinite; }
      @keyframes sr-pin-pop { 50% { transform: scale(1.14); } }
      .sr-edge-name { color: var(--hh-gold); text-transform: uppercase; }
      .sr-edge-arrow { display: block; width: calc(26px * var(--hh-scale, 1)); height: calc(26px * var(--hh-scale, 1)); filter: drop-shadow(0 2px 4px rgba(0,0,0,0.65)); animation: sr-pulse 1.2s ease-in-out infinite; }
      .sr-edge-pin .sr-edge-arrow { width: calc(32px * var(--hh-scale, 1)); height: calc(32px * var(--hh-scale, 1)); }
      .sr-edge-arrow svg { display: block; width: 100%; height: 100%; }
      .sr-edge-dist { white-space: nowrap; zoom: var(--hh-scale, 1); font: 700 11px/1 var(--hh-ui); letter-spacing: 0.04em; color: #fff; background: rgba(12,14,20,0.72); border: 1px solid rgba(255,255,255,0.16); border-radius: 3px; padding: 2px 5px; }
      @keyframes sr-pulse { 50% { opacity: 0.65; } }

      .sr-top-left { position: absolute; top: 10px; left: 12px; width: min(268px, 23vw); pointer-events: none; }
      .sr-brief { position: relative; padding: 6px 9px; }
      .sr-brief.sr-obj-idle { display: inline-block; width: auto; padding: 4px 8px; }
      .sr-obj-idle-line { font: 600 11.5px/1.2 var(--hh-ui); color: var(--hh-ink); white-space: nowrap; }
      .sr-obj-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 2px; white-space: nowrap; }
      .sr-obj-kicker { font: 700 10px/1 var(--hh-ui); letter-spacing: 0.09em; color: var(--hh-gold); text-transform: uppercase; overflow: hidden; text-overflow: ellipsis; }
      .sr-obj-nav { font: 700 11px/1 var(--hh-ui); color: var(--hh-cyan); flex: 0 0 auto; }
      .sr-obj-main { font: 600 12.5px/1.25 var(--hh-ui); color: var(--hh-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .sr-obj-main b { color: #fff; font-weight: 700; }
      .sr-obj-sub { margin-top: 2px; font: 500 11px/1.2 var(--hh-ui); color: var(--hh-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sr-obj-pay { color: var(--hh-mint); font-weight: 700; margin-left: 4px; }
      .sr-obj-raid { margin-top: 4px; padding: 2px 5px; border-radius: 2px; font: 700 10px/1.2 var(--hh-ui); letter-spacing: 0.06em; color: #fff; background: rgba(255, 90, 110, 0.85); }
      .sr-log { margin-top: 5px; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
      .sr-log-item { max-width: 100%; font: 500 11px/1.25 var(--hh-ui); padding: 3px 8px; background: rgba(12, 14, 20, 0.72); border: 1px solid rgba(255,255,255,0.08); border-radius: 3px; white-space: normal; transition: opacity 0.2s; text-shadow: 0 1px 2px rgba(0,0,0,0.45); }
      .sr-log-count { color: #fff; font-weight: 700; }
      .sr-tone-gold { color: #ffe285; border-left: 2px solid var(--hh-gold); }
      .sr-tone-alert { color: #ffb3bc; border-left: 2px solid var(--hh-red); }
      .sr-tone-success { color: #9df7cf; border-left: 2px solid var(--hh-mint); }
      .sr-tone-info { color: var(--hh-ink); border-left: 2px solid rgba(255,255,255,0.3); }

      .sr-panel { pointer-events: auto; }
      .sr-top-right { top: 10px; right: 12px; width: 164px; padding: 5px 8px; }
      .sr-top-clock { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding-bottom: 3px; margin-bottom: 3px; border-bottom: 1px solid rgba(255,255,255,0.09); font: 700 11px/1 var(--hh-ui); letter-spacing: 0.06em; color: var(--hh-dim); }
      .sr-clock { color: #f8fafc; font-weight: 700; letter-spacing: 0.04em; }
      .sr-lcd { display: flex; flex-direction: column; gap: 2px; }
      .sr-lcd-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; line-height: 1.25; }
      .sr-lcd-lbl { font: 700 10px/1 var(--hh-ui); letter-spacing: 0.08em; }
      .sr-cash { font: 700 12.5px/1.15 var(--hh-ui); }
      .sr-lbl-clean, .sr-cash-clean { color: var(--hh-mint); }
      .sr-lbl-dirty, .sr-cash-dirty { color: var(--hh-gold); }
      .sr-fund-safe { margin-top: 3px; padding-top: 3px; border-top: 1px solid rgba(255,255,255,0.09); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 6px; font: 700 10px/1.2 var(--hh-ui); letter-spacing: 0.04em; }
      .sr-safe-clean { color: var(--hh-mint); } .sr-safe-dirty { color: var(--hh-gold); }
      .sr-fund-foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 6px; margin-top: 3px; font: 600 10px/1.2 var(--hh-ui); letter-spacing: 0.04em; color: var(--hh-dim); white-space: nowrap; }
      .sr-clk-stop { color: var(--hh-mint); font-weight: 700; }
      .sr-debt { color: var(--hh-red); font-weight: 700; }
      .sr-meta-row { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin-top: 3px; padding-top: 3px; border-top: 1px solid rgba(255,255,255,0.09); font: 700 10px/1.15 var(--hh-ui); letter-spacing: 0.05em; color: #ffca80; }
      .sr-meta-row span { white-space: nowrap; }
      .sr-meta-row b { text-align: right; }
      .sr-meta-curfew { color: #b4dcff; }
      .sr-meta-hot { color: #ff7b8a; }

      .sr-bottom-left { bottom: 12px; left: 12px; width: min(332px, 28vw); padding: 5px 7px; transition: opacity 0.2s, transform 0.2s; }
      .sr-bottom-left.sr-drive-hide { opacity: 0; transform: translateY(8px); pointer-events: none; }
      .sr-hands-meta { display: flex; align-items: center; gap: 5px; margin-bottom: 4px; white-space: nowrap; overflow: hidden; }
      .sr-mask-chip { display: inline-flex; align-items: center; gap: 3px; padding: 1px 5px; border-radius: 3px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14); color: var(--hh-dim); font: 700 10px/1.2 var(--hh-ui); letter-spacing: 0.06em; }
      .sr-mask-chip kbd { min-width: 13px; padding: 0 3px; font-size: 10px; margin: 0; }
      .sr-mask-on { background: rgba(255, 90, 110, 0.28); border-color: rgba(255, 90, 110, 0.65); color: #fff; }
      .sr-belt { display: flex; gap: 3px; overflow: hidden; }
      .sr-belt-chip { display: inline-flex; align-items: center; gap: 3px; padding: 1px 4px; border-radius: 2px; background: rgba(255,255,255,0.08); color: var(--hh-dim); font: 700 10px/1.2 var(--hh-ui); letter-spacing: 0.05em; }
      .sr-belt-ico { width: 10px; height: 10px; flex: 0 0 10px; opacity: 0.85; }
      .sr-catch { margin-left: auto; font: 600 10px/1.2 var(--hh-ui); color: var(--hh-mint); }
      .sr-slots { display: flex; gap: 4px; }
      .sr-slot { flex: 1; min-width: 0; display: flex; align-items: center; gap: 4px; padding: 3px 5px; border-radius: 3px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1); font-size: 10.5px; color: var(--hh-ink); }
      .sr-slot-label { line-height: 1.15; white-space: normal; overflow-wrap: break-word; }
      .sr-slot-empty { color: rgba(243,245,250,0.45); border-style: dashed; background: transparent; }
      .sr-slot-active { flex: 1.2; border-color: rgba(255,210,63,0.75); background: rgba(255,210,63,0.12); color: #fff4c4; font-weight: 600; }
      .sr-slot-num { flex: 0 0 13px; height: 13px; display: inline-flex; align-items: center; justify-content: center; border-radius: 2px; background: rgba(255,255,255,0.12); color: var(--hh-ink); font: 700 10px/1 var(--hh-ui); }
      .sr-slot-active .sr-slot-num { background: var(--hh-gold); color: #161820; }

      .sr-gps-corner {
        position: absolute; bottom: 12px; right: 14px;
        display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
        pointer-events: none;
      }
      .sr-gps-corner .sr-gps { pointer-events: auto; }
      .sr-bottom-right { position: relative; width: clamp(196px, 17vw, 230px); padding: 5px 8px; }
      .sr-bottom-right.sr-hp-only { width: 156px; padding: 4px 8px; }
      .sr-veh-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 2px; font: 700 10px/1 var(--hh-ui); letter-spacing: 0.06em; color: var(--hh-dim); text-transform: uppercase; white-space: nowrap; }
      .sr-veh-cap { color: var(--hh-cyan); }
      .sr-speed-row { display: flex; align-items: baseline; gap: 5px; margin-bottom: 4px; white-space: nowrap; }
      .sr-speed { font: 700 22px/1 var(--hh-ui); color: #f8fafc; letter-spacing: -0.02em; }
      .sr-unit { font: 600 10px/1 var(--hh-ui); color: var(--hh-dim); }
      .sr-gear { margin-left: auto; font: 700 12px/1 var(--hh-ui); color: var(--hh-cyan); }
      .sr-air-stats { margin-left: auto; font: 600 10px/1 var(--hh-ui); color: var(--hh-cyan); }
      .sr-cab-meter { display: inline-block; width: 44px; height: 8px; margin: 0 5px; border-radius: 3px; background: rgba(255,255,255,0.2); overflow: hidden; vertical-align: middle; }
      .sr-cab-meter i { display: block; height: 100%; background: var(--hh-mint); }
      .sr-cab-meter i.low { background: var(--hh-red); }
      .sr-bar-row { display: flex; align-items: center; gap: 8px; font: 800 12px/1 var(--hh-ui); letter-spacing: 0.04em; color: var(--hh-ink); }
      .sr-bar-row span { white-space: nowrap; }
      .sr-bar { position: relative; flex: 1; height: 10px; border-radius: 3px; background: rgba(255,255,255,0.16); border: 1px solid rgba(255,255,255,0.18); overflow: hidden; }
      .sr-bar-fill { height: 100%; border-radius: 2px; transition: width 0.08s; }
      .sr-hp-only { min-width: 178px; padding: 7px 11px; }
      .sr-arrest-banner { display: inline-flex; align-items: center; gap: 8px; padding: 5px 12px; font: 800 12px/1 var(--hh-label); letter-spacing: 0.07em; background: rgba(185, 22, 22, 0.96); border: 2px solid #ffd166; box-shadow: 0 3px 12px rgba(0,0,0,0.45); }
      .sr-arrest-bar { display: inline-block; width: 72px; height: 8px; background: rgba(0,0,0,0.45); border: 1px solid rgba(255,255,255,0.45); overflow: hidden; }
      .sr-arrest-bar i { display: block; height: 100%; background: #ffd166; }
      .sr-fill-green { background: var(--hh-mint); }
      .sr-fill-red { background: var(--hh-red); }

      .sr-tag-gold { font: 700 10px/1 var(--hh-ui); padding: 2px 4px; border-radius: 2px; background: rgba(255,210,63,0.9); color: #161820; letter-spacing: 0.05em; }
      .sr-tag-mint { font: 700 10px/1 var(--hh-ui); padding: 2px 6px; border-radius: 3px; background: rgba(82,240,176,0.22); border: 1px solid rgba(82,240,176,0.5); color: var(--hh-mint); letter-spacing: 0.05em; }
      .sr-tag-neutral { font: 700 10px/1 var(--hh-ui); padding: 2px 6px; border-radius: 3px; background: rgba(12,14,20,0.68); border: 1px solid var(--hh-hairline); color: var(--hh-ink); letter-spacing: 0.05em; }
      .sr-stall { animation: sr-stall-blink 0.5s steps(1) infinite; } @keyframes sr-stall-blink { 50% { opacity: 0.25; } }
      .sr-tag-red { font: 700 10px/1 var(--hh-ui); padding: 2px 6px; border-radius: 3px; background: rgba(255,90,110,0.88); color: #fff; letter-spacing: 0.06em; }

      .sr-keyhints { position: absolute; bottom: 12px; left: 50%; transform: translateX(-50%); display: flex; gap: 11px; align-items: center; white-space: nowrap; padding: 4px 10px; background: var(--hh-panel); backdrop-filter: var(--hh-blur); border: 1px solid var(--hh-hairline); border-radius: 4px; font: 600 10.5px/1 var(--hh-ui); letter-spacing: 0.05em; color: var(--hh-ink); opacity: 0.82; transition: opacity 0.4s; }
      .sr-keyhints .sr-btn { pointer-events: auto; }
      .sr-keyhints.sr-hide-hints { display: none; }
      .sr-keyhints.sr-keyhints-faded:not(.sr-keyhints-help) { opacity: 0.65; gap: 0; padding: 3px 7px; }
      .sr-keyhints.sr-keyhints-faded:not(.sr-keyhints-help) > :not(.sr-hint-help) { display: none; }
      .sr-hint { display: inline-flex; align-items: center; gap: 2px; text-transform: uppercase; }

      .sr-prompt { position: absolute; bottom: 54px; display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 4px 2px; width: max-content; left: 50%; transform: translateX(-50%); max-width: min(640px, calc(100vw - 260px)); box-sizing: border-box; text-align: center; background: rgba(12,14,20,0.72); backdrop-filter: var(--hh-blur); border: 1px solid rgba(255,255,255,0.16); border-radius: 4px; color: #f8fafc; padding: 5px 11px; font: 600 12px/1.2 var(--hh-ui); transition: opacity 0.15s; box-shadow: 0 2px 10px rgba(0,0,0,0.3); pointer-events: none; }
      .sr-prompt.sr-placement-bar { bottom: 12px; max-width: calc(100vw - 24px); padding: 5px 12px; }
      .sr-prompt kbd { font-size: 11px; min-width: 17px; padding: 1px 4px; margin: 0 4px 0 0; }
      .sr-prompt-row { display: flex; flex-wrap: wrap; row-gap: 3px; justify-content: center; }
      .sr-prompt-part { padding: 0 7px; border-left: 1px solid rgba(255,255,255,0.22); }
      .sr-prompt-part:first-child { border-left: none; padding-left: 0; }
      .sr-prompt-part:last-child { padding-right: 0; }
      .sr-prn-hold { height: 3px; margin-top: 4px; flex: 0 0 100%; background: rgba(255,255,255,0.14); border-radius: 2px; overflow: hidden; }
      .sr-prn-hold div { height: 100%; background: var(--hh-gold); }

      .sr-printer-card { position: absolute; top: 48%; left: calc(50% + 120px); width: 224px; background: var(--hh-panel); backdrop-filter: var(--hh-blur); border: 1px solid var(--hh-hairline); border-radius: 4px; padding: 6px 9px; transition: opacity 0.15s; box-shadow: 0 2px 10px rgba(0,0,0,0.28); pointer-events: none; }
      .sr-prn-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 4px; font: 700 10.5px/1 var(--hh-ui); color: var(--hh-ink); text-transform: uppercase; letter-spacing: 0.05em; }
      .sr-prn-state { font: 700 10px/1 var(--hh-ui); white-space: nowrap; }
      .sr-prn-on { color: var(--hh-mint); } .sr-prn-wait { color: var(--hh-gold); } .sr-prn-off { color: var(--hh-red); }
      .sr-prn-row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; padding-top: 4px; font: 600 10px/1.1 var(--hh-ui); color: var(--hh-dim); white-space: nowrap; }
      .sr-prn-cash { font-size: 11px; color: var(--hh-gold); font-weight: 700; }

      /* Compact scaling for 720p / short viewports so perimeter boxes stay airy */
      @media (max-height: 820px), (max-width: 1366px) {
        .sr-compass { width: min(336px, calc(100vw - 410px)); }
        .sr-top-left { width: min(256px, 22vw); }
        .sr-top-right { width: 158px; }
        .sr-bottom-left { width: min(318px, 27vw); }
        .sr-bottom-right { width: 188px; }
        .sr-bottom-right.sr-hp-only { width: 146px; }
      }
      @media (max-width: 1020px) {
        .sr-keyhints { left: 306px; right: 206px; transform: none; justify-content: center; gap: 6px; }
      }

      /* Modals & buttons are the Burner Phone's plastic and LCD, like every menu (ADR-026) */
      .sr-btn { background: #363649; color: #f2eff7; border: 0; border-radius: 7px; padding: 7px 11px; font: 700 12.5px/1.1 var(--hh-label); letter-spacing: 0.04em; cursor: pointer; box-shadow: inset 0 1px #6b697c, 0 2px #11111b; }
      .sr-btn:hover:not(:disabled) { filter: brightness(1.16); }
      .sr-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
      .sr-btn:disabled { background: #252530; color: #9c99ad; cursor: not-allowed; box-shadow: inset 0 0 0 1px #3c3a4b; }
      .sr-btn-active { background: #66efd0; color: #141529; }
      .sr-btn-sm { min-height: 28px; padding: 6px 10px; font-size: 12px; }
      .sr-btn-gold { background: #ffd23f; color: #1c1030; }
      .sr-store-alarm { position: absolute; top: 116px; left: 50%; transform: translateX(-50%); display: none; align-items: baseline; gap: 12px; background: #8f1712; border-left: 5px solid #ffd166; color: #fff3dd; padding: 5px 16px; font: 800 15px/1 var(--hh-label); letter-spacing: 0.08em; box-shadow: 4px 4px 0 rgba(5,2,10,0.55); }
      .sr-lockpick { position: absolute; top: 52%; left: 50%; transform: translate(-50%, -50%); display: none; flex-direction: column; align-items: center; gap: 10px; min-width: 310px; padding: 14px 18px; background: linear-gradient(#183238f5, #0b1924f5); border: 6px solid #13131b; border-radius: 14px; box-shadow: 0 2px #777483, 0 14px 28px #06021488; z-index: 6; pointer-events: none; }
      .sr-lp-title { font: 800 13px/1 var(--hh-label); letter-spacing: 0.08em; color: var(--hh-gold); }
      .sr-lp-pips { display: flex; align-items: center; gap: 6px; }
      .sr-lp-pip { width: 14px; height: 14px; border: 2px solid rgba(255,255,255,0.35); background: rgba(255,255,255,0.08); }
      .sr-lp-pip.is-done { background: #52f0b0; border-color: #52f0b0; }
      .sr-lp-count { margin-left: 6px; font: 700 12px/1 var(--hh-ui); color: var(--hh-ink); }
      .sr-lp-track { position: relative; width: 260px; height: 22px; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.28); overflow: hidden; }
      .sr-lp-sweet { position: absolute; top: 0; bottom: 0; background: rgba(82,240,176,0.45); border-left: 2px solid #52f0b0; border-right: 2px solid #52f0b0; }
      .sr-lp-pin { position: absolute; top: -2px; bottom: -2px; width: 4px; margin-left: -2px; background: #ffd15b; box-shadow: 0 0 8px #ffd15b; }
      .sr-lp-help { font: 600 11px/1.2 var(--hh-ui); color: var(--hh-dim); }
      .sr-store-alarm b { font-size: 30px; min-width: 1.2em; text-align: center; font-variant-numeric: tabular-nums; }
      .sr-hurt { position: absolute; inset: 0; opacity: 0; pointer-events: none; background: radial-gradient(ellipse at center, transparent 45%, rgba(190,20,16,0.55) 100%); }
      .sr-hurt i { position: absolute; left: calc(50% - 60px); top: calc(50% - 170px); width: 120px; height: 340px; }
      .sr-hurt i::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 44px; background: #ff2a1c; clip-path: polygon(50% 0, 100% 100%, 50% 55%, 0 100%); }
      .sr-modal { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); pointer-events: auto; background: linear-gradient(#183238, #0b1924); border: 9px solid #363441; border-radius: 22px; padding: 14px 16px; box-shadow: inset 0 0 0 2px #13131b, 0 2px #777587, 0 18px 40px #06021499, 0 0 0 100vmax rgba(0,0,0,0.45); font-family: var(--hh-label); }
      .sr-kbd-big { font-size: 15px !important; min-width: 24px !important; padding: 3px 7px 4px !important; margin-right: 6px !important; }
      @media (max-width: 960px) {
        .sr-radio { left: 14px !important; top: auto !important; bottom: 128px; transform: none !important; max-width: calc(100vw - 48px - max(112px, 17vw)); box-sizing: border-box; overflow: hidden; text-overflow: ellipsis; }
        .sr-modal.sr-help { width: min(760px, 96vw); max-height: 95vh; overflow: auto; z-index: 3; }
      }
      @media (max-width: 760px) {
        .sr-help-cards { grid-template-columns: 1fr !important; }
      }
      .sr-modal-head { display: flex; justify-content: space-between; align-items: center; font: 700 15px/1.2 var(--hh-label); color: #66efd0; margin-bottom: 8px; letter-spacing: 0.06em; }
      .sr-help { width: min(880px, 95vw); max-height: calc(100vh - 20px); overflow-y: auto; padding: 11px 15px; }
      .sr-help-title { display: inline-flex; align-items: center; gap: 8px; }
      .sr-help-tag { font: 700 10px/1 var(--hh-label); letter-spacing: 0.14em; color: #141529; background: #66efd0; border-radius: 4px; padding: 3px 6px; }
      .sr-help-gfx { display: flex; align-items: center; gap: 8px; padding: 5px 9px; margin-bottom: 7px; background: #19343d; border-radius: 7px; }
      .sr-help-gfx-lbl { font: 700 10.5px/1 var(--hh-label); letter-spacing: 0.12em; color: #b9cfd4; }
      .sr-help-gfx-btns { display: flex; gap: 4px; }
      .sr-help-gfx-meta { margin-left: auto; font: 700 10.5px/1 var(--hh-label); letter-spacing: 0.08em; color: var(--hh-cyan); white-space: nowrap; }
      .sr-help-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .sr-help-col { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
      .sr-help-card { background: #19343d99; border-radius: 7px; border-left: 3px solid var(--card-accent, var(--hh-gold)); padding: 8px 10px; }
      .sr-help-card-title { font: 700 10px/1 var(--hh-label); letter-spacing: 0.15em; color: var(--card-accent, var(--hh-gold)); margin-bottom: 4px; }
      .sr-help-sub { font: 700 10px/1 var(--hh-label); letter-spacing: 0.13em; color: rgba(255,255,255,0.62); margin: 6px 0 3px; padding-top: 4px; border-top: 1px solid rgba(255,255,255,0.08); }
      .sr-help-row { display: grid; grid-template-columns: 102px 1fr; align-items: center; gap: 8px; padding: 1.5px 0; border-bottom: 1px solid rgba(255,255,255,0.04); }
      .sr-help-row:last-child { border-bottom: 0; }
      .sr-help-keys { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; }
      .sr-help-kbd { display: inline-flex; align-items: center; justify-content: center; min-width: 19px; padding: 1px 4.5px; font: 700 10px/1.1 var(--hh-ui); color: #fff4cc; background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.24); border-bottom: 2px solid rgba(0,0,0,0.55); border-radius: 2px; white-space: nowrap; }
      .sr-help-does { font: 500 11px/1.2 var(--hh-ui); color: #ebfffa; }
      .sr-help-tip { margin-top: 7px; padding: 6px 10px; background: rgba(255,210,63,0.08); border-left: 3px solid var(--hh-gold); border-radius: 0 7px 7px 0; font: 500 11px/1.3 var(--hh-ui); color: #fde68a; }
      .sr-help-tip b { color: var(--hh-gold); letter-spacing: 0.08em; }
      .sr-tip-toast { position: absolute; top: 106px; /* under the banner and the radio, which can show at the same time */ left: 50%; transform: translateX(-50%); pointer-events: auto; display: none; align-items: center; gap: 9px; max-width: min(460px, 90vw); padding: 6px 10px 6px 9px; background: #14313af2; border-left: 4px solid #66efd0; border-radius: 4px 9px 9px 4px; box-shadow: 0 6px 16px rgba(5,2,10,0.45); z-index: 2; }
      .sr-tip-keys { display: flex; gap: 3px; flex: 0 0 auto; }
      .sr-hud .sr-tip-kbd { display: inline-flex; align-items: center; justify-content: center; min-width: 22px; padding: 3px 6px; font: 700 11px/1 var(--hh-ui); color: #141529; background: #66efd0; border: 0; border-radius: 4px; box-shadow: 0 2px #0b1924; white-space: nowrap; }
      .sr-tip-body { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
      .sr-tip-body b { font: 700 11.5px/1.15 var(--hh-label); letter-spacing: 0.06em; color: #fdf3e7; }
      .sr-tip-body small { font: 500 11px/1.2 var(--hh-ui); color: rgba(245,238,251,0.82); }
      .sr-tip-close { flex: 0 0 auto; width: 26px; height: 26px; margin-left: 2px; border: 0; border-radius: 6px; background: rgba(255,255,255,0.1); color: #ebfffa; font: 700 14px/1 sans-serif; cursor: pointer; }
      .sr-tip-close:hover { background: rgba(255,255,255,0.2); }
      .sr-debug-bar { position: absolute; top: 56px; left: 50%; transform: translateX(-50%); pointer-events: auto; display: flex; align-items: center; gap: 6px; background: rgba(15, 20, 26, 0.92); border: 1px solid #26b5c4; padding: 6px 10px; }
      .sr-dbg-label { font-size: 10px; font-weight: 800; color: #67e8f9; }
      .sr-select { background: #1e293b; color: #f8fafc; border: 1px solid rgba(255,255,255,0.2); font-size: 11px; padding: 3px 6px; }
    `;
    document.head.appendChild(style);
  }
}
