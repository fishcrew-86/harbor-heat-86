// Room fittings for the art library (src/game/render/artModels.ts), placed by src/game/render/roomArt.ts. Rebuild from the repo root:
//   ba --session rooms script --params '{"out":"<abs path>/src/assets/models/art/rooms.glb"}' art/baku/rooms.js
// Each group is one model on its own origin with its front to +z. Wall pieces have their back on z = 0 and their foot on
// y = 0; ceiling pieces hang down from y = 0. `room_run_*` are 1 m lengths along x that the game stretches to fit.
// Material names set the finish (metal_, gloss_, glow_, glass_, else matte); casing, wall, fabric, wood, trim and paint
// are recoloured to suit the room.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, prism, turned, rod, path, loft, finish } = kit({
  casing: 0xe6ddc8, casing_dark: 0xc4b99e, wall: 0xd9c9a3, fabric: 0x9a5a34, fabric_dark: 0x7c4528, wood: 0x7a4f34, wood_dark: 0x553522, trim: 0xc9a45c,
  paint: 0x3f5a6a, paint_dark: 0x2e4350, cream: 0xe9e2cf, ivory: 0xd8cfb8, black: 0x232225, grey: 0x7d8280, paper: 0xf1ebdc, yellow: 0xe3b23c, red: 0xb8362c,
  blue: 0x2f5f88, green: 0x4d7a50, teal: 0x2f8a86, orange: 0xd9742c, cork: 0xb98a56, rubber: 0x34322f, rubber_light: 0x484640, coir: 0x9a7648, coir_dark: 0x6d5030,
  metal_steel: 0x9ba19f, metal_dark: 0x565b5c, metal_brass: 0xc9a045, metal_galv: 0xaab0ac, metal_paint: 0xd9d5c6, metal_rust: 0x8a5a40, metal_copper: 0xb0714a,
  gloss_red: 0xc23428, gloss_white: 0xeee9dc, gloss_green: 0x3b6b52, gloss_black: 0x1d1d20, gloss_glaze: 0x4a7f86,
  glow_warm: 0xffefcf, glow_tube: 0xfffaea, glow_louvre: 0xe2dccb, glow_red: 0xff5a48, glow_amber: 0xffc45a, glow_green: 0x7dffb0,
  glass_clear: 0xcfe0e2,
});
const range = (n) => [...Array(n).keys()];
const TAU = Math.PI * 2;
const circle = (n, r, at) => range(n).map((i) => at(Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r));
const screw = (g, x, y, z, r = 0.012) => turned(g, 'metal_steel', 'z', [x, y, z], [[0, r], [0.006, r * 0.7]], 6);

/* ---------- runs: 1 m long, stretched along x ---------- */
// a profile is an outline of [out from the wall, up]. Faces are 3 cm or more: narrower ones break into dashes across a room
const run = (g, mat, outline) => prism(g, mat, outline, -0.5, 0.5);
run('room_run_skirting', 'casing', [[0, 0.04], [0.034, 0.04], [0.034, 0.115], [0, 0.16]]);
run('room_run_skirting', 'casing_dark', [[0, 0], [0.045, 0], [0.034, 0.045], [0, 0.045]]);
run('room_run_rail', 'casing', [[0, 0], [0.042, 0.035], [0.042, 0.07], [0, 0.095]]);
run('room_run_cornice', 'casing', [[0, 0], [0, -0.21], [0.03, -0.2], [0.065, -0.11], [0.155, -0.04], [0.155, 0]]);
run('room_run_cornice', 'casing_dark', [[0, -0.2], [0, -0.255], [0.02, -0.255], [0.03, -0.2]]);
run('room_run_trim', 'casing', [[0, 0], [0, -0.09], [0.02, -0.09], [0.05, -0.035], [0.05, 0]]);
run('room_run_bumper', 'yellow', [[0, 0], [0.02, 0], [0.034, 0.03], [0.034, 0.09], [0.02, 0.12], [0, 0.12]]);
run('room_run_bumper', 'black', [[0, 0.12], [0.02, 0.12], [0.004, 0.165], [0, 0.165]]);
// a steel I-beam and a chamfered timber one, hanging from their tops
box('room_run_ibeam', 'paint', 1, 0.035, 0.24, 0, -0.0175, 0);
box('room_run_ibeam', 'paint_dark', 1, 0.24, 0.05, 0, -0.155, 0);
box('room_run_ibeam', 'paint', 1, 0.035, 0.24, 0, -0.29, 0);
prism('room_run_timber', 'wood', [[-0.12, 0], [-0.12, -0.19], [-0.085, -0.225], [0.085, -0.225], [0.12, -0.19], [0.12, 0]], -0.5, 0.5);
prism('room_run_timber', 'wood_dark', [[-0.05, -0.224], [-0.05, -0.229], [0.05, -0.229], [0.05, -0.224]], -0.5, 0.5);
prism('room_run_joist', 'wood', [[-0.045, 0], [-0.045, -0.15], [0.045, -0.15], [0.045, 0]], -0.5, 0.5);
// where a beam meets the wall: a bolted plate, a carved bracket
box('room_beam_shoe', 'paint_dark', 0.05, 0.42, 0.34, 0, -0.21, 0, 0.01);
for (const y of [-0.07, -0.35]) for (const z of [-0.125, 0.125]) for (const s of [-1, 1]) turned('room_beam_shoe', 'metal_steel', 'x', [s * 0.025, y, z], s > 0 ? [[0, 0.02], [0.016, 0.016]] : [[0, 0.02], [-0.016, 0.016]], 6);
// a bracket reaching out from the wall along +z, under the end of a beam
prism('room_beam_bracket', 'wood', [[0, -0.2], [0.42, -0.2], [0.4, -0.27], [0.27, -0.31], [0.14, -0.42], [0.09, -0.58], [0, -0.62]], -0.07, 0.07, 0.012);
box('room_beam_bracket', 'wood_dark', 0.18, 0.52, 0.03, 0, -0.42, 0.015, 0.006);

/* ---------- pipes and ducts, 2 m long along x, hanging from y = 0 ---------- */
turned('room_duct', 'metal_galv', 'x', [-1, -0.3, 0], [[0, 0.2], [2, 0.2]], 12);
for (const x of [-0.98, 0, 0.98]) turned('room_duct', 'metal_steel', 'x', [x - 0.025, -0.3, 0], [[0, 0.214], [0.05, 0.214]], 12);
for (const z of [-0.2, 0.2]) box('room_duct', 'metal_dark', 0.03, 0.3, 0.012, -0.5, -0.15, z * 1.06);
box('room_duct', 'metal_dark', 0.03, 0.012, 0.45, -0.5, -0.512, 0);
// the end of a run: an elbow up through a collar in the ceiling, 0.31 m over the duct's own top
{
  const ring = (a) => range(12).map((i) => { const t = ((i + 0.5) / 12) * TAU, r = 0.26 + Math.cos(t) * 0.2; return [Math.sin(a) * r, -0.04 - Math.cos(a) * r, Math.sin(t) * 0.2]; });
  loft('room_duct_end', 'metal_galv', [...range(5).map((i) => ring((i / 4) * TAU / 4)), ring(TAU / 4).map(([x, , z]) => [x, 0.31, z])]);
  turned('room_duct_end', 'metal_steel', 'x', [-0.025, -0.3, 0], [[0, 0.214], [0.05, 0.214]], 12); turned('room_duct_end', 'metal_steel', 'y', [0.26, -0.03, 0], [[0, 0.214], [0.05, 0.214]], 12);
  turned('room_duct_end', 'metal_steel', 'y', [0.26, 0.31, 0], [[0, 0.29], [-0.03, 0.29], [-0.05, 0.22]], 12);
}
// an outlet that blows down and out
loft('room_duct_outlet', 'metal_galv', [[-0.42, 0.13], [-0.52, 0.17], [-0.6, 0.24]].map(([y, r]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]));
box('room_duct_outlet', 'metal_dark', 0.42, 0.01, 0.42, 0, -0.603, 0);
for (const z of [-0.14, -0.05, 0.05, 0.14]) box('room_duct_outlet', 'metal_steel', 0.42, 0.02, 0.012, 0, -0.606, z, 0, 0.5);
for (const [z, r, m] of [[-0.12, 0.045, 'metal_copper'], [0, 0.06, 'metal_paint'], [0.13, 0.034, 'metal_rust']]) {
  turned('room_pipes', m, 'x', [-1, -0.15, z], [[0, r], [2, r]], 8);
  turned('room_pipes', m, 'x', [0.42, -0.15, z], [[0, r * 1.35], [0.1, r * 1.35]], 8);
}
for (const x of [-0.6, 0.75]) { box('room_pipes', 'metal_dark', 0.035, 0.014, 0.38, x, -0.222, 0); for (const z of [-0.18, 0.18]) box('room_pipes', 'metal_dark', 0.02, 0.222, 0.012, x, -0.111, z); }
// a riser up the wall with a valve wheel, 1 m, stretched to the ceiling; and its valve
turned('room_riser', 'metal_paint', 'y', [0, 0, 0.09], [[0, 0.05], [1, 0.05]], 8);
turned('room_riser', 'metal_copper', 'y', [0.14, 0, 0.07], [[0, 0.03], [1, 0.03]], 8);
turned('room_valve', 'metal_paint', 'y', [0, 0, 0.09], [[0, 0.075], [0.03, 0.075], [0.05, 0.06], [0.15, 0.06], [0.17, 0.075], [0.2, 0.075]], 10);
turned('room_valve', 'metal_dark', 'z', [0, 0.1, 0.13], [[0, 0.03], [0.09, 0.016]], 8);
for (const i of range(10)) { const [a, b] = [i, i + 1].map((k) => [Math.cos(k / 10 * TAU) * 0.085, 0.1 + Math.sin(k / 10 * TAU) * 0.085, 0.22]); rod('room_valve', 'gloss_red', a, b, 0.018); }
for (const a of [0, 1, 2]) rod('room_valve', 'gloss_red', [0, 0.1, 0.215], [Math.cos(a / 3 * TAU) * 0.085, 0.1 + Math.sin(a / 3 * TAU) * 0.085, 0.22], 0.014);
box('room_valve', 'metal_dark', 0.26, 0.03, 0.03, 0.06, 0.3, 0.05);

/* ---------- lights ---------- */
// a plaster rose and a frosted bowl in a brass gallery
turned('room_lamp_bowl', 'casing', 'y', [0, 0, 0], [[0, 0.36], [-0.018, 0.35], [-0.022, 0.3], [-0.038, 0.28], [-0.042, 0.2]], 16);
turned('room_lamp_bowl', 'metal_brass', 'y', [0, -0.035, 0], [[0, 0.2], [-0.03, 0.225], [-0.05, 0.215]], 16);
turned('room_lamp_bowl', 'glow_warm', 'y', [0, -0.07, 0], [[0, 0.205], [-0.05, 0.19], [-0.1, 0.135], [-0.125, 0.06]], 14);
turned('room_lamp_bowl', 'metal_brass', 'y', [0, -0.19, 0], [[0, 0.03], [-0.03, 0.02], [-0.045, 0.006]], 8);
// a fringed drum shade on a cord
turned('room_lamp_shade', 'casing', 'y', [0, 0, 0], [[0, 0.09], [-0.03, 0.075], [-0.045, 0.02]], 12);
turned('room_lamp_shade', 'black', 'y', [0, -0.04, 0], [[0, 0.008], [-0.36, 0.008]], 6);
turned('room_lamp_shade', 'fabric', 'y', [0, -0.36, 0], [[0, 0.17], [-0.02, 0.19], [-0.22, 0.29], [-0.24, 0.3]], 14);
turned('room_lamp_shade', 'trim', 'y', [0, -0.59, 0], [[0, 0.306], [-0.035, 0.306]], 14);
turned('room_lamp_shade', 'glow_warm', 'y', [0, -0.612, 0], [[0, 0.285], [-0.016, 0.27]], 14);
// an opal globe on a brass stem
turned('room_lamp_globe', 'metal_brass', 'y', [0, 0, 0], [[0, 0.1], [-0.025, 0.09], [-0.05, 0.025], [-0.34, 0.014], [-0.35, 0.05], [-0.39, 0.085], [-0.41, 0.085]], 12);
turned('room_lamp_globe', 'glow_warm', 'y', [0, -0.4, 0], [[0, 0.08], [-0.05, 0.15], [-0.14, 0.19], [-0.23, 0.17], [-0.3, 0.1], [-0.325, 0.03]], 12);
// a ceiling panel with a louvre, set in a tile grid. The louvre stands in the tubes' light: grey blades hid the lit panel behind them
for (const s of [-1, 1]) { box('room_lamp_panel', 'metal_paint', 1.32, 0.055, 0.05, 0, -0.0275, s * 0.315, 0.01); box('room_lamp_panel', 'metal_paint', 0.05, 0.055, 0.6, s * 0.635, -0.0275, 0, 0.01); }
box('room_lamp_panel', 'glow_tube', 1.24, 0.012, 0.6, 0, -0.014, 0);
box('room_lamp_panel', 'glow_louvre', 1.24, 0.03, 0.014, 0, -0.036, 0);
for (const i of range(7)) box('room_lamp_panel', 'glow_louvre', 0.012, 0.026, 0.6, (i - 3) * 0.175, -0.034, 0);
// a twin-tube batten under a folded reflector, on chains
prism('room_lamp_batten', 'metal_paint', [[-0.19, -0.3], [-0.06, -0.21], [0.06, -0.21], [0.19, -0.3], [0.185, -0.31], [0.05, -0.235], [-0.05, -0.235], [-0.185, -0.31]], -0.78, 0.78);
box('room_lamp_batten', 'grey', 1.5, 0.05, 0.1, 0, -0.19, 0, 0.012);
for (const z of [-0.07, 0.07]) { turned('room_lamp_batten', 'glow_tube', 'x', [-0.7, -0.285, z], [[0, 0.02], [1.4, 0.02]], 6); for (const s of [-1, 1]) box('room_lamp_batten', 'metal_dark', 0.03, 0.07, 0.05, s * 0.72, -0.265, z); }
for (const x of [-0.55, 0.55]) rod('room_lamp_batten', 'metal_dark', [x, 0, 0], [x, -0.17, 0], 0.014);
// a bell-shaped factory light in a cage
turned('room_lamp_bay', 'metal_dark', 'y', [0, 0, 0], [[0, 0.07], [-0.03, 0.06], [-0.04, 0.016], [-0.22, 0.016]], 10);
turned('room_lamp_bay', 'gloss_green', 'y', [0, -0.2, 0], [[0, 0.07], [-0.13, 0.085], [-0.17, 0.13], [-0.27, 0.27], [-0.3, 0.29], [-0.315, 0.285]], 14);
turned('room_lamp_bay', 'glow_warm', 'y', [0, -0.505, 0], [[0, 0.255], [-0.02, 0.2], [-0.045, 0.1]], 14);
for (const a of [0, 1, 2]) { const [c, s] = [Math.cos(a / 3 * Math.PI), Math.sin(a / 3 * Math.PI)]; path('room_lamp_bay', 'metal_dark', [[-0.27 * c, -0.51, -0.27 * s], [-0.14 * c, -0.585, -0.14 * s], [0.14 * c, -0.585, 0.14 * s], [0.27 * c, -0.51, 0.27 * s]], 0.012); }
// a fluted wall light
turned('room_sconce', 'metal_brass', 'z', [0, 0.12, 0], [[0, 0.075], [0.015, 0.07], [0.025, 0.03], [0.07, 0.02]], 10);
turned('room_sconce', 'metal_brass', 'y', [0, 0.1, 0.1], [[0, 0.015], [0.03, 0.045], [0.05, 0.05]], 10);
turned('room_sconce', 'glow_warm', 'y', [0, 0.145, 0.1], [[0, 0.045], [0.08, 0.075], [0.17, 0.095], [0.18, 0.085]], 10);
// a four-blade fan with cane-coloured blades and pull cord, switched off for the winter
turned('room_fan', 'metal_brass', 'y', [0, 0, 0], [[0, 0.085], [-0.04, 0.075], [-0.055, 0.02], [-0.24, 0.02], [-0.25, 0.1], [-0.28, 0.13], [-0.36, 0.13], [-0.39, 0.09], [-0.4, 0.05]], 12);
turned('room_fan', 'glow_warm', 'y', [0, -0.4, 0], [[0, 0.075], [-0.04, 0.1], [-0.09, 0.085], [-0.12, 0.035]], 10);
for (const i of range(4)) {
  const a = i / 4 * TAU + 0.4, at = (r, w, y) => [Math.cos(a) * r - Math.sin(a) * w, y, Math.sin(a) * r + Math.cos(a) * w];
  rod('room_fan', 'metal_brass', at(0.1, 0, -0.33), at(0.26, 0, -0.335), 0.05, 0.012, [0, 1, 0]);
  const plan = [[0.22, 0.05], [0.3, 0.07], [0.66, 0.085], [0.72, 0.06], [0.72, -0.06], [0.66, -0.085], [0.3, -0.07], [0.22, -0.05]];
  loft('room_fan', 'wood', [-0.336, -0.35].map((y) => plan.map(([r, w]) => at(r, w, y + w * 0.16))));
  loft('room_fan', 'cork', [-0.35, -0.353].map((y) => plan.map(([r, w]) => at(0.47 + (r - 0.47) * 0.72, w * 0.66, y + w * 0.106))));
}
rod('room_fan', 'metal_brass', [0.06, -0.42, 0], [0.06, -0.66, 0], 0.006);
turned('room_fan', 'wood_dark', 'y', [0.06, -0.66, 0], [[0, 0.008], [-0.03, 0.014], [-0.045, 0.006]], 6);

/* ---------- small ceiling things ---------- */
for (const [r, y] of [[0.3, 0], [0.21, -0.012], [0.12, -0.024]]) loft('room_vent', 'metal_paint', [[r, y], [r - 0.05, y - 0.022]].map(([q, h]) => [[-q, h, -q], [q, h, -q], [q, h, q], [-q, h, q]]));
box('room_vent', 'black', 0.12, 0.004, 0.12, 0, -0.05, 0);
turned('room_smoke', 'cream', 'y', [0, 0, 0], [[0, 0.075], [-0.02, 0.075], [-0.03, 0.055], [-0.05, 0.05], [-0.055, 0.035]], 12);
turned('room_smoke', 'red', 'y', [0.035, -0.048, 0], [[0, 0.007], [-0.008, 0.005]], 6);
turned('room_sprinkler', 'metal_paint', 'y', [0, 0, 0], [[0, 0.045], [-0.01, 0.04]], 10);
turned('room_sprinkler', 'metal_brass', 'y', [0, -0.01, 0], [[0, 0.016], [-0.045, 0.012], [-0.05, 0.034], [-0.056, 0.034]], 8);
// a corner loudspeaker, tilted down at the room
loft('room_speaker', 'wood', [[[-0.17, 0, 0], [0.17, 0, 0], [0.17, 0.25, 0], [-0.17, 0.25, 0]], [[-0.17, -0.03, 0.12], [0.17, -0.03, 0.12], [0.17, 0.25, 0.2], [-0.17, 0.25, 0.2]]]);
loft('room_speaker', 'black', [[[-0.145, 0, 0.13], [0.145, 0, 0.13], [0.145, 0.225, 0.195], [-0.145, 0.225, 0.195]], [[-0.145, -0.002, 0.138], [0.145, -0.002, 0.138], [0.145, 0.223, 0.203], [-0.145, 0.223, 0.203]]]);
box('room_speaker', 'metal_brass', 0.07, 0.018, 0.006, 0.08, 0.025, 0.15);

/* ---------- on every wall ---------- */
box('room_socket', 'cream', 0.15, 0.09, 0.012, 0, 0.045, 0.006, 0.004);
for (const s of [-1, 1]) { box('room_socket', 'ivory', 0.05, 0.06, 0.006, s * 0.036, 0.045, 0.014); for (const e of [-1, 1]) box('room_socket', 'black', 0.007, 0.018, 0.002, s * 0.036 + e * 0.01, 0.052, 0.018); }
screw('room_socket', 0, 0.045, 0.012, 0.006);
box('room_switch', 'cream', 0.085, 0.13, 0.012, 0, 0.065, 0.006, 0.004);
box('room_switch', 'ivory', 0.03, 0.05, 0.014, 0, 0.065, 0.014, 0, 0.25);
for (const y of [0.018, 0.112]) screw('room_switch', 0, y, 0.012, 0.006);
turned('room_thermostat', 'cream', 'z', [0, 0.06, 0], [[0, 0.06], [0.02, 0.058], [0.03, 0.045]], 14);
turned('room_thermostat', 'metal_brass', 'z', [0, 0.06, 0.03], [[0, 0.038], [0.014, 0.034]], 14);
box('room_thermostat', 'red', 0.004, 0.026, 0.003, 0.008, 0.07, 0.046);
// a cast-iron radiator on feet, its pipe into the floor
for (const i of range(7)) {
  const x = (i - 3) * 0.126;
  for (const z of [0.07, 0.15]) turned('room_radiator', 'casing', 'y', [x, 0.13, z], [[0, 0.042], [0.49, 0.042]], 6);
  prism('room_radiator', 'casing', [[0.03, 0.6], [0.03, 0.64], [0.06, 0.67], [0.16, 0.67], [0.19, 0.64], [0.19, 0.6]], x - 0.05, x + 0.05);
  box('room_radiator', 'casing_dark', 0.127, 0.05, 0.13, x, 0.155, 0.11);
}
for (const s of [-1, 1]) for (const z of [0.07, 0.15]) turned('room_radiator', 'casing_dark', 'y', [s * 0.385, 0, z], [[0, 0.028], [0.03, 0.02], [0.13, 0.026]], 6);
path('room_radiator', 'metal_copper', [[0.43, 0.16, 0.11], [0.52, 0.16, 0.11], [0.52, 0, 0.11]], 0.024);
turned('room_radiator', 'metal_brass', 'x', [0.46, 0.16, 0.11], [[0, 0.026], [0.04, 0.026]], 8);
turned('room_radiator', 'black', 'y', [0.52, 0.17, 0.11], [[0, 0.02], [0.02, 0.028], [0.05, 0.024]], 8);
// a grille with slanted slats
box('room_grille', 'metal_paint', 0.6, 0.36, 0.012, 0, 0.18, 0.006); box('room_grille', 'black', 0.52, 0.28, 0.004, 0, 0.18, 0.014);
for (const i of range(6)) box('room_grille', 'metal_paint', 0.52, 0.034, 0.006, 0, 0.065 + i * 0.046, 0.022, 0, 0.6);
for (const s of [-1, 1]) { box('room_grille', 'metal_paint', 0.045, 0.36, 0.034, s * 0.28, 0.18, 0.017, 0.006); box('room_grille', 'metal_paint', 0.6, 0.045, 0.034, 0, 0.18 + s * 0.158, 0.017, 0.006); screw('room_grille', s * 0.28, 0.18, 0.034, 0.009); }

/* ---------- clocks and notices ---------- */
const hands = (g, mat, y, z, r) => { rod(g, mat, [0, y, z], [-r * 0.42, y + r * 0.35, z], 0.022 * r / 0.15, 0.004, [0, 0, 1]); rod(g, mat, [0, y, z + 0.005], [r * 0.3, y + r * 0.72, z + 0.005], 0.015 * r / 0.15, 0.004, [0, 0, 1]); };
const ticks = (g, mat, y, z, r) => { for (const i of range(12)) { const a = i / 12 * TAU, p = (k) => [Math.sin(a) * r * k, y + Math.cos(a) * r * k, z]; rod(g, mat, p(i % 3 ? 0.86 : 0.76), p(0.94), i % 3 ? 0.008 : 0.016, 0.004, [0, 0, 1]); } };
// schoolroom clock
turned('room_clock', 'paint', 'z', [0, 0.19, 0], [[0, 0.19], [0.04, 0.19], [0.055, 0.175], [0.055, 0.155]], 18);
turned('room_clock', 'paper', 'z', [0, 0.19, 0.054], [[0, 0.156], [0.005, 0.154]], 18);
ticks('room_clock', 'black', 0.19, 0.06, 0.15); hands('room_clock', 'black', 0.19, 0.063, 0.15);
turned('room_clock', 'red', 'z', [0, 0.19, 0.062], [[0, 0.014], [0.012, 0.01]], 8);
// brass sunburst for a sitting room
for (const i of range(16)) { const a = i / 16 * TAU, r = i % 2 ? 0.25 : 0.33; rod('room_clock_sun', i % 2 ? 'wood' : 'metal_brass', [Math.sin(a) * 0.1, 0.33 + Math.cos(a) * 0.1, 0.018], [Math.sin(a) * r, 0.33 + Math.cos(a) * r, 0.018], i % 2 ? 0.03 : 0.016, 0.012, [0, 0, 1]); }
turned('room_clock_sun', 'wood_dark', 'z', [0, 0.33, 0], [[0, 0.125], [0.035, 0.12], [0.045, 0.105]], 16);
turned('room_clock_sun', 'paper', 'z', [0, 0.33, 0.045], [[0, 0.1], [0.004, 0.098]], 16);
ticks('room_clock_sun', 'metal_brass', 0.33, 0.051, 0.095); hands('room_clock_sun', 'black', 0.33, 0.055, 0.09);
// punch clock with its card racks
box('room_timeclock', 'paint', 0.32, 0.42, 0.2, 0, 0.43, 0.1, 0.025); box('room_timeclock', 'metal_steel', 0.34, 0.03, 0.21, 0, 0.27, 0.105, 0.006);
turned('room_timeclock', 'paper', 'z', [0, 0.5, 0.2], [[0, 0.105], [0.006, 0.1]], 14); ticks('room_timeclock', 'black', 0.5, 0.208, 0.095); hands('room_timeclock', 'black', 0.5, 0.212, 0.09);
box('room_timeclock', 'black', 0.14, 0.02, 0.01, 0, 0.33, 0.202); box('room_timeclock', 'paper', 0.1, 0.09, 0.004, 0, 0.36, 0.212, 0, 0.12);
for (const s of [-1, 1]) {
  box('room_timeclock', 'metal_dark', 0.28, 0.64, 0.03, s * 0.36, 0.38, 0.015, 0.006);
  for (const i of range(5)) { box('room_timeclock', 'metal_steel', 0.26, 0.035, 0.03, s * 0.36, 0.1 + i * 0.12, 0.043); for (const j of [-1, 0, 1]) if ((i * 3 + j + s) % 4) box('room_timeclock', (i + j) % 3 ? 'paper' : 'yellow', 0.066, 0.08, 0.005, s * 0.36 + j * 0.08, 0.145 + i * 0.12, 0.035); }
}
// cork board with notes
box('room_noticeboard', 'cork', 1.1, 0.74, 0.02, 0, 0.4, 0.012);
for (const s of [-1, 1]) { box('room_noticeboard', 'wood', 1.18, 0.045, 0.036, 0, 0.4 + s * 0.375, 0.018, 0.008); box('room_noticeboard', 'wood', 0.045, 0.72, 0.036, s * 0.567, 0.4, 0.018, 0.008); }
for (const [x, y, w, h, m, t] of [[-0.38, 0.5, 0.2, 0.27, 'paper', 0.02], [-0.13, 0.55, 0.17, 0.13, 'yellow', -0.05], [-0.14, 0.32, 0.21, 0.24, 'paper', 0.03], [0.1, 0.48, 0.18, 0.25, 'teal', -0.03], [0.34, 0.54, 0.22, 0.16, 'paper', 0.04], [0.33, 0.29, 0.17, 0.24, 'orange', -0.04], [0.1, 0.24, 0.14, 0.1, 'yellow', 0.06], [-0.38, 0.22, 0.15, 0.15, 'blue', -0.06]]) {
  rod('room_noticeboard', m, [x - Math.sin(t) * h / 2, y - h / 2, 0.026], [x + Math.sin(t) * h / 2, y + h / 2, 0.026], w, 0.005, [1, 0, 0]);
  turned('room_noticeboard', 'red', 'z', [x, y + h / 2 - 0.02, 0.028], [[0, 0.009], [0.012, 0.006]], 6);
  if (h > 0.2) for (const i of range(4)) box('room_noticeboard', m === 'paper' ? 'grey' : 'paper', w * (i === 3 ? 0.4 : 0.7), 0.01, 0.002, x, y + h * 0.2 - i * 0.032, 0.03);
}
// EXIT over a street door
box('room_exit', 'metal_dark', 0.48, 0.22, 0.07, 0, 0.11, 0.035, 0.01); box('room_exit', 'gloss_white', 0.43, 0.17, 0.006, 0, 0.11, 0.072);
const bar = (x, y, w, h, t = 0) => rod('room_exit', 'glow_red', [x - Math.sin(t) * h / 2, y - h / 2, 0.077], [x + Math.sin(t) * h / 2, y + h / 2, 0.077], w, 0.004, [1, 0, 0]);
bar(-0.16, 0.11, 0.018, 0.1); for (const y of [0.069, 0.11, 0.151]) bar(-0.133, y, 0.07, 0.018);
bar(-0.05, 0.11, 0.02, 0.112, 0.5); bar(-0.05, 0.11, 0.02, 0.112, -0.5); bar(0.04, 0.11, 0.018, 0.1); bar(0.13, 0.11, 0.018, 0.1); bar(0.13, 0.151, 0.08, 0.018);

/* ---------- homes and shops ---------- */
// coat hooks: a mackintosh, a cap and an empty peg
box('room_hooks', 'wood', 0.9, 0.13, 0.025, 0, 1.0, 0.0125, 0.01);
for (const x of [-0.34, -0.11, 0.11, 0.34]) { rod('room_hooks', 'metal_brass', [x, 1.0, 0.02], [x, 0.98, 0.09], 0.018); rod('room_hooks', 'metal_brass', [x, 0.98, 0.09], [x, 1.03, 0.11], 0.018); turned('room_hooks', 'metal_brass', 'y', [x, 1.03, 0.11], [[0, 0.014], [0.018, 0.01]], 6); }
loft('room_hooks', 'fabric', [[0.99, 0.05, 0.03], [0.9, 0.19, 0.055], [0.7, 0.17, 0.06], [0.25, 0.22, 0.075], [0.1, 0.23, 0.07]].map(([y, w, d]) => [[-0.34 - w, y, 0.03], [-0.34 - w * 0.5, y, 0.05 + d], [-0.34 + w * 0.5, y, 0.05 + d], [-0.34 + w, y, 0.03]]));
for (const s of [-1, 1]) loft('room_hooks', 'fabric_dark', [[0.88, 0.035], [0.6, 0.05], [0.36, 0.045]].map(([y, r], i) => circle(6, r, (a, b) => [-0.34 + s * (0.17 + i * 0.03) + a, y, 0.08 + b])));
turned('room_hooks', 'paint', 'z', [0.34, 0.95, 0.07], [[0, 0.11], [0.05, 0.115], [0.1, 0.07], [0.115, 0.02]], 10); box('room_hooks', 'paint_dark', 0.17, 0.02, 0.11, 0.34, 0.85, 0.11, 0.008, 0.5);
// a bracketed shelf of books and ornaments
box('room_shelf', 'wood', 1.2, 0.035, 0.22, 0, 0.2, 0.11, 0.008);
for (const x of [-0.45, 0.45]) prism('room_shelf', 'wood_dark', [[0, 0.18], [0.18, 0.18], [0.16, 0.14], [0.06, 0.1], [0.03, 0], [0, 0]], x - 0.015, x + 0.015);
let bx = -0.55; for (const [w, h, m] of [[0.04, 0.24, 'red'], [0.05, 0.21, 'blue'], [0.035, 0.26, 'green'], [0.045, 0.22, 'paper'], [0.05, 0.25, 'fabric'], [0.035, 0.2, 'teal'], [0.05, 0.23, 'yellow']]) { box('room_shelf', m, w - 0.004, h, 0.16, bx + w / 2, 0.218 + h / 2, 0.1, 0.004); box('room_shelf', 'trim', w - 0.002, 0.012, 0.162, bx + w / 2, 0.218 + h * 0.8, 0.1); bx += w; }
rod('room_shelf', 'orange', [-0.21, 0.225, 0.1], [-0.15, 0.43, 0.1], 0.16, 0.035, [0, 0, 1]);
turned('room_shelf', 'gloss_glaze', 'y', [0.04, 0.218, 0.11], [[0, 0.04], [0.05, 0.07], [0.11, 0.06], [0.15, 0.028], [0.18, 0.036]], 10);
turned('room_shelf', 'coir', 'y', [0.28, 0.218, 0.11], [[0, 0.05], [0.09, 0.065], [0.1, 0.06]], 9);
for (const i of range(7)) { const a = i / 7 * TAU, r = i % 2 ? 0.14 : 0.1; loft('room_shelf', 'green', [[[0.28, 0.3, 0.11], [0.29, 0.3, 0.12], [0.28, 0.31, 0.12]], [[0.28 + Math.cos(a) * r - 0.02, 0.42 - (i % 3) * 0.05, 0.11 + Math.sin(a) * r * 0.5], [0.28 + Math.cos(a) * r + 0.02, 0.42 - (i % 3) * 0.05, 0.11 + Math.sin(a) * r * 0.5], [0.28 + Math.cos(a) * r, 0.44 - (i % 3) * 0.05, 0.12 + Math.sin(a) * r * 0.5]]]); }
box('room_shelf', 'metal_brass', 0.15, 0.19, 0.02, 0.48, 0.31, 0.12, 0.006, -0.15); box('room_shelf', 'paper', 0.115, 0.15, 0.006, 0.48, 0.31, 0.132, 0, -0.15);
// a picture frame, 1 x 1 with the picture 0.86 across, stretched to the print it holds
for (const s of [-1, 1]) { box('room_frame', 'wood', 1, 0.06, 0.045, 0, 0.5 + s * 0.47, 0.0225, 0.014); box('room_frame', 'wood', 0.06, 0.88, 0.045, s * 0.47, 0.5, 0.0225, 0.014); box('room_frame', 'trim', 0.88, 0.03, 0.024, 0, 0.5 + s * 0.426, 0.016); box('room_frame', 'trim', 0.014, 0.88, 0.03, s * 0.433, 0.5, 0.02); }
box('room_frame', 'paper', 0.88, 0.88, 0.012, 0, 0.5, 0.008);
// an arched mirror
const arch = (w, h, r) => [[-w, 0], [w, 0], ...range(7).map((i) => [Math.cos(i / 6 * Math.PI) * w, h + Math.sin(i / 6 * Math.PI) * r])];
loft('room_mirror', 'metal_brass', [0, 0.03].map((z) => arch(0.3, 0.62, 0.2).map(([x, y]) => [x, y, z])), 0.008);
loft('room_mirror', 'metal_galv', [0.03, 0.036].map((z) => arch(0.25, 0.62, 0.155).map(([x, y]) => [x, Math.max(0.05, y), z])));
rod('room_mirror', 'gloss_white', [-0.14, 0.2, 0.039], [0.1, 0.62, 0.039], 0.035, 0.003, [1, 0, 0]);
// three flying gulls, the harbour's answer to flying ducks
for (const [x, y, k] of [[-0.3, 0.05, 1], [0.05, 0.22, 0.8], [0.32, 0.4, 0.6]]) {
  loft('room_gulls', 'gloss_white', [[-0.13, 0.008], [-0.06, 0.035], [0.06, 0.04], [0.12, 0.02], [0.15, 0.004]].map(([d, r]) => circle(6, r * k, (a, b) => [x + d * k, y + a * 0.7 + d * 0.2 * k, 0.03 + b * 0.6])));
  loft('room_gulls', 'grey', [[[x - 0.03 * k, y, 0.04], [x + 0.07 * k, y + 0.02 * k, 0.04], [x + 0.02 * k, y + 0.01, 0.055]], [[x - 0.12 * k, y + 0.16 * k, 0.05], [x - 0.07 * k, y + 0.18 * k, 0.05], [x - 0.09 * k, y + 0.17 * k, 0.056]]]);
  turned('room_gulls', 'orange', 'x', [x + 0.145 * k, y + 0.03 * k, 0.03], [[0, 0.007 * k], [0.035 * k, 0.002]], 5);
}
// a wall telephone with its curly cord
box('room_phone', 'gloss_glaze', 0.2, 0.28, 0.06, 0, 0.42, 0.03, 0.02); turned('room_phone', 'paper', 'z', [0, 0.4, 0.06], [[0, 0.075], [0.012, 0.07]], 12);
for (const i of range(9)) { const a = i / 11 * TAU + 0.6; turned('room_phone', 'black', 'z', [Math.cos(a) * 0.052, 0.4 + Math.sin(a) * 0.052, 0.072], [[0, 0.011], [0.002, 0.011]], 6); }
path('room_phone', 'gloss_glaze', [[-0.11, 0.55, 0.075], [-0.07, 0.565, 0.1], [0.07, 0.565, 0.1], [0.11, 0.55, 0.075]], 0.04, 0.045, [0, 1, 0]);
path('room_phone', 'black', [[-0.08, 0.29, 0.03], [-0.1, 0.12, 0.05], [-0.06, 0.02, 0.05], [0, 0.0, 0.05], [0.05, 0.06, 0.05], [0.03, 0.29, 0.04]], 0.013);
// a pay phone in a steel hood
loft('room_payphone', 'paint', [[[-0.32, 0, 0], [0.32, 0, 0], [0.32, 0.95, 0], [-0.32, 0.95, 0]], [[-0.32, 0, 0.03], [0.32, 0, 0.03], [0.32, 0.95, 0.03], [-0.32, 0.95, 0.03]]]);
for (const s of [-1, 1]) prism('room_payphone', 'metal_steel', [[0.02, 0], [0.2, 0.05], [0.34, 0.3], [0.34, 0.95], [0.02, 0.95]], s * 0.32 - 0.012, s * 0.32 + 0.012);
box('room_payphone', 'paint', 0.67, 0.15, 0.35, 0, 0.93, 0.185, 0.015); for (const x of [-0.18, -0.06, 0.06, 0.18]) box('room_payphone', 'paper', 0.05, 0.06, 0.006, x, 0.93, 0.363);
box('room_payphone', 'gloss_black', 0.3, 0.52, 0.13, 0.02, 0.45, 0.095, 0.015); box('room_payphone', 'metal_steel', 0.24, 0.16, 0.01, 0.05, 0.6, 0.162);
for (const i of range(12)) box('room_payphone', 'paper', 0.03, 0.022, 0.008, 0.05 + (i % 3 - 1) * 0.045, 0.485 - Math.floor(i / 3) * 0.036, 0.163);
box('room_payphone', 'metal_steel', 0.08, 0.05, 0.02, 0.09, 0.25, 0.16); path('room_payphone', 'gloss_black', [[-0.2, 0.62, 0.12], [-0.2, 0.6, 0.19], [-0.2, 0.42, 0.19], [-0.2, 0.4, 0.12]], 0.045);
path('room_payphone', 'metal_steel', [[-0.2, 0.38, 0.14], [-0.21, 0.17, 0.16], [-0.12, 0.1, 0.16], [-0.06, 0.2, 0.14]], 0.014); box('room_payphone', 'metal_steel', 0.6, 0.02, 0.2, 0, 0.06, 0.11);

/* ---------- workplaces ---------- */
turned('room_extinguisher', 'gloss_red', 'y', [0, 0.02, 0.1], [[0, 0.06], [0.02, 0.078], [0.36, 0.078], [0.42, 0.05], [0.44, 0.025]], 12);
box('room_extinguisher', 'paper', 0.1, 0.12, 0.004, 0, 0.24, 0.178); box('room_extinguisher', 'black', 0.07, 0.016, 0.004, 0, 0.27, 0.181); box('room_extinguisher', 'black', 0.07, 0.008, 0.004, 0, 0.235, 0.181);
turned('room_extinguisher', 'metal_steel', 'y', [0, 0.45, 0.1], [[0, 0.026], [0.05, 0.022]], 8); rod('room_extinguisher', 'metal_dark', [0, 0.49, 0.08], [0, 0.54, 0.2], 0.026, 0.012, [1, 0, 0]); rod('room_extinguisher', 'metal_dark', [0, 0.475, 0.1], [0, 0.49, 0.2], 0.024, 0.01, [1, 0, 0]);
path('room_extinguisher', 'black', [[0.02, 0.48, 0.1], [0.1, 0.46, 0.12], [0.11, 0.3, 0.13], [0.1, 0.16, 0.14]], 0.022); turned('room_extinguisher', 'black', 'y', [0.1, 0.16, 0.14], [[0, 0.014], [-0.09, 0.028]], 8);
box('room_extinguisher', 'metal_dark', 0.05, 0.4, 0.02, 0, 0.26, 0.012); box('room_extinguisher', 'metal_steel', 0.165, 0.025, 0.17, 0, 0.32, 0.095, 0.004);
box('room_extinguisher', 'gloss_red', 0.2, 0.26, 0.012, 0, 0.82, 0.006, 0.004); box('room_extinguisher', 'paper', 0.15, 0.03, 0.004, 0, 0.9, 0.013); rod('room_extinguisher', 'paper', [0, 0.86, 0.014], [0, 0.76, 0.014], 0.03, 0.004, [1, 0, 0]); loft('room_extinguisher', 'paper', [0.012, 0.016].map((z) => [[-0.045, 0.77, z], [0.045, 0.77, z], [0, 0.715, z]]));
// breaker panel, its door ajar, conduit up the wall
box('room_fusebox', 'grey', 0.44, 0.6, 0.11, 0, 0.3, 0.055, 0.012); box('room_fusebox', 'black', 0.36, 0.5, 0.006, 0, 0.3, 0.112);
for (const i of range(12)) { box('room_fusebox', 'metal_dark', 0.075, 0.045, 0.02, (i % 2 ? 1 : -1) * 0.05, 0.12 + Math.floor(i / 2) * 0.062, 0.12); box('room_fusebox', i === 7 ? 'red' : 'paper', 0.02, 0.018, 0.016, (i % 2 ? 1 : -1) * (i === 7 ? 0.065 : 0.04), 0.12 + Math.floor(i / 2) * 0.062, 0.134); }
rod('room_fusebox', 'grey', [-0.22, 0.3, 0.112], [-0.4, 0.3, 0.3], 0.56, 0.014, [0, 1, 0]); box('room_fusebox', 'yellow', 0.09, 0.08, 0.004, 0.11, 0.51, 0.116); loft('room_fusebox', 'black', [0.117, 0.121].map((z) => [[0.1, 0.51, z], [0.115, 0.54, z], [0.112, 0.515, z], [0.122, 0.515, z], [0.106, 0.48, z], [0.11, 0.505, z]]));
for (const x of [-0.12, 0.02, 0.13]) turned('room_fusebox', 'metal_steel', 'y', [x, 0.6, 0.05], [[0, 0.028], [0.03, 0.028], [0.031, 0.017], [0.75, 0.017]], 7);
box('room_fusebox', 'metal_dark', 0.36, 0.025, 0.02, 0.005, 1.1, 0.04);
// tools on a pegboard, each with its painted shadow
box('room_toolboard', 'cork', 1.5, 0.85, 0.02, 0, 0.45, 0.025); for (const s of [-1, 1]) { box('room_toolboard', 'wood_dark', 1.56, 0.04, 0.045, 0, 0.45 + s * 0.44, 0.022, 0.008); box('room_toolboard', 'wood_dark', 0.04, 0.85, 0.045, s * 0.76, 0.45, 0.022, 0.008); }
const Z = 0.05;
for (const [i, h] of [0.34, 0.3, 0.26, 0.22, 0.18].entries()) { const x = -0.66 + i * 0.075, t = 0.8; rod('room_toolboard', 'metal_steel', [x, t, Z], [x, t - h, Z], 0.022, 0.012, [1, 0, 0]); for (const y of [t, t - h]) turned('room_toolboard', 'metal_steel', 'z', [x, y, Z - 0.008], [[0, 0.024], [0.016, 0.024]], 6); }
rod('room_toolboard', 'wood', [-0.18, 0.44, Z], [-0.18, 0.76, Z], 0.026, 0.026); box('room_toolboard', 'metal_dark', 0.14, 0.05, 0.045, -0.18, 0.78, Z, 0.01);
loft('room_toolboard', 'metal_steel', [Z - 0.004, Z + 0.002].map((z) => [[0.02, 0.78, z], [0.02, 0.68, z], [0.44, 0.7, z], [0.44, 0.75, z]])); loft('room_toolboard', 'orange', [Z - 0.012, Z + 0.014].map((z) => [[0.42, 0.67, z], [0.55, 0.65, z], [0.58, 0.79, z], [0.42, 0.79, z]]), 0.006);
for (const [i, m] of ['red', 'yellow', 'blue', 'red', 'black'].entries()) { const x = 0.03 + i * 0.075; turned('room_toolboard', m, 'y', [x, 0.46, Z], [[0, 0.014], [0.1, 0.018], [0.11, 0.01]], 6); turned('room_toolboard', 'metal_steel', 'y', [x, 0.46, Z], [[0, 0.006], [-0.16 + i * 0.015, 0.006]], 5); }
for (const i of range(9)) { const [a, b] = [i, i + 1].map((k) => [0.58 + Math.cos(k / 9 * TAU) * 0.1, 0.4 + Math.sin(k / 9 * TAU) * 0.1, Z]); rod('room_toolboard', 'orange', a, b, 0.02, 0.05, [0, 0, 1]); }
for (const s of [-1, 1]) { rod('room_toolboard', 'red', [-0.52 + s * 0.035, 0.1, Z], [-0.52 + s * 0.02, 0.26, Z], 0.022, 0.018, [1, 0, 0]); rod('room_toolboard', 'metal_dark', [-0.52 + s * 0.02, 0.26, Z], [-0.52 + s * 0.012, 0.34, Z], 0.024, 0.018, [1, 0, 0]); }
box('room_toolboard', 'metal_dark', 0.42, 0.025, 0.1, -0.1, 0.13, 0.08); for (const [i, m] of ['blue', 'red', 'green'].entries()) turned('room_toolboard', m, 'y', [-0.23 + i * 0.13, 0.143, 0.085], [[0, 0.045], [0.1, 0.045], [0.105, 0.035]], 9);
// fire hose on its reel
turned('room_hosereel', 'gloss_red', 'z', [0, 0.36, 0.03], [[0, 0.33], [0.02, 0.33], [0.021, 0.28]], 18); turned('room_hosereel', 'orange', 'z', [0, 0.36, 0.05], [[0, 0.27], [0.03, 0.285], [0.07, 0.285], [0.1, 0.27]], 16);
turned('room_hosereel', 'gloss_red', 'z', [0, 0.36, 0.15], [[0, 0.33], [0.02, 0.33]], 18); turned('room_hosereel', 'metal_steel', 'z', [0, 0.36, 0.17], [[0, 0.07], [0.03, 0.05], [0.05, 0.02]], 10);
for (const i of range(5)) { const a = i / 5 * TAU; rod('room_hosereel', 'black', [Math.cos(a) * 0.08, 0.36 + Math.sin(a) * 0.08, 0.172], [Math.cos(a) * 0.29, 0.36 + Math.sin(a) * 0.29, 0.172], 0.03, 0.006, [0, 0, 1]); }
path('room_hosereel', 'orange', [[0.27, 0.3, 0.1], [0.3, 0.06, 0.1], [0.24, -0.1, 0.1]], 0.035); turned('room_hosereel', 'metal_brass', 'y', [0.24, -0.1, 0.1], [[0, 0.026], [-0.05, 0.022], [-0.15, 0.012]], 8);
// first-aid box
box('room_firstaid', 'gloss_green', 0.38, 0.32, 0.12, 0, 0.16, 0.06, 0.018); box('room_firstaid', 'gloss_white', 0.15, 0.05, 0.006, 0, 0.18, 0.122); box('room_firstaid', 'gloss_white', 0.05, 0.15, 0.006, 0, 0.18, 0.122); box('room_firstaid', 'metal_steel', 0.06, 0.03, 0.012, 0, 0.045, 0.124); for (const y of [0.08, 0.25]) turned('room_firstaid', 'metal_steel', 'y', [-0.19, y - 0.025, 0.115], [[0, 0.01], [0.05, 0.01]], 6);
// an air conditioner through the wall
box('room_aircon', 'cream', 0.78, 0.44, 0.22, 0, 0.22, 0.11, 0.02); box('room_aircon', 'wood', 0.79, 0.06, 0.225, 0, 0.4, 0.112, 0.006); for (const i of range(8)) box('room_aircon', 'casing_dark', 0.5, 0.018, 0.014, -0.1, 0.06 + i * 0.036, 0.224, 0, 0.5); box('room_aircon', 'black', 0.17, 0.28, 0.008, 0.27, 0.19, 0.222); for (const y of [0.12, 0.24]) turned('room_aircon', 'metal_steel', 'z', [0.27, y, 0.225], [[0, 0.032], [0.025, 0.026]], 10);

/* ---------- windows and floors ---------- */
// a drawn curtain 1 x 1 m of soft pleats, its foot on y = 0, tied at a third of the way up
const pleat = (n, w, y, d) => [...range(n + 1).map((i) => [(i / n - 0.5) * w, y, 0.05 + (i % 2 ? d : 0)]), ...range(n + 1).map((i) => [(0.5 - i / n) * w, y, 0.015])];
loft('room_curtain', 'fabric', [[1, 0.95, 0.07], [0.6, 0.9, 0.08], [0.36, 0.55, 0.05]].map(([y, w, d]) => pleat(8, w, y, d)));
loft('room_curtain', 'fabric', [[0.36, 0.55, 0.05], [0.2, 0.78, 0.07], [0, 0.86, 0.08]].map(([y, w, d]) => pleat(8, w, y, d)));
box('room_curtain', 'trim', 0.6, 0.035, 0.115, 0, 0.36, 0.062, 0.01); box('room_curtain', 'fabric_dark', 0.96, 0.03, 0.13, 0, 0.985, 0.065);
turned('room_run_rod', 'metal_brass', 'x', [-0.5, 0, 0.07], [[0, 0.016], [1, 0.016]], 7);
turned('room_rod_end', 'metal_brass', 'x', [0, 0, 0.07], [[0, 0.018], [0.02, 0.034], [0.05, 0.03], [0.07, 0.008]], 8); box('room_rod_end', 'metal_brass', 0.02, 0.05, 0.07, 0, 0, 0.035);
// a venetian blind 1 m wide let down 0.62 m, hanging from y = 0
box('room_blind', 'casing', 0.985, 0.05, 0.06, 0, -0.025, 0.05, 0.008); for (const i of range(11)) box('room_blind', i % 2 ? 'casing' : 'casing_dark', 0.97, 0.004, 0.05, 0, -0.08 - i * 0.05, 0.05, 0, 0.55); box('room_blind', 'casing', 0.97, 0.025, 0.045, 0, -0.625, 0.05, 0.006);
for (const x of [-0.36, 0.36]) box('room_blind', 'trim', 0.018, 0.57, 0.003, x, -0.33, 0.077); rod('room_blind', 'cream', [0.44, -0.05, 0.08], [0.44, -0.95, 0.08], 0.006); turned('room_blind', 'wood', 'y', [0.44, -0.95, 0.08], [[0, 0.006], [-0.03, 0.014], [-0.045, 0.008]], 6);
// mats and rugs lie flat: base on y = 0
box('room_doormat', 'coir', 1.5, 0.024, 0.85, 0, 0.012, 0, 0.008); for (const s of [-1, 1]) { box('room_doormat', 'coir_dark', 1.38, 0.006, 0.05, 0, 0.026, s * 0.34); box('room_doormat', 'coir_dark', 0.05, 0.006, 0.63, s * 0.665, 0.026, 0); } for (const i of range(5)) box('room_doormat', 'coir_dark', 0.055, 0.006, 0.34, -0.4 + i * 0.2, 0.026, 0);
box('room_mat_rubber', 'rubber', 2.4, 0.016, 1.3, 0, 0.008, 0, 0.006); for (const i of range(15)) box('room_mat_rubber', i % 7 ? 'rubber_light' : 'black', 0.07, 0.004, 1.16, (i - 7) * 0.155, 0.018, 0);
box('room_rug', 'fabric', 3, 0.012, 2, 0, 0.006, 0); box('room_rug', 'cream', 2.76, 0.004, 1.76, 0, 0.014, 0); box('room_rug', 'fabric_dark', 2.64, 0.004, 1.64, 0, 0.018, 0); box('room_rug', 'fabric', 2.2, 0.004, 1.2, 0, 0.022, 0);
const lozenge = (mat, x, z, w, d, y) => loft('room_rug', mat, [y, y + 0.004].map((h) => [[x - w, h, z], [x, h, z - d], [x + w, h, z], [x, h, z + d]]));
for (const x of [-0.72, 0, 0.72]) { lozenge('cream', x, 0, 0.34, 0.5, 0.025); lozenge('trim', x, 0, 0.26, 0.38, 0.029); lozenge('fabric_dark', x, 0, 0.14, 0.2, 0.033); }
for (const s of [-1, 1]) { for (const i of range(7)) lozenge('cream', (i - 3) * 0.4, s * 0.71, 0.09, 0.06, 0.022); for (const i of range(16)) box('room_rug', 'cream', 0.07, 0.006, 0.045, s * 1.53, 0.003, (i - 7.5) * 0.125); }
for (const [i, [r, m]] of [[1.1, 'fabric'], [0.96, 'cream'], [0.84, 'trim'], [0.7, 'fabric_dark'], [0.52, 'cream'], [0.4, 'fabric'], [0.2, 'trim']].entries()) turned('room_rug_round', m, 'y', [0, 0, 0], [[0, r], [0.01 + i * 0.004, r - 0.012]], 24, 0.8);
// a floor drain
box('room_drain', 'metal_dark', 0.5, 0.008, 0.5, 0, 0.004, 0); for (const s of [-1, 1]) { box('room_drain', 'metal_steel', 0.56, 0.014, 0.05, 0, 0.007, s * 0.255); box('room_drain', 'metal_steel', 0.05, 0.014, 0.5, s * 0.255, 0.007, 0); } for (const i of range(5)) box('room_drain', 'metal_steel', 0.05, 0.012, 0.48, (i - 2) * 0.092, 0.008, 0);

/* ---------- grand rooms: towers, lift lobbies, hotels ---------- */
// a pilaster 1 m tall between its foot and head, stretched to the ceiling
// its flutes are painted on by towerArt.ts, as strips this thin break into dashes a few metres off
box('room_pilaster', 'wood', 0.42, 1, 0.07, 0, 0.5, 0.035);
for (const [g, d] of [['room_pilaster_foot', 1], ['room_pilaster_head', -1]]) { box(g, 'wood', 0.5, 0.2, 0.11, 0, d * 0.1, 0.055, 0.01); box(g, 'trim', 0.47, 0.06, 0.095, 0, d * 0.228, 0.0475); }
// raised panel for the lower wall, 1 x 0.8 m
for (const s of [-1, 1]) { box('room_panel', 'wood_dark', 0.9, 0.05, 0.01, 0, 0.4 + s * 0.32, 0.005); box('room_panel', 'wood_dark', 0.05, 0.6, 0.01, s * 0.425, 0.4, 0.005); }
loft('room_panel', 'wood', [[0.002, 0.36, 0.25], [0.02, 0.32, 0.21]].map(([z, w, h]) => [[-w, 0.4 - h, z], [w, 0.4 - h, z], [w, 0.4 + h, z], [-w, 0.4 + h, z]]));
// a brass call plate with two lit buttons, and an ashtray stand
box('room_callplate', 'metal_brass', 0.14, 0.3, 0.014, 0, 0.15, 0.007, 0.006); for (const y of [0.1, 0.2]) { turned('room_callplate', 'metal_dark', 'z', [0, y, 0.014], [[0, 0.036], [0.006, 0.034]], 12); turned('room_callplate', 'glow_amber', 'z', [0, y, 0.02], [[0, 0.025], [0.006, 0.022]], 10); }
// three brass letter slots with a flap each
box('room_mailslots', 'metal_brass', 0.9, 0.5, 0.03, 0, 0.25, 0.015, 0.01); for (const i of range(6)) { const [x, y] = [(i % 3 - 1) * 0.28, 0.13 + Math.floor(i / 3) * 0.23]; box('room_mailslots', 'metal_dark', 0.22, 0.05, 0.012, x, y + 0.03, 0.034); box('room_mailslots', 'paper', 0.16, 0.035, 0.006, x, y - 0.045, 0.033); }
/* ---------- the bank tower's own pieces, standing on y = 0 ---------- */
// a wall of private mail boxes, 1.5 m a bay, its back on z = 0
box('room_mail_bay', 'wood', 1.5, 1.9, 0.38, 0, 0.95, 0.19); box('room_mail_bay', 'wood_dark', 1.5, 0.16, 0.42, 0, 0.08, 0.21); box('room_mail_bay', 'wood', 1.5, 0.09, 0.47, 0, 1.95, 0.235, 0.012); box('room_mail_bay', 'metal_brass', 1.5, 0.022, 0.43, 0, 1.892, 0.215);
box('room_mail_bay', 'metal_dark', 1.4, 1.66, 0.02, 0, 1.03, 0.385); for (const s of [-1, 1]) box('room_mail_bay', 'metal_brass', 0.05, 1.7, 0.05, s * 0.725, 1.03, 0.39);
for (const r of range(6)) for (const c of range(3)) { const [x, y] = [(c - 1) * 0.462, 0.77 + r * 0.197]; box('room_mail_bay', 'metal_brass', 0.44, 0.178, 0.02, x, y, 0.403); box('room_mail_bay', (r * 3 + c * 5) % 7 < 3 ? 'paper' : 'black', 0.17, 0.05, 0.006, x - 0.06, y + 0.022, 0.415); box('room_mail_bay', 'metal_dark', 0.03, 0.045, 0.012, x + 0.15, y, 0.417); }
for (const s of [-1, 1]) { box('room_mail_bay', 'metal_brass', 0.675, 0.42, 0.02, s * 0.349, 0.437, 0.403); box('room_mail_bay', 'paper', 0.2, 0.07, 0.006, s * 0.349, 0.55, 0.415); box('room_mail_bay', 'metal_dark', 0.04, 0.09, 0.02, s * 0.349 + 0.26, 0.437, 0.42); }
// a walnut telephone stall 1.07 m wide for a room_payphone, lit from its canopy
box('room_phone_stall', 'wood', 1.03, 2, 0.03, 0, 1, 0.015); for (const s of [-1, 1]) { prism('room_phone_stall', 'wood', [[0, 0], [0.24, 0], [0.3, 0.7], [0.44, 0.9], [0.44, 2.02], [0, 2.02]], s * 0.51 - 0.024, s * 0.51 + 0.024, 0.006); box('room_phone_stall', 'metal_brass', 0.056, 1.1, 0.012, s * 0.51, 1.46, 0.444); }
box('room_phone_stall', 'wood', 1.07, 0.13, 0.47, 0, 2.035, 0.235, 0.012); box('room_phone_stall', 'metal_brass', 1.075, 0.02, 0.475, 0, 1.968, 0.236); box('room_phone_stall', 'glow_warm', 0.7, 0.02, 0.1, 0, 1.955, 0.28);
for (const x of [-0.3, 0, 0.3]) box('room_phone_stall', 'fabric', 0.285, 0.58, 0.035, x, 0.42, 0.04, 0.014); box('room_phone_stall', 'wood_dark', 0.98, 0.1, 0.05, 0, 0.05, 0.05);
box('room_phone_stall', 'wood', 0.97, 0.035, 0.32, 0, 0.82, 0.18, 0.008); box('room_phone_stall', 'yellow', 0.24, 0.05, 0.27, 0.32, 0.862, 0.19, 0.006); box('room_phone_stall', 'paper', 0.225, 0.034, 0.275, 0.326, 0.862, 0.194); box('room_phone_stall', 'black', 0.17, 0.004, 0.05, 0.32, 0.889, 0.2);
box('room_phone_stall', 'paper', 0.1, 0.004, 0.14, -0.33, 0.84, 0.2); rod('room_phone_stall', 'yellow', [-0.24, 0.845, 0.14], [-0.22, 0.845, 0.26], 0.01);
// a boat-shaped boardroom table, 5.6 m along x, laid for ten
{
  const g = 'room_board_table', side = [[-2.8, 0.42], [-2.64, 0.62], [-1.5, 0.79], [0, 0.85], [1.5, 0.79], [2.64, 0.62], [2.8, 0.42]];
  const top = (y, kx, kz) => [...side.map(([x, z]) => [x * kx, y, z * kz]), ...[...side].reverse().map(([x, z]) => [x * kx, y, -z * kz])];
  loft(g, 'wood', [top(0.7, 0.975, 0.93), top(0.725, 1, 1), top(0.766, 1, 1), top(0.78, 0.993, 0.98)]); loft(g, 'metal_brass', [top(0.735, 1.002, 1.006), top(0.748, 1.002, 1.006)]);
  loft(g, 'wood_dark', [top(0.779, 0.84, 0.5), top(0.783, 0.84, 0.5)]); loft(g, 'green', [top(0.782, 0.825, 0.46), top(0.786, 0.825, 0.46)]);
  for (const s of [-1, 1]) {
    box(g, 'wood', 0.62, 0.6, 0.62, s * 1.55, 0.39, 0, 0.03); box(g, 'wood_dark', 0.76, 0.09, 0.8, s * 1.55, 0.045, 0, 0.015); box(g, 'metal_brass', 0.64, 0.02, 0.64, s * 1.55, 0.115, 0); box(g, 'wood_dark', 0.72, 0.04, 0.74, s * 1.55, 0.69, 0);
    box(g, 'metal_steel', 0.34, 0.012, 0.24, s * 1.1, 0.792, 0, 0.004); turned(g, 'metal_steel', 'y', [s * 1.1 - 0.08, 0.798, 0], [[0, 0.05], [0.12, 0.055], [0.17, 0.03], [0.21, 0.036]], 9);
    for (const z of [-0.06, 0.06]) turned(g, 'gloss_white', 'y', [s * 1.1 + 0.08, 0.798, z], [[0, 0.024], [0.08, 0.03]], 7);
    turned(g, 'gloss_glaze', 'y', [s * 0.45, 0.785, 0.05], [[0, 0.07], [0.03, 0.08], [0.031, 0.062], [0.012, 0.055]], 10);
    for (const i of range(5)) { const x = (i - 2) * 1.1; box(g, 'fabric_dark', 0.46, 0.006, 0.32, x, 0.784, s * 0.6); box(g, 'paper', 0.21, 0.006, 0.28, x + (i % 2 ? 0.05 : -0.04), 0.789, s * 0.6); rod(g, i % 2 ? 'metal_brass' : 'black', [x + 0.15, 0.792, s * 0.53], [x + 0.17, 0.792, s * 0.67], 0.01); }
  }
  box(g, 'wood_dark', 2.5, 0.1, 0.09, 0, 0.3, 0, 0.012); box(g, 'black', 0.3, 0.05, 0.24, 0, 0.81, 0, 0.02); for (const i of range(4)) box(g, 'grey', 0.2, 0.004, 0.012, 0, 0.836, -0.06 + i * 0.03);
}
// a low cabinet with drinks and papers on it, 2.6 m along x
{
  const g = 'room_credenza';
  box(g, 'wood', 2.54, 0.64, 0.52, 0, 0.49, -0.02); box(g, 'wood_dark', 2.36, 0.17, 0.42, 0, 0.085, -0.03); box(g, 'wood', 2.6, 0.04, 0.6, 0, 0.83, 0, 0.01); box(g, 'metal_brass', 2.55, 0.014, 0.53, 0, 0.803, -0.015);
  for (const i of range(4)) { const x = (i - 1.5) * 0.625; box(g, 'wood_dark', 0.6, 0.56, 0.014, x, 0.49, 0.244); box(g, 'wood', 0.53, 0.49, 0.022, x, 0.49, 0.252, 0.008); box(g, 'metal_brass', 0.022, 0.2, 0.025, x + (i % 2 ? -0.235 : 0.235), 0.52, 0.272); }
  box(g, 'metal_steel', 0.56, 0.014, 0.34, 0.8, 0.858, 0, 0.005); for (const [x, m] of [[0.63, 'glow_amber'], [0.78, 'gloss_green']]) turned(g, m === 'glow_amber' ? 'orange' : m, 'y', [x, 0.865, -0.05], [[0, 0.055], [0.13, 0.055], [0.17, 0.02], [0.23, 0.02], [0.231, 0.032], [0.27, 0.026]], 8);
  for (const [x, z] of [[0.92, -0.06], [1.0, 0.04], [0.89, 0.08]]) turned(g, 'gloss_white', 'y', [x, 0.865, z], [[0, 0.03], [0.09, 0.036]], 7);
  for (const [i, m] of ['red', 'blue', 'green'].entries()) { box(g, m, 0.36 - i * 0.03, 0.045, 0.27, -0.25 + i * 0.015, 0.873 + i * 0.047, 0, 0.005); box(g, 'paper', 0.34 - i * 0.03, 0.03, 0.262, -0.242 + i * 0.015, 0.873 + i * 0.047, 0.008); }
  box(g, 'metal_brass', 0.3, 0.24, 0.02, -0.95, 0.965, -0.08, 0.006, -0.2); box(g, 'blue', 0.25, 0.1, 0.006, -0.95, 1.008, -0.077, 0, -0.2); box(g, 'teal', 0.25, 0.08, 0.006, -0.95, 0.92, -0.06, 0, -0.2);
  box(g, 'wood', 0.2, 0.2, 0.1, 0.22, 0.95, -0.02, 0.02); turned(g, 'gloss_white', 'z', [0.22, 0.955, 0.03], [[0, 0.075], [0.008, 0.072]], 12); for (const [a, b] of [[0.0, 0.055], [0.035, 0.02]]) rod(g, 'black', [0.22, 0.955, 0.041], [0.22 + a, 0.955 + b, 0.041], 0.009, 0.004, [1, 0.3, 0]);
}
// the chairman's chair: a tall back in padded rolls, wooden arms, five feet
{
  const g = 'room_chair_high';
  for (const i of range(5)) { const a = i / 5 * TAU + TAU / 4; rod(g, 'wood', [0, 0.13, 0], [Math.cos(a) * 0.36, 0.08, Math.sin(a) * 0.36], 0.06, 0.05, [0, 1, 0]); turned(g, 'black', 'x', [Math.cos(a) * 0.36 - 0.02, 0.035, Math.sin(a) * 0.36], [[0, 0.035], [0.04, 0.035]], 7); }
  turned(g, 'metal_brass', 'y', [0, 0.09, 0], [[0, 0.07], [0.08, 0.05], [0.09, 0.032], [0.33, 0.032]], 9); box(g, 'wood_dark', 0.68, 0.05, 0.66, 0, 0.44, 0.02, 0.012); box(g, 'fabric', 0.7, 0.14, 0.7, 0, 0.525, 0.04, 0.045);
  for (const i of range(5)) box(g, 'fabric', 0.7 - (i === 4 ? 0.06 : 0), 0.135, 0.13 + (i === 0 || i === 4 ? 0.04 : 0), 0, 0.655 + i * 0.128, -0.29 - i * 0.018, 0.042, -0.13);
  box(g, 'wood_dark', 0.62, 0.64, 0.03, 0, 0.88, -0.395, 0.012, -0.13);
  for (const s of [-1, 1]) { path(g, 'wood', [[s * 0.37, 0.45, 0.2], [s * 0.4, 0.72, 0.22], [s * 0.4, 0.76, -0.1], [s * 0.36, 0.78, -0.36]], 0.06, 0.05, [1, 0, 0]); box(g, 'fabric', 0.085, 0.045, 0.34, s * 0.4, 0.782, 0.05, 0.016); for (const y of [0.75, 1.0]) for (const x of [0.1, 0.24]) turned(g, 'metal_brass', 'z', [s * x, y + 0.03, -0.21 - (y - 0.65) * 0.14], [[0, 0.013], [0.012, 0.008]], 5); }
}
// a guest book lying open with its pen
box('room_guestbook', 'fabric_dark', 0.56, 0.014, 0.38, 0, 0.007, 0, 0.004); for (const s of [-1, 1]) { box('room_guestbook', 'paper', 0.255, 0.024, 0.35, s * 0.13, 0.026, 0, 0.006); for (const i of range(5)) box('room_guestbook', 'blue', 0.16 - (i * 3 % 4) * 0.02, 0.003, 0.007, s * 0.13 - 0.02, 0.039, -0.11 + i * 0.05); }
box('room_guestbook', 'red', 0.012, 0.003, 0.42, 0.0, 0.04, 0.02); box('room_guestbook', 'black', 0.09, 0.03, 0.09, 0.36, 0.015, -0.08, 0.008); rod('room_guestbook', 'black', [0.36, 0.03, -0.08], [0.4, 0.17, -0.12], 0.012); turned('room_guestbook', 'metal_brass', 'y', [0.36, 0.03, -0.08], [[0, 0.018], [0.025, 0.012]], 7);
await ba.asset.export(await finish(params.out));
