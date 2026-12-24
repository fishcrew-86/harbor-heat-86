import { modules, put, type PieceArt } from './furnitureArt';

const N = Math.PI;
/** The same colour, darker or lighter */
const shade = (c: number, k: number) => [16, 8, 0].reduce((sum, s) => sum + (Math.min(255, Math.round(((c >> s) & 255) * k)) << s), 0);
/** A pick that is always the same for the same spot, so a room looks the same on every visit */
const pick = <T>(list: readonly T[], x: number, z: number): T => list[Math.abs(Math.round(x * 7.3) * 31 + Math.round(z * 5.7) * 17) % list.length];

const PLANTS = ['rubber', 'palm', 'fern'] as const;
const BUNCHES = ['carnation', 'daisy', 'tulip'] as const;
const PETALS = [0xe2587a, 0xf0c040, 0xf2ece0, 0xd8463c, 0xb07ad0, 0xf08a3c];
const GAMES = ['chase', 'invade', 'race'] as const;

/**
 * Bars, arcades, plants, statues and showpieces, from art/baku/furniture_leisure.js. Two kinds are missing on purpose:
 * the map draws `planter` itself, and `show_car` is a real vehicle rig.
 */
export const LEISURE_ART: PieceArt = {
  bar: ({ w, d, tones }) => {
    const wood = { wood: tones.wood, wood_dark: shade(tones.wood, 0.7), trim: tones.trim, top: tones.top, metal_trim: tones.trim };
    const deep = d / 0.8;
    const { at, stretch } = modules(w - 0.1, 0.8);
    const stock = modules(w - 0.5, 0.95).at;
    return [
      put('leisure_bar_end', wood, w / 2 - 0.05, 0, 0, 0, [1, 1, deep]), put('leisure_bar_end', wood, 0.05 - w / 2, 0, 0, 0, [-1, 1, deep]),
      ...at.map((x) => put('leisure_bar_front', wood, x, 0, 0, 0, [stretch, 1, deep])),
      ...stock.map((x, i) => (i === stock.length >> 1 ? put('leisure_bar_tap', { metal_trim: tones.trim }, x, 1.115, -0.16) : put('leisure_bottles', { wood_dark: wood.wood_dark }, x, 1.115, -0.22, i % 2 ? N : 0))),
      ...stock.filter((_, i) => i % 2 === 0).map((x) => put('leisure_bar_setting', { seat: tones.seat, wood: tones.wood }, x + 0.3, 1.115, 0.2)),
    ];
  },
  coffee: ({ w, tones }) => [put('leisure_coffee', { wood: tones.wood, wood_dark: shade(tones.wood, 0.7), trim: tones.trim, top: tones.top, metal_trim: tones.trim }, 0, 0, 0, 0, [w / 1.4, 1, 1])],
  plant: ({ p, tones }) => [put(`leisure_plant_${pick(PLANTS, p.x, p.z)}`, { seat: tones.seat }, 0, 0, 0, pick([0, 1, 2, 3, 4], p.z, p.x) * 1.3)],
  flowers: ({ w }) => {
    const { at, stretch } = modules(w, 1);
    const spots = modules(w, 0.46).at;
    return [
      ...at.map((x) => put('leisure_flower_stand', undefined, x, 0, 0, 0, [stretch, 1, 1])),
      ...[-1, ...(w > 1.8 ? [0] : []), 1].map((s) => put('leisure_flower_leg', undefined, s * (w / 2 - 0.05))),
      ...[0.12, 0.59].flatMap((y, r) => spots.map((x, i) => {
        const bloom = PETALS[(i * 2 + r * 3) % PETALS.length];
        return put(`leisure_flower_${BUNCHES[(i + r) % 3]}`, { bloom, bloom_dark: shade(bloom, 0.78) }, x, y, r ? -0.2 : 0.2);
      })),
    ];
  },
  statue: ({ tones }) => [put('leisure_statue', { top: tones.top, metal_trim: tones.trim })],
  sculpture: ({ tones }) => [put('leisure_sculpture', { metal_trim: tones.trim })],
  globe: ({ tones }) => [put('leisure_globe', { wood: tones.wood, metal_trim: tones.trim })],
  flag: ({ tones }) => [put('leisure_flag', { wood: tones.wood, metal_trim: tones.trim })],
  engine: () => [put('leisure_engine')],
  clay: () => [put('leisure_clay')],
  jukebox: ({ tones }) => [put('leisure_jukebox', { wood: tones.wood, metal_trim: tones.trim })],
  cabinet: ({ p, w, d, h }) => {
    // one colour always runs the same game, so a full arcade is still only a few draw calls
    const body = p.color ?? 0x2f86a8;
    const game = GAMES[((body >> 16) + (body >> 8) + body) % 3];
    return [put(`leisure_cabinet_${game}`, { body, body_dark: shade(body, 0.55) }, 0, 0, 0, 0, [w / 0.8, h / 1.8, d / 0.85])];
  },
  pool: ({ w, d }) => {
    const long = modules(w - 0.7, 1), short = modules(d - 0.7, 1);
    return [
      ...[1, -1].flatMap((s) => [
        ...long.at.map((x) => put('leisure_pool_side', undefined, x, 0, (s * d) / 2, s > 0 ? 0 : N, [long.stretch, 1, 1])),
        ...short.at.map((z) => put('leisure_pool_side', undefined, (s * w) / 2, 0, z, (s * N) / 2, [short.stretch, 1, 1])),
        ...long.at.filter((_, i) => i % 2 === 0).map((x) => put('leisure_pool_lamp', undefined, x, 0, (s * d) / 2, s > 0 ? 0 : N)),
      ]),
      ...[[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, z], i) => put('leisure_pool_corner', undefined, (x * w) / 2, 0, (z * d) / 2, (i * N) / 2)),
      ...long.at.flatMap((x, i) => short.at.map((z, j) => put('leisure_pool_water', undefined, x, 0, z, (i + j) % 2 ? N : 0, [long.stretch, 1, short.stretch]))),
      put('leisure_pool_ladder', undefined, w / 2, 0, 0, N / 2),
    ];
  },
  pool_table: ({ w, d, tones }) => [put('leisure_pool_table', { wood: tones.wood, wood_dark: shade(tones.wood, 0.7), metal_trim: tones.trim }, 0, 0, 0, 0, [w / 2.6, 1, d / 1.45])],
  plane: () => [put('leisure_plane')],
  lens: ({ tones }) => [put('leisure_lens', { metal_trim: tones.trim })],
  scope: ({ tones }) => [put('leisure_scope', { wood: tones.wood, metal_trim: tones.trim })],
};
