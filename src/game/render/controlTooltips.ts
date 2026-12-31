import { isGun } from '../data/gunConfig';
import type { SimSnapshot } from '../sim/simulation';

/**
 * First-time contextual tooltips for the key controls in the [H] Field Manual (#678).
 * Each tip fires at most once per player when it first becomes relevant, with a cooldown
 * so tips never stack or spam back-to-back.
 */

export type ControlTipId =
  | 'phone'
  | 'map'
  | 'drive_camera'
  | 'radio'
  | 'hand_slots'
  | 'mask'
  | 'reload_suppressor'
  | 'place'
  | 'help';

export interface ControlTip {
  id: ControlTipId;
  keys: string[];
  title: string;
  detail: string;
}

export const CONTROL_TIPS: Record<ControlTipId, ControlTip> = {
  place: {
    id: 'place',
    keys: ['B'],
    title: 'Hideout Placement',
    detail: 'Place items from your storage · [R] turn, [G] snap',
  },
  hand_slots: {
    id: 'hand_slots',
    keys: ['1', '2', '3'],
    title: 'Switch Hand Slots',
    detail: 'Cycle between carried items or tuck cargo away',
  },
  drive_camera: {
    id: 'drive_camera',
    keys: ['C'],
    title: 'Switch Camera',
    detail: 'Cycle chase, hood, and driver view · [Space] handbrake',
  },
  radio: {
    id: 'radio',
    keys: [',', '.'],
    title: 'Car Radio',
    detail: 'Switch stations while driving · volume in Phone → Radio',
  },
  map: {
    id: 'map',
    keys: ['M'],
    title: 'City Map',
    detail: 'Open the full map · click any road to set a waypoint pin',
  },
  phone: {
    id: 'phone',
    keys: ['P'],
    title: 'Burner Phone',
    detail: 'Check texts, accept jobs, and track Heat & cash',
  },
  mask: {
    id: 'mask',
    keys: ['Hold X'],
    title: 'Mask Up',
    detail: 'Pull your mask on before heists or firing in public',
  },
  reload_suppressor: {
    id: 'reload_suppressor',
    keys: ['R', 'Q'],
    title: 'Reload & Suppressor',
    detail: 'Reload your weapon or toggle a fitted suppressor',
  },
  help: {
    id: 'help',
    keys: ['H'],
    title: 'Field Manual',
    detail: 'View every control and graphics preset anytime',
  },
};

export const TIP_DISPLAY_SEC = 6.5;
export const TIP_COOLDOWN_SEC = 4.0;
const STORAGE_KEY = 'harbor_heat_tooltips_v1';

const ALL_TIP_IDS = new Set<string>(Object.keys(CONTROL_TIPS));

export function pickContextualTooltip(
  snap: SimSnapshot,
  seen: ReadonlySet<ControlTipId>,
  elapsedSec: number,
): ControlTip | null {
  if (snap.screen || !snap.localAgent.alive || snap.contextPrompt?.startsWith('PLACEMENT MODE:')) return null;

  const me = snap.localAgent;
  const onFoot = !snap.localVehicle;
  const inOwnedHideout = Boolean(
    onFoot && me.insideBuildingId && me.insideBuildingId === snap.career.activeHideoutId,
  );
  if (!seen.has('place') && inOwnedHideout && snap.career.placeableInventory.length > 0) {
    return CONTROL_TIPS.place;
  }

  const filledSlots = me.slots.filter((s) => s !== null).length;
  if (!seen.has('hand_slots') && onFoot && filledSlots >= 2) {
    return CONTROL_TIPS.hand_slots;
  }

  if (!seen.has('drive_camera') && snap.localVehicle) {
    return CONTROL_TIPS.drive_camera;
  }

  if (!seen.has('radio') && snap.localVehicle && Math.abs(snap.localVehicle.speed) > 4) {
    return CONTROL_TIPS.radio;
  }

  if (!seen.has('map') && snap.career.pinnedWaypoint) {
    return CONTROL_TIPS.map;
  }

  const hasPendingText = Boolean(snap.career.streetOrders?.offers.some((o) => o.status === 'pending'));
  if (!seen.has('phone') && !snap.heistStep && (hasPendingText || (elapsedSec >= 6 && !snap.career.activeFreightJob && !snap.streetOrder))) {
    return CONTROL_TIPS.phone;
  }

  const activeItemId = me.slots[me.activeSlot];
  const holdingGun = Boolean(activeItemId && snap.items.some((i) => i.id === activeItemId && isGun(i.kind)));
  const promptWantsMask = Boolean(snap.contextPrompt && /\[X\]/i.test(snap.contextPrompt));
  if (!seen.has('mask') && onFoot && !me.masked && (holdingGun || promptWantsMask)) {
    return CONTROL_TIPS.mask;
  }

  if (!seen.has('reload_suppressor') && onFoot && me.aiming) {
    return CONTROL_TIPS.reload_suppressor;
  }

  if (!seen.has('help') && !snap.heistStep && elapsedSec >= 15) {
    return CONTROL_TIPS.help;
  }

  return null;
}

function loadSeenTips(): Set<ControlTipId> {
  const out = new Set<ControlTipId>();
  try {
    if (typeof localStorage === 'undefined') return out;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const id of parsed) {
        if (typeof id === 'string' && ALL_TIP_IDS.has(id)) out.add(id as ControlTipId);
      }
    }
  } catch {
    // ignore storage errors
  }
  return out;
}

function saveSeenTips(seen: ReadonlySet<ControlTipId>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(seen)));
  } catch {
    // ignore storage errors
  }
}

export class ControlTooltipTracker {
  public readonly seen: Set<ControlTipId>;
  private active: { tip: ControlTip; expiresAt: number } | null = null;
  private cooldownUntil = 0;

  constructor(initialSeen?: Iterable<ControlTipId>) {
    this.seen = initialSeen ? new Set(initialSeen) : loadSeenTips();
  }

  public markSeen(id: ControlTipId): void {
    const added = !this.seen.has(id);
    if (added) {
      this.seen.add(id);
      saveSeenTips(this.seen);
    }
    if (this.active?.tip.id === id) {
      this.active = null;
      this.cooldownUntil = Math.max(this.cooldownUntil, 0);
    }
  }

  public dismissActive(nowSec: number): void {
    if (!this.active) return;
    this.active = null;
    this.cooldownUntil = nowSec + TIP_COOLDOWN_SEC;
  }

  public getActive(): ControlTip | null {
    return this.active?.tip ?? null;
  }

  public update(snap: SimSnapshot, nowSec: number, blocked: boolean): ControlTip | null {
    if (blocked) {
      return null;
    }
    if (this.active) {
      if (nowSec >= this.active.expiresAt) {
        this.active = null;
        this.cooldownUntil = nowSec + TIP_COOLDOWN_SEC;
      } else {
        return this.active.tip;
      }
    }
    if (nowSec < this.cooldownUntil) return null;
    const next = pickContextualTooltip(snap, this.seen, nowSec);
    if (!next) return null;
    this.seen.add(next.id);
    saveSeenTips(this.seen);
    this.active = { tip: next, expiresAt: nowSec + TIP_DISPLAY_SEC };
    return next;
  }
}
