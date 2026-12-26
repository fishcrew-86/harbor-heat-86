import { PRINTER_CATALOG } from '../data/itemConfig';
import type { PrinterKind, PrinterStatus } from '../data/types';
import { PRINTER_FILL_SEC } from '../modes/printers';

const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

/** Human-readable ETA / state line for the 1986 Money Printer LCD (#648). */
export function printerEtaText(printedToday: number, stored: number, dailyMax: number, status: PrinterStatus): string {
  if (status === 'no_power') return 'Needs power — remove a printer or upgrade hideout';
  if (status === 'daily_max') return 'Daily cap reached — resets tomorrow';
  if (status === 'full') return 'Tray full — collect cash to resume';
  const remaining = Math.max(0, dailyMax - Math.max(printedToday, stored));
  if (remaining <= 0 || dailyMax <= 0) return 'Daily cap reached — resets tomorrow';
  const rate = dailyMax / PRINTER_FILL_SEC;
  const sec = Math.ceil(remaining / rate);
  if (sec < 60) return `~${sec}s to cap`;
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  return `~${min}m ${remSec}s to cap`;
}

/** Compact spec badges & rate copy for printer cards in Laptop Darkweb (#648). */
export function printerOfferSpecs(kind: PrinterKind): { powerTag: string; rateText: string; placementTag: string } {
  const spec = PRINTER_CATALOG[kind];
  return {
    powerTag: `${spec.power} PWR`,
    rateText: `${usd(spec.dailyMax)}/day Dirty`,
    placementTag: spec.floorOnly ? 'FLOOR' : 'BENCH',
  };
}
