import type { ArtPlacement, Tint } from './artModels';
import { modules, put, type FurnitureTones, type PieceArt, type PieceSpec } from './furnitureArt';

/** A darker (below 1) or lighter shade of a colour */
function shade(hex: number, k: number): number {
  const part = (s: number) => Math.min(255, Math.round(((hex >> s) & 255) * k));
  return (part(16) << 16) | (part(8) << 8) | part(0);
}
const wooden = (t: FurnitureTones): Tint => ({ wood: t.wood, wood_dark: shade(t.wood, 0.68), wood_light: shade(t.wood, 1.2), metal_trim: t.trim });
const BRASS: Tint = {};
const STEEL = 0x8f989a;
const painted = (body: number, door: number): Tint => ({ body, body_dark: shade(body, 0.74), door });
/** The same piece always gets the same one of `n` looks */
const pick = (p: PieceSpec['p'], n: number) => Math.abs(Math.round(p.x * 1.7) + Math.round(p.z * 2.3) + (p.turn ?? 0)) % n;

/** Two end panels and as many bays as fit between them */
function bays(w: number, step: number, end: [name: string, inset: number], tint: Tint, bay: (i: number) => string, deep = 1): ArtPlacement[] {
  const { at, stretch } = modules(w - end[1] * 4, step);
  return [
    ...[-1, 1].map((s) => put(end[0], tint, s * (w / 2 - end[1]), 0, 0, 0, [1, 1, deep])),
    ...at.map((x, i) => put(bay(i), tint, x, 0, 0, 0, [stretch, 1, deep])),
  ];
}

/** Offices, shops, banks and workshops, from art/baku/furniture_work.js */
export const WORK_ART: PieceArt = {
  desk: ({ p, w, d, tones }) => {
    const wood = wooden(tones);
    const side = w / 2 - 0.29;
    // short ones are bedroom desks, the deepest are for meeting round, and one with something to read has papers on it
    const set = w < 2 ? 'desk_set_home' : d > 1.1 ? 'desk_set_meeting' : p.text ? 'desk_set_paper' : ['desk_set_type', 'desk_set_paper', 'desk_set_busy'][pick(p, 3)];
    return [
      put('desk_top', wood, 0, 0, 0, 0, [w, 1, d]), put('desk_knee', wood, 0, 0, 0, 0, [w - 1, 1, d]),
      ...[-1, 1].map((s) => put('desk_pedestal', wood, s * side, 0, 0, 0, [1, 1, d])),
      put(set, BRASS),
      ...(w > 2.5 && d < 1.1 ? [put('desk_tray', BRASS, w / 2 - 0.22, 0, 0.12, 0.08), put('desk_fan', BRASS, 0.2 - w / 2, 0, -0.1, 2.7)] : []),
    ];
  },
  terminal: ({ p, w, d, tones }) => [
    put('terminal_desk', { wood: tones.wood }, 0, 0, 0, 0, [w / 1.5, 1, d / 0.85]),
    put(['terminal_set_phone', 'terminal_set_printer', 'terminal_set_disks'][pick(p, 3)], BRASS),
  ],
  counter: ({ p, w, d, tones }) => {
    const tint = { ...wooden(tones), top: tones.top };
    const till = w < 4 || pick(p, 2) === 1;
    return [
      ...bays(w, 1, ['counter_end', 0.025], tint, () => 'counter_bay', d / 0.9),
      put(till ? 'counter_till' : 'counter_phone', BRASS, w * 0.28), put('counter_bell', BRASS, till ? -w * 0.06 : w * 0.06),
      put('counter_lamp', BRASS, -w * 0.34, 0, -0.08), ...(w > 4 && till ? [put('counter_phone', BRASS, -w * 0.2)] : []),
    ];
  },
  drafting: ({ tones }) => [put('drafting_table', wooden(tones))],
  files: ({ p, w }) => {
    const { at, stretch } = modules(w, 0.6);
    const tint = painted(STEEL, 0x9ca5a5);
    return [
      ...at.map((x) => put('files_bay', tint, x, 0, 0, 0, [stretch, 1, 1])),
      put(at.length > 1 ? 'files_boxes' : 'files_plant', BRASS, at[0], 0, -0.02, 0.06),
      ...(at.length > 2 ? [put('files_plant', BRASS, at[at.length - 1], 0, 0, pick(p, 6))] : []),
    ];
  },
  safe: () => [put('safe_floor', BRASS)],
  mainframe: ({ p }) => [put(pick(p, 3) === 1 ? 'mainframe_disk' : 'mainframe_tape', BRASS)],
  turnstile: ({ tones }) => [put('turnstile_gate', { metal_trim: tones.trim })],
  vault: ({ w }) => [put('vault_door', BRASS, 0, 0, 0, 0, [w / 3, 1, 1])],
  lockers: ({ p, w }) => bays(w, 0.5, ['lockers_end', 0.01], p.color ? painted(p.color, shade(p.color, 1.15)) : painted(STEEL, 0x6f8791),
    (i) => ((i * 3 + pick(p, 4)) % 4 === 1 ? 'lockers_bay_used' : 'lockers_bay')),
  shelf: ({ p, w, tones }) => bays(w, 0.78, ['shelf_end', 0.025], wooden(tones), (i) => ((i + pick(p, 2)) % 2 ? 'shelf_bay_b' : 'shelf_bay_a')),
  rack: ({ p, w }) => {
    const { at } = modules(w - 0.2, 0.86);
    return [
      ...[-1, 1].map((s) => put('rack_end', BRASS, s * (w / 2 - 0.05))), put('rack_rail', BRASS, 0, 0, 0, 0, [w - 0.1, 1, 1]),
      ...at.map((x, i) => put((i + pick(p, 2)) % 2 ? 'rack_run_b' : 'rack_run_a', BRASS, x)),
    ];
  },
  workbench: ({ w, d }) => [put('workbench_full', BRASS, 0, 0, 0, 0, [w / 2.6, 1, d / 0.8])],
  lathe: () => [put('lathe_full', BRASS)],
  crates: ({ p }) => [put(['crates_a', 'crates_b', 'crates_c', 'crates_a'][pick(p, 4)], BRASS, 0, 0, 0, pick(p, 5) > 2 ? Math.PI : 0)],
  press: () => [put('press_full', BRASS)],
  ac: ({ w, d }) => [put('ac_unit', painted(STEEL, 0xa3abab), 0, 0, 0, 0, [w / 3, 1, d / 1.8])],
  tank: ({ tones }) => [put('tank_tower', { wood: tones.wood, wood_dark: shade(tones.wood, 0.68), wood_light: shade(tones.wood, 1.2) })],
  dish: () => [put('dish_full', BRASS)],
};

/** Pieces whose words and figures are painted on by furnitureMeshes.ts: these are the frames that go round them */
export const PAINTED_ART: PieceArt = {
  screens: ({ w }) => {
    const { at, stretch } = modules(w, 1.5);
    return at.map((x) => put('screens_bay', BRASS, x, 0, 0, 0, [stretch, 1, 1]));
  },
  directory: ({ tones }) => [put('directory_stand', wooden(tones))],
};
