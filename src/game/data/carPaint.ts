import type { VehicleState } from './types';

/** Car paint at the Auto Bay (#949): 24 colours of the period in four finishes, the body and the stripe each their own */
export const PAINTS: readonly { name: string; hex: number }[] = [
  { name: 'Bone White', hex: 0xf1ede0 }, { name: 'Champagne', hex: 0xd9c39a }, { name: 'Dune Tan', hex: 0xb08d5b }, { name: 'Cocoa', hex: 0x5b3a26 },
  { name: 'Silver Screen', hex: 0xb9bfc6 }, { name: 'Gunmetal', hex: 0x565d68 }, { name: 'Midnight Black', hex: 0x15161b }, { name: 'Navy', hex: 0x1b2a55 },
  { name: 'Rosso', hex: 0xc81e24 }, { name: 'Burgundy', hex: 0x6b1526 }, { name: 'Sunset Orange', hex: 0xe8641b }, { name: 'Tangerine', hex: 0xf7982a },
  { name: 'Taxi Yellow', hex: 0xf2c21a }, { name: 'Lemon Ice', hex: 0xf3ea8a }, { name: 'Lime Cooler', hex: 0x9bd13c }, { name: 'Palm Green', hex: 0x1f8a4c },
  { name: 'British Green', hex: 0x17452f }, { name: 'Seafoam', hex: 0x8fdcc0 }, { name: 'Teal Tide', hex: 0x12989a }, { name: 'Sky Blue', hex: 0x6fb7e9 },
  { name: 'Cobalt', hex: 0x1f56c9 }, { name: 'Violet Hour', hex: 0x6a3fb5 }, { name: 'Hot Pink', hex: 0xf0398b }, { name: 'Flamingo', hex: 0xf59ab0 },
];
/** In this order everywhere, saves included: gloss is what every car leaves the factory in */
export const FINISHES = ['Gloss', 'Matte', 'Metallic', 'Pearl'] as const;
export type PaintPart = 'body' | 'stripe';
/** Clean Cash for the body; a stripe is half. Placeholders until the economy balance pass. */
const BODY_PRICE = [300, 450, 700, 1200] as const;

/** `finish`: both finishes in one number, body * 4 + stripe, and 16 once the stripe is painted: some cars leave the factory without one */
export interface CarLook { color: number; accentColor: number; finish: number }
const STRIPED = 16;
export const MAX_FINISH = 2 * STRIPED - 1;
export const finishesOf = (finish = 0) => ({ body: (finish >> 2) & 3, stripe: finish & 3, striped: finish >= STRIPED });

/** How a car looks right now, with the paint being tried on */
export const lookOfCar = (v: Pick<VehicleState, 'color' | 'accentColor' | 'finish' | 'tryOn'>): CarLook =>
  v.tryOn ?? { color: v.color, accentColor: v.accentColor, finish: v.finish ?? 0 };
/** For friends. An older game leaves the finish out, and shows gloss. */
export const tellPaint = (v: Parameters<typeof lookOfCar>[0]): { color: number; accent: number; finish?: number } => {
  const { color, accentColor, finish } = lookOfCar(v);
  return { color, accent: accentColor, ...(finish && { finish }) };
};

export function withPaint(look: CarLook, part: PaintPart, { color, finish }: { color?: number; finish?: number }): CarLook {
  const f = finishesOf(look.finish);
  if (finish !== undefined) f[part] = finish;
  return {
    color: part === 'body' ? color ?? look.color : look.color,
    accentColor: part === 'stripe' ? color ?? look.accentColor : look.accentColor,
    finish: f.body * 4 + f.stripe + (f.striped || part === 'stripe' ? STRIPED : 0),
  };
}

/** Only what changes is charged, at the price of its new finish */
export function paintPrice(from: CarLook, to: CarLook): number {
  const a = finishesOf(from.finish), b = finishesOf(to.finish);
  return (from.color !== to.color || a.body !== b.body ? BODY_PRICE[b.body] : 0)
    + (from.accentColor !== to.accentColor || a.stripe !== b.stripe || a.striped !== b.striped ? BODY_PRICE[b.stripe] / 2 : 0);
}
