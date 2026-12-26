/**
 * Pure visibility and copy helpers for the minimalist static perimeter HUD (#648).
 * Kept DOM-free so headless scenarios can verify every auto-hide and de-duplication rule directly.
 */

export const IDLE_OBJ_HIDE_SEC = 8;

export function shouldShowIdleObjective(sessionSec: number, sessionCount = 1): boolean {
  if (sessionCount > 1) return false;
  return sessionSec < IDLE_OBJ_HIDE_SEC;
}

export function shouldShowOnFootHealth(health: number, heat: number, masked: boolean): boolean {
  return health < 100 || heat > 0 || masked;
}

export interface CornerMinimapVisibility {
  overlaysVisible: boolean;
  insideHideout: boolean;
  fleetScreenOpen: boolean;
  placementActive: boolean;
  fullMapOpen: boolean;
}

export function shouldShowCornerMinimap(opts: CornerMinimapVisibility): boolean {
  if (!opts.overlaysVisible || opts.fullMapOpen || opts.placementActive) return false;
  if (opts.insideHideout && !opts.fleetScreenOpen) return false;
  return true;
}

export function formatBannerHeadline(rawHead: string): string {
  const locked = /^BRIDGES LOCKED\s+(\d+)\/\d+$/.exec(rawHead);
  if (locked) return `${locked[1]} BRIDGES CLOSED`;
  return rawHead;
}

export function formatMinimalPrompt(rawPrompt: string, hasPrinterCard: boolean): string {
  if (hasPrinterCard) return rawPrompt.replace(/\s*·\s*\$[\d,]+\s+inside\b/, '');
  if (rawPrompt.startsWith('Fishing') && !rawPrompt.includes('[E]')) {
    return `${rawPrompt} · [E] Reel · Move Cancel`;
  }
  return rawPrompt;
}

export function formatRentFooter(dailyRent: number, paused: boolean, expanded: boolean): string | null {
  if (paused) return 'RENT PAUSED';
  if (expanded) return `RENT $${dailyRent.toLocaleString('en-US')}/DAY`;
  return null;
}

export function formatSlotLabel(text: string): string {
  if (text === 'Hidden · Hold [X]') return 'Concealed';
  return text;
}
