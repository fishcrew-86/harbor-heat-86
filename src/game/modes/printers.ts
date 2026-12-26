import { isPrinter, PRINTER_CATALOG } from '../data/itemConfig';
import type { CareerEconomyState, PrinterState, PrinterStatus } from '../data/types';

/** Money printer rules (ADR-019, #287): what prints, how fast, and who gets power. */

/** Seconds of play a powered printer takes to fill its Daily Max: one in-game day */
export const PRINTER_FILL_SEC = 360;
const EPS = 1e-6;

type PushEvent = (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void;

export const newPrinterState = (): PrinterState => ({ stored: 0, printedToday: 0, status: 'printing' });

/** Whole dollars ready to collect */
export const printerCash = (printer: PrinterState): number => Math.floor(printer.stored + EPS);

const ALERTS: Partial<Record<PrinterStatus, string>> = {
  daily_max: 'hit its Daily Max. Come and collect.',
  full: 'is full. Collect to keep it printing.',
  no_power: 'has no power. Your hideout is at its Power Limit.',
};

/**
 * Runs your placed printers in real play time, wherever you are. Power goes out in the order they were placed;
 * one that doesn't fit under the hideout's Power Limit stays off until there is room.
 */
export function tickPrinters(state: CareerEconomyState, dt: number, pushEvent: PushEvent): void {
  // Allocate in placement order, then apply powered coolers even to earlier machines.
  let used = 0;
  const powered = new Set<string>();
  const coolers = [];
  for (const p of state.placedHideoutItems) {
    const draw = p.kind === 'power_cooler' ? 1 : isPrinter(p.kind) ? PRINTER_CATALOG[p.kind].power : 0;
    if (!draw || used + draw > state.powerCapacity) continue;
    used += draw;
    powered.add(p.id);
    if (p.kind === 'power_cooler') coolers.push(p);
  }
  for (const placed of state.placedHideoutItems) {
    if (!isPrinter(placed.kind)) continue;
    const { label, dailyMax: base } = PRINTER_CATALOG[placed.kind];
    const printer = (placed.printer ??= newPrinterState());
    let status: PrinterStatus = 'no_power';
    printer.cooled = coolers.some(p => p.hideoutId === placed.hideoutId &&
      Math.hypot(p.x - placed.x, p.z - placed.z, p.y - placed.y) <= 3);
    const dailyMax = printer.cooled ? base * 1.25 : base;
    if (powered.has(placed.id)) {
      const made = Math.max(0, Math.min(dailyMax - Math.max(printer.stored, printer.printedToday), (dailyMax / PRINTER_FILL_SEC) * dt));
      printer.stored += made;
      printer.printedToday += made;
      status = printer.printedToday >= dailyMax - EPS ? 'daily_max' : printer.stored >= dailyMax - EPS ? 'full' : 'printing';
    }
    const alert = ALERTS[status];
    if (status !== printer.status && alert) pushEvent(`PHONE: Your ${label} ${alert}`, status === 'no_power' ? 'alert' : 'gold');
    printer.status = status;
  }
  state.powerUsed = used;
}

/** A new in-game day: every printer you own may print its Daily Max again, wherever it is */
export function resetPrinterDay(state: CareerEconomyState): void {
  const packed = (state.moving ?? []).flatMap(p => [...p.furniture, ...p.hidden]);
  for (const { printer } of [...state.placedHideoutItems, ...state.placeableInventory, ...state.hiddenItems, ...state.loosePrinters, ...packed]) {
    if (printer) printer.printedToday = 0;
  }
}

/** What each abstract rack cost, and what one uncollected batch was worth, before printers became real items */
const LEGACY_RACKS: Record<string, { cost: number; batch: number }> = {
  money_printer: { cost: 4500, batch: 1500 },
  cyber_bench: { cost: 5200, batch: 9500 },
  power_cooler: { cost: 3200, batch: 0 },
};

/** Old saves: pays every rack and its uncollected output into the hideout stash, once. Returns the amount. */
export function refundLegacyRacks(state: CareerEconomyState & { racks?: unknown }): number {
  const racks = Array.isArray(state.racks) ? (state.racks as { kind: string; outputReady?: number }[]) : [];
  delete state.racks;
  const total = racks.reduce((sum, r) => {
    const spec = LEGACY_RACKS[r?.kind];
    return spec ? sum + spec.cost + spec.batch * (r.outputReady ?? 0) : sum;
  }, 0);
  state.hideoutDirtyCash += total;
  return total;
}
