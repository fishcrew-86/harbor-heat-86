import { PRINTER_CATALOG } from '../data/itemConfig';
import { RAT_PEN, RATS, SHOW_RAT_PRICE, type RatKind } from '../data/ratPen';
import type { PrinterKind, PrinterStatus } from '../data/types';
import { PRINTER_FILL_SEC } from '../modes/printers';
import { ratBatchLabel, type boxedRats, type RatPenView } from '../sim/ratRanch';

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

export interface RatSellOffer {
  kind: RatKind;
  title: string;
  rateText: string;
  payout: number;
}

/** Darkweb Sell tab cards for boxed rats, including rare Show Rats with Fancy Rats. */
export function ratSellOffers(boxed: ReturnType<typeof boxedRats>): RatSellOffer[] {
  return (Object.keys(RATS) as RatKind[]).flatMap((kind) => {
    const count = boxed[kind];
    const show = kind === 'fancy' ? boxed.show : 0;
    if (!count && !show) return [];
    const rateText = show
      ? (count ? `${usd(RATS[kind].price)} each + ${usd(SHOW_RAT_PRICE)} Show` : `${usd(SHOW_RAT_PRICE)} each`)
      : `${usd(RATS[kind].price)} each`;
    return [{
      kind,
      title: ratBatchLabel(kind, count, show),
      rateText: `${RATS[kind].buyer} · ${rateText}`,
      payout: count * RATS[kind].price + show * SHOW_RAT_PRICE,
    }];
  });
}

/** Grown and boxed counts shown in the Rat Pen screen, including rare Show Rats. */
export function ratPenDisplay(p: RatPenView): { grownCount: number; grownText: string; boxedCount: number; boxedText: string } {
  const grownCount = p.grown.feeder + p.grown.fancy + p.grownShow;
  const boxedCount = p.boxed.feeder + p.boxed.fancy + p.boxedShow;
  const boxedParts = [
    ...(Object.keys(RATS) as RatKind[]).filter((k) => p.boxed[k]).map((k) => `${p.boxed[k]} ${p.boxed[k] === 1 ? RATS[k].label : RATS[k].plural}`),
    ...(p.boxedShow ? [`${p.boxedShow} Show ${p.boxedShow === 1 ? 'Rat' : 'Rats'}`] : []),
  ];
  return {
    grownCount,
    grownText: `${grownCount} / ${RAT_PEN.room}${p.grownShow ? ` (${p.grownShow} Show)` : ''}`,
    boxedCount,
    boxedText: boxedParts.length ? boxedParts.join(' · ') : 'None',
  };
}
