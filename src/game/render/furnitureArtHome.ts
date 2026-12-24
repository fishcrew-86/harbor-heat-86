import type { Piece } from '../data/furniture';
import type { ArtPlacement, Tint } from './artModels';
import { modules, put, type FurnitureTones, type PieceArt, type PieceSpec } from './furnitureArt';

/** Seating, bedrooms, kitchens and bathrooms, from art/baku/furniture_home.js */

const shade = (hex: number, to: number, k: number): number =>
  [16, 8, 0].reduce((sum, s) => sum + (Math.round((hex >> s & 255) + ((to >> s & 255) - (hex >> s & 255)) * k) << s), 0);
/** The room's colours, each with the lighter and darker partner the models use for seams, panels and edges */
function tints(tones: FurnitureTones, color?: number): Tint {
  const seat = color ?? tones.seat;
  return {
    seat, seat_lo: shade(seat, 0x100808, 0.38), seat_hi: shade(seat, 0xfff0d8, 0.3),
    wood: tones.wood, wood_lo: shade(tones.wood, 0x100804, 0.36), wood_hi: shade(tones.wood, 0xffe2b8, 0.2),
    trim: tones.trim, metal_trim: tones.trim, top: tones.top, top_lo: shade(tones.top, 0x60503c, 0.3),
  };
}
/** The same place always gives the same number */
const pick = (p: Piece, n: number): number => Math.abs(Math.round(p.x * 7 + p.z * 13)) % n;

// The palette is all a piece knows of its room, so these seat colours tell homes from offices (housePlans.ts, and the
// flats, lighthouse and club in tradePlans.ts). A room missing from here only gets the plainer chair.
const HOMES = new Set([0x9a5a34, 0x59714a, 0x3f6478, 0x8c4a48, 0x6d5a7c, 0x2f4f6a, 0x7a2f3a]);
const FLATS = 0x6b4a5c;
const homely = (t: FurnitureTones) => HOMES.has(t.seat);

const PIECES: PieceArt = {
  sofa: ({ p, w, tones }) => {
    const tint = tints(tones, p.color);
    const { at, stretch } = modules(w - 0.5, 0.8);
    const end = pick(p, 2) ? 1 : -1;
    return [
      put('sofa_arm', tint, w / 2 - 0.125), put('sofa_arm', tint, 0.125 - w / 2),
      ...at.map((x) => put('sofa_seat', tint, x, 0, 0, 0, [stretch, 1, 1])),
      put('sofa_pillow', tint, end * (w / 2 - 0.5), 0, -0.13, -end * 0.35),
    ];
  },
  armchair: ({ tones }) => [put(homely(tones) || tones.seat === FLATS ? 'armchair_frame' : 'armchair_club', tints(tones))],
  chair: ({ tones }) => [put(homely(tones) ? 'chair_wood' : tones.seat === FLATS ? 'chair_chrome' : 'chair_office', tints(tones))],
  stool: ({ tones }) => [put(homely(tones) ? 'stool_wood' : 'stool_chrome', tints(tones))],
  lounger: ({ tones }) => [put('lounger', tints(tones))],
  table: ({ p, w, d, tones }) => {
    const tint = tints(tones);
    // housePlans.ts lays its dining tables at just this size; everything else is a coffee table
    const dining = homely(tones) && w === 1.5 && d === 1;
    return [
      put('table_top', tint, 0, 0, 0, 0, [w / 1.5, 1, d]),
      ...[0, 1, 2, 3].map((q) => put('table_leg', tint, (q === 0 || q === 1 ? 1 : -1) * (w / 2 - 0.13), 0, (q === 0 || q === 3 ? 1 : -1) * (d / 2 - 0.13), (q * Math.PI) / 2)),
      put(dining ? 'table_laid' : 'table_papers', tint, 0, 0, 0, !dining && pick(p, 2) ? Math.PI : 0),
    ];
  },
  cafe: ({ p, tones }) => [put('cafe_table', tints(tones)), put('cafe_items', tints(tones), 0, 0, 0, (pick(p, 4) * Math.PI) / 2)],
  bed: ({ tones }) => [put('bed_base', tints(tones)), put(homely(tones) ? 'bed_head_wood' : 'bed_head_pad', tints(tones))],
  nightstand: ({ tones }) => [put('nightstand', tints(tones))],
  wardrobe: ({ p, w, h, tones }) => {
    const tint = tints(tones);
    return [put('wardrobe', tint, 0, 0, 0, 0, [w / 1.5, 1, 1]), pick(p, 2) ? put('suitcase', tint, 0.2, h, -0.05, 0.12) : put('blankets', tint, -0.25, h, -0.04)];
  },
  kitchen: ({ w, tones }) => {
    const tint = tints(tones);
    const { at, stretch } = modules(w - 0.62, 0.64);
    const units = at.length < 3 ? ['kitunit_sink', 'kitunit_door'] : ['kitunit_drawers', 'kitunit_sink', 'kitunit_door'];
    return [
      put('kitchen_stove', tint, 0.31 - w / 2),
      ...at.flatMap((x, i): ArtPlacement[] => [
        put(units[i % units.length], tint, x + 0.31, 0, 0, 0, [stretch, 1, 1]), put('kitwall', tint, x + 0.31, 0, 0, 0, [stretch, 1, 1]),
      ]),
    ];
  },
  fridge: ({ p, tones }) => [put('fridge', p.color ? { ...tints(tones), gloss_body: p.color, gloss_line: shade(p.color, 0x100808, 0.4) } : tints(tones))],
  tv: ({ tones }) => [put('tv_set', tints(tones))],
  bath: ({ tones }) => [put('bath_tub', tints(tones))],
  toilet: ({ tones }) => [put('toilet_pan', tints(tones))],
  basin: ({ tones }) => [put('basin_set', tints(tones))],
  floor_lamp: ({ tones }) => [put(homely(tones) ? 'lamp_drum' : 'lamp_cone', tints(tones))],
  seats: ({ w, tones }) => {
    const tint = tints(tones);
    const { at, stretch } = modules(w, 0.62);
    const step = at.length > 1 ? at[1] - at[0] : w;
    return [...at.map((x) => put('cinema_seat', tint, x, 0, 0, 0, [stretch, 1, 1])), ...[...at, w / 2 + step / 2].map((x) => put('cinema_arm', tint, x - step / 2))];
  },
  booth: ({ tones }) => [put('guard_booth', tints(tones))],
  bench: ({ p, w, tones }) => {
    const tint = tints(tones);
    const { at, stretch } = modules(w, 1);
    const from = pick(p, 3);
    return [
      ...at.flatMap((x, i): ArtPlacement[] => [
        put('testbench_top', tint, x, 0, 0, 0, [stretch, 1, 1]), put(['bench_scope', 'bench_crt', 'bench_solder'][(i + from) % 3], tint, x),
        ...(i % 2 ? [put('bench_bins', tint, x)] : []),
      ]),
      ...(w > 2 ? [put('testbench_drawers', tint, w / 2 - 0.35)] : []),
      ...[-w / 2 + 0.04, w / 2 - 0.04, ...(w > 3.5 ? [0] : [])].map((x) => put('testbench_end', tint, x)),
    ];
  },
  bookcase: ({ p, w, tones }) => {
    const tint = tints(tones);
    const { at, stretch } = modules(w - 0.05, 0.9);
    const from = pick(p, 3), step = (w - 0.05) / at.length;
    return [
      ...at.map((x, i) => put(`bookcase_bay${((i + from) % 3) + 1}`, tint, x, 0, 0, 0, [stretch, 1, 1])),
      ...Array.from({ length: at.length + 1 }, (_, i) => put('bookcase_side', tint, i * step - (w - 0.05) / 2)),
    ];
  },
  piano: ({ tones }) => [put('grand_piano', tints(tones))],
  // sceneBuilder draws a plain bar rail for every `railing`; these are sleeves over its bars and posts, set out the same way
  rail: ({ w, tones }) => {
    const tint = tints(tones);
    const posts = Math.max(2, Math.round(w / 1.4) + 1);
    return [put('rail_bar', tint, 0, 0, 0, 0, [w, 1, 1]), ...Array.from({ length: posts }, (_, i) => put('rail_post', tint, -w / 2 + (w * i) / (posts - 1)))];
  },
};

/** Rooms lay their floors 3 to 10 cm over the ground the furniture is set out on, which would bury every base and foot */
const LIFT = 0.05;
const lifted = (list: ArtPlacement[]) => { for (const a of list) a.matrix.elements[13] += LIFT; return list; };
export const HOME_ART: PieceArt = Object.fromEntries(Object.entries(PIECES).map(([kind, draw]) => [kind, kind === 'rail' ? draw : (o: PieceSpec) => lifted(draw(o))]));
