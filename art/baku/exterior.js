// Parts for the outsides of buildings, gantries and bridges (src/game/render/exteriorArt.ts places them). From the repo root:
//   ba --session exterior script --params '{"out":"<abs path>/src/assets/models/art/exterior.glb"}' art/baku/exterior.js
// Wall parts have their back on z = 0 and stand on y = 0. "Unit" parts are 1 m long (or high) and are stretched to fit.
// `wall`, `trim`, `roof`, `stain`, `brick` and `paint` are recoloured to suit the building.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, prism, turned, rod, path, sheet, loft, finish } = kit({
  wall: 0xb0a898, seam: 0x6c665c, trim: 0xe2d9c4, roof: 0x5a4a42, stain: 0x6a6258, brick: 0x9a5a44, paint: 0x3d6a6a, mortar: 0x6d4436,
  dark: 0x24282b, iron: 0x3a4145, shade: 0x8f8877, pane: 0x34505e, sheen: 0x7fa3b2, wood: 0x8a6a4a, woodDark: 0x5e4632, leaf: 0x4f7a3a, bloom: 0xd2503c,
  cream: 0xe9e0cc, curtain: 0xc98a5a, concrete: 0xa9a69c, concreteDark: 0x85837b, tar: 0x3c3d40, hazard: 0xd9b23c, red: 0xb5382c, rope: 0xc9b184, white: 0xe8e6dc, strap: 0x434b50, capping: 0x47565c, zinc: 0xb9beba,
  metal_steel: 0x8d979b, metal_dark: 0x4a5358, metal_pale: 0xc3c8c4, metal_brass: 0xb8a36a, metal_paint: 0x47565c, glow_bulb: 0xffe2ae, gloss_glass: 0x2c4450,
});
// The game draws without smoothing, so a sliver under a pixel wide breaks into dashes. Ledges have level tops: a sloped one
// catches the sun and shows from below as a dotted white line.
/** Unit length moulding from a [z, y] outline */
const run = (name, mat, outline) => prism(name, mat, outline, -0.5, 0.5);
/** A louvre slat, seen only from the front: one tilted face, as there are thousands of them */
const slat = (g, mat, w, h, x, y, z) => sheet(g, mat, [[x - w / 2, y - h / 2, z + 0.014], [x + w / 2, y - h / 2, z + 0.014], [x + w / 2, y + h / 2, z - 0.014], [x - w / 2, y + h / 2, z - 0.014]], [[0, 1, 2, 3]], () => [0, 0, 1]);
/** A louvre blade leaning out at the top, so only its shaded face shows from the street */
const blade = (g, mat, w, h, x, y, z) => sheet(g, mat, [[x - w / 2, y - h / 2, z - 0.025], [x + w / 2, y - h / 2, z - 0.025], [x + w / 2, y + h / 2, z + 0.025], [x - w / 2, y + h / 2, z + 0.025]], [[0, 1, 2, 3]], () => [0, 0, 1]);
const bolt = (g, x, y, z, r = 0.025, axis = 'z') => turned(g, 'metal_steel', axis, [x, y, z], [[0, r], [r * 0.9, r * 0.8]], 6);

/* ---------------- mouldings, stretched along a whole wall ---------------- */
run('ex_cornice', 'trim', [[0, 0], [0.07, 0], [0.09, 0.08], [0.2, 0.14], [0.26, 0.16], [0.26, 0.27], [0.33, 0.33], [0.33, 0.44], [0, 0.44]]);
run('ex_corbel', 'brick', [[0, 0], [0.06, 0], [0.06, 0.1], [0.13, 0.1], [0.13, 0.22], [0.2, 0.22], [0.2, 0.36], [0, 0.36]]);
run('ex_corbel', 'trim', [[0, 0.36], [0.25, 0.36], [0.25, 0.48], [0, 0.48]]);
// roof edges are matt: a polished edge throws a white spark from every lamp in the rooms below
run('ex_coping', 'capping', [[0, 0], [0.13, 0], [0.14, 0.05], [0.14, 0.21], [0, 0.21]]);
run('ex_belt', 'trim', [[0, 0], [0.13, 0.05], [0.13, 0.19], [0, 0.19]]);
run('ex_channel', 'strap', [[0, 0], [0.17, 0], [0.17, 0.07], [0, 0.07]]);
run('ex_gutter', 'zinc', [[0, 0.02], [0.03, 0], [0.1, 0], [0.14, 0.05], [0.15, 0.13], [0.125, 0.13], [0.11, 0.06], [0.03, 0.05], [0, 0.13]]);
run('ex_fascia', 'trim', [[0, 0], [0.04, 0], [0.04, 0.2], [0, 0.2]]);
run('ex_course', 'roof', [[0, 0], [0.5, -0.02], [0.5, 0.045], [0, 0.01]]);
run('ex_ridge', 'roof', [[-0.2, -0.09], [-0.17, -0.03], [0, 0.07], [0.17, -0.03], [0.2, -0.09]]);
box('ex_dentil', 'trim', 0.17, 0.14, 0.13, 0, 0.07, 0.06);
prism('ex_modillion', 'trim', [[0, 0], [0.05, 0], [0.09, 0.1], [0.2, 0.18], [0.25, 0.2], [0.25, 0.3], [0, 0.3]], -0.09, 0.09);
box('ex_modillion', 'shade', 0.08, 0.14, 0.02, 0, 0.1, 0.075);
// a strap that holds the lit band to the wall
box('ex_band_clip', 'strap', 0.09, 1.2, 0.05, 0, 0.6, 0.14);
for (const y of [0.03, 1.17]) box('ex_band_clip', 'strap', 0.16, 0.12, 0.17, 0, y, 0.085);

/* ---------------- uprights, stretched up a wall ---------------- */
prism('ex_pier', 'wall', [[0, 0], [0.11, 0], [0.11, 1], [0, 1]], -0.25, 0.25, 0);
prism('ex_pier_foot', 'concreteDark', [[0, 0], [0.17, 0], [0.17, 0.42], [0.12, 0.5], [0, 0.5]], -0.31, 0.31);
prism('ex_pier_head', 'trim', [[0, 0], [0.12, 0], [0.18, 0.09], [0.18, 0.22], [0, 0.22]], -0.31, 0.31);
box('ex_batten', 'wall', 0.075, 1, 0.045, 0, 0.5, 0.0225);
loft('ex_rib', 'wall', [0, 1].map((y) => [[-0.13, y, 0], [-0.06, y, 0.06], [0.06, y, 0.06], [0.13, y, 0]]));
box('ex_quoin', 'trim', 0.5, 0.44, 0.09, 0, 0.22, 0.02); // each stands on the last: a joint is too thin to draw
// a concrete buttress, splayed at the foot
prism('ex_buttress', 'concrete', [[0, 0], [0.34, 0], [0.34, 0.5], [0.2, 1.1], [0.2, 4.3], [0, 4.75]], -0.32, 0.32, 0.03);
box('ex_buttress', 'concreteDark', 0.72, 0.3, 0.3, 0, 0.15, 0.17, 0.03);
for (const y of [1.6, 2.9]) box('ex_buttress', 'concreteDark', 0.65, 0.035, 0.012, 0, y, 0.203);
box('ex_panel', 'wall', 1, 1, 0.05, 0, 0.5, 0.025);
// faint runs of rain dirt, each a little shorter than the last
for (const [x, w, y] of [[-0.3, 0.2, 0.35], [-0.02, 0.26, 0], [0.27, 0.16, 0.5]]) sheet('ex_stain', 'stain', [[x - w / 2, 1, 0.012], [x + w / 2, 1, 0.012], [x + w / 2, y + 0.2, 0.012], [x, y, 0.012], [x - w / 2, y + 0.2, 0.012]], [[0, 1, 2, 3, 4]], () => [0, 0, 1]);

/* ---------------- windows laid over the lit window grid: one 3 x 3.5 m bay each, glass left open ---------------- */
const CX = -0.094, CY = 1.86, HW = 0.99, HH = 1.04;
const surround = (g, mat, t = 0.1, d = 0.09) => {
  for (const s of [-1, 1]) box(g, mat, t, HH * 2 + t, d, CX + s * (HW + t / 2 - 0.05), CY, d / 2);
  for (const s of [-1, 1]) box(g, mat, HW * 2, t, d, CX, CY + s * (HH + t / 2 - 0.05), d / 2);
};
const bars = (g, mat, xs, ys, t = 0.05) => {
  for (const x of xs) box(g, mat, t, HH * 2, 0.05, CX + x * HW, CY, 0.025);
  for (const y of ys) box(g, mat, HW * 2, t, 0.05, CX, CY + y * HH, 0.028);
};
const HEAD = CY + HH + 0.03, FOOT = CY - HH - 0.03;
/** A moulding from [z, y] pairs, y measured from `y`, a little wider than the window */
const ledge = (g, mat, outline, y, half) => prism(g, mat, outline.map(([z, h]) => [z, h + y]), CX - half, CX + half);
// sash windows with a keystone, for brick flats
surround('ex_win_sash', 'cream'); bars('ex_win_sash', 'cream', [0], [], 0.07); box('ex_win_sash', 'cream', HW * 2, 0.09, 0.08, CX, CY + 0.05, 0.04);
ledge('ex_win_sash', 'trim', [[0, 0], [0.1, 0], [0.12, 0.2], [0.12, 0.28], [0, 0.28]], HEAD, 1.18);
box('ex_win_sash', 'trim', 0.26, 0.38, 0.17, CX, HEAD + 0.15, 0.085, 0.015);
ledge('ex_win_sash', 'trim', [[0, 0], [0.13, 0.03], [0.2, 0.06], [0.2, 0.18], [0, 0.18]], FOOT - 0.16, 1.14);
// metal casements under a flat hood, for offices
surround('ex_win_office', 'metal_dark'); bars('ex_win_office', 'metal_dark', [-0.34, 0.34], [0.42]);
ledge('ex_win_office', 'trim', [[0, 0], [0.18, 0.02], [0.18, 0.15], [0, 0.15]], FOOT - 0.13, 1.12);
ledge('ex_win_office', 'trim', [[0, 0], [0.24, 0.02], [0.24, 0.14], [0, 0.14]], HEAD, 1.12);
// steel factory sash with an opening light
surround('ex_win_steel', 'metal_paint', 0.08, 0.07); bars('ex_win_steel', 'metal_paint', [-0.5, 0, 0.5], [-0.34, 0.34], 0.04);
box('ex_win_steel', 'metal_paint', HW + 0.04, 0.07, 0.1, CX, CY - HH * 0.34, 0.06);
ledge('ex_win_steel', 'concrete', [[0, 0], [0.16, 0.03], [0.16, 0.17], [0, 0.17]], FOOT - 0.15, 1.16);
box('ex_win_steel', 'concrete', 2.36, 0.2, 0.08, CX, CY + HH + 0.12, 0.04, 0.012);
// louvred shutters, for the seafront
surround('ex_win_shutter', 'white'); bars('ex_win_shutter', 'white', [0], [0.1], 0.06);
ledge('ex_win_shutter', 'white', [[0, 0], [0.17, 0.03], [0.17, 0.15], [0, 0.15]], FOOT - 0.13, 1.1);
for (const s of [-1, 1]) {
  const x = CX + s * 1.235;
  box('ex_win_shutter', 'paint', 0.32, 2.1, 0.06, x, CY, 0.03);
  for (let i = 0; i < 6; i++) slat('ex_win_shutter', 'paint', 0.24, 0.24, x, CY - 0.82 + i * 0.33, 0.078);
}
// towers: a dark frame and a panel below it
surround('ex_win_tower', 'metal_dark', 0.09, 0.08); bars('ex_win_tower', 'metal_dark', [0], [-0.45], 0.05);
box('ex_win_tower', 'shade', 1.9, 0.44, 0.045, CX, 0.42, 0.022);
// the storey-high fin between a tower's bays (unit height)
prism('ex_fin', 'trim', [[0, 0], [0.16, 0], [0.16, 1], [0, 1]], -0.13, 0.13);

/* ---------------- openings that are really there, and painted-on ones for blank walls ---------------- */
run('ex_sill', 'trim', [[0, 0], [0.17, 0.04], [0.17, 0.13], [0, 0.13]]);
prism('ex_hood', 'trim', [[0, 0], [0.07, 0], [0.1, 0.1], [0.2, 0.15], [0.2, 0.26], [0, 0.26]], -0.5, 0.5);
box('ex_shutter', 'paint', 0.42, 1.5, 0.04, 0, 0.75, 0.02);
for (const y of [0.04, 0.72, 1.46]) box('ex_shutter', 'paint', 0.42, 0.08, 0.055, 0, y, 0.035);
for (const s of [-1, 1]) box('ex_shutter', 'paint', 0.06, 1.5, 0.055, s * 0.18, 0.75, 0.035);
for (let i = 0; i < 9; i++) slat('ex_shutter', 'paint', 0.3, 0.1, 0, 0.15 + i * 0.15, 0.056);
prism('ex_window_box', 'wood', [[0.02, 0.05], [0.2, 0.05], [0.24, 0.27], [0.02, 0.27]], -0.65, 0.65, 0.012);
for (const x of [-0.45, 0.45]) prism('ex_window_box', 'woodDark', [[0, 0], [0.04, -0.06], [0.2, 0.05], [0, 0.05]], x - 0.03, x + 0.03);
[-0.52, -0.31, -0.1, 0.12, 0.33, 0.53].forEach((x, i) => {
  turned('ex_window_box', 'leaf', 'y', [x, 0.25, 0.13], [[0, 0.09], [0.08, 0.12], [0.17, 0.04]], 6);
  turned('ex_window_box', i % 2 ? 'cream' : 'bloom', 'y', [x + 0.03, 0.39, 0.16], [[0, 0.03], [0.03, 0.05], [0.07, 0.02]], 6);
});
// a curtained motel window with its air conditioner under it
{
  const g = 'ex_motel_window';
  box(g, 'gloss_glass', 1.6, 1.3, 0.03, 0, 1.6, 0.015);
  for (const s of [-1, 1]) for (const [k, z] of [[0, 0.036], [1, 0.05], [2, 0.036]]) box(g, 'curtain', 0.19, 1.24, 0.02, s * (0.69 - k * 0.18), 1.6, z);
  for (const s of [-1, 1]) box(g, 'trim', 0.09, 1.48, 0.09, s * 0.84, 1.6, 0.045);
  for (const y of [0.93, 2.29]) box(g, 'trim', 1.78, 0.09, 0.09, 0, y, 0.045);
  box(g, 'trim', 0.05, 1.3, 0.07, 0, 1.6, 0.035);
  prism(g, 'trim', [[0, 0.78], [0.16, 0.81], [0.16, 0.88], [0, 0.91]], -0.95, 0.95);
  box(g, 'cream', 1.05, 0.42, 0.2, 0, 0.5, 0.1, 0.025);
  for (let i = 0; i < 5; i++) box(g, 'iron', 0.62, 0.025, 0.02, -0.14, 0.38 + i * 0.06, 0.2);
  box(g, 'iron', 0.22, 0.24, 0.012, 0.36, 0.5, 0.203);
}
// steel multi-pane window, opaque, with one pane mended
{
  const g = 'ex_works_window';
  box(g, 'gloss_glass', 2.2, 1.3, 0.03, 0, 0.75, 0.015);
  for (const s of [-1, 1]) box(g, 'metal_paint', 0.08, 1.38, 0.08, s * 1.1, 0.75, 0.04);
  for (const y of [0.1, 1.4]) box(g, 'metal_paint', 2.28, 0.08, 0.08, 0, y, 0.04);
  for (let i = 1; i < 5; i++) box(g, 'metal_paint', 0.035, 1.3, 0.05, -1.1 + i * 0.44, 0.75, 0.03);
  for (const y of [0.53, 0.97]) box(g, 'metal_paint', 2.2, 0.035, 0.052, 0, y, 0.03);
  box(g, 'cream', 0.4, 0.4, 0.03, -0.44, 0.75, 0.025);
  box(g, 'sheen', 0.4, 0.4, 0.03, 0.44, 1.18, 0.022);
  prism(g, 'concrete', [[0, -0.09], [0.15, -0.07], [0.15, 0.01], [0, 0.05]], -1.25, 1.25);
  box(g, 'concrete', 2.5, 0.18, 0.07, 0, 1.53, 0.035, 0.012);
}

/* ---------------- fittings ---------------- */
turned('ex_downpipe', 'metal_paint', 'y', [0, 0, 0.09], [[0, 0.055], [1, 0.055]], 7);
box('ex_pipe_clip', 'metal_dark', 0.17, 0.05, 0.05, 0, 0.025, 0.02); turned('ex_pipe_clip', 'metal_dark', 'y', [0, 0, 0.09], [[0, 0.068], [0.05, 0.068]], 7);
prism('ex_hopper', 'metal_paint', [[0, 0], [0.13, 0], [0.24, 0.16], [0.24, 0.3], [0, 0.3]], -0.15, 0.15, 0.012); box('ex_hopper', 'metal_dark', 0.34, 0.04, 0.27, 0, 0.3, 0.13);
path('ex_shoe', 'metal_paint', [[0, 0.32, 0.09], [0, 0.16, 0.09], [0, 0.07, 0.2]], 0.12, 0.12, [1, 0, 0]);
// gooseneck lamp: the arm leaves the wall at y = 0
path('ex_lamp_goose', 'metal_dark', [[0, 0, 0], [0, 0.12, 0.1], [0, 0.2, 0.26], [0, 0.17, 0.42], [0, 0.08, 0.47]], 0.04, 0.04, [1, 0, 0]);
box('ex_lamp_goose', 'metal_dark', 0.14, 0.2, 0.03, 0, 0, 0.015, 0.01);
turned('ex_lamp_goose', 'paint', 'y', [0, -0.12, 0.47], [[0, 0.22], [0.03, 0.21], [0.14, 0.09], [0.21, 0.05]], 10);
turned('ex_lamp_goose', 'glow_bulb', 'y', [0, -0.17, 0.47], [[0, 0.04], [0.03, 0.08], [0.07, 0.08]], 8);
// caged bulkhead lamp
box('ex_lamp_cage', 'metal_dark', 0.26, 0.4, 0.05, 0, 0.2, 0.025, 0.015); box('ex_lamp_cage', 'glow_bulb', 0.16, 0.26, 0.09, 0, 0.2, 0.09, 0.03);
for (const x of [-0.05, 0.05]) box('ex_lamp_cage', 'metal_dark', 0.018, 0.34, 0.018, x, 0.2, 0.15); for (const y of [0.1, 0.2, 0.3]) box('ex_lamp_cage', 'metal_dark', 0.22, 0.018, 0.12, 0, y, 0.095);
// carriage lamp for a house door
box('ex_lamp_porch', 'iron', 0.12, 0.22, 0.03, 0, 0.16, 0.015, 0.01); rod('ex_lamp_porch', 'iron', [0, 0.24, 0.02], [0, 0.3, 0.13], 0.03);
turned('ex_lamp_porch', 'glow_bulb', 'y', [0, 0.04, 0.14], [[0, 0.045], [0.18, 0.065]], 6); turned('ex_lamp_porch', 'iron', 'y', [0, 0.22, 0.14], [[0, 0.1], [0.09, 0.02]], 6); turned('ex_lamp_porch', 'iron', 'y', [0, 0, 0.14], [[0, 0.03], [0.04, 0.06]], 6);
for (const s of [-1, 1]) box('ex_lamp_porch', 'iron', 0.015, 0.2, 0.015, s * 0.055, 0.13, 0.19);
// electricity meter in its box, with the conduit up out of it
box('ex_meter', 'metal_pale', 0.46, 0.62, 0.16, 0, 0.31, 0.08, 0.02); box('ex_meter', 'metal_steel', 0.38, 0.5, 0.02, 0, 0.3, 0.165);
turned('ex_meter', 'metal_dark', 'z', [0, 0.4, 0.17], [[0, 0.12], [0.05, 0.12]], 10); turned('ex_meter', 'cream', 'z', [0, 0.4, 0.215], [[0, 0.09], [0.015, 0.085]], 10); box('ex_meter', 'dark', 0.1, 0.03, 0.01, 0, 0.42, 0.235);
box('ex_meter', 'hazard', 0.13, 0.09, 0.01, 0, 0.14, 0.178);
turned('ex_conduit', 'metal_steel', 'y', [0, 0, 0.045], [[0, 0.028], [1, 0.028]], 6);
// intake louvre
box('ex_louvre', 'metal_dark', 1.1, 0.75, 0.03, 0, 0.375, 0.015); for (const s of [-1, 1]) box('ex_louvre', 'metal_steel', 0.07, 0.8, 0.09, s * 0.54, 0.375, 0.045);
for (const y of [0, 0.75]) box('ex_louvre', 'metal_dark', 1.15, 0.12, 0.06, 0, y, 0.03);
for (let i = 0; i < 5; i++) blade('ex_louvre', 'metal_steel', 1.02, 0.1, 0, 0.11 + i * 0.13, 0.055);
// exhaust fan in a round housing under a rain hood
box('ex_fan', 'metal_steel', 0.95, 0.95, 0.06, 0, 0.475, 0.03, 0.015); turned('ex_fan', 'metal_pale', 'z', [0, 0.475, 0.05], [[0, 0.42], [0.16, 0.42]], 14); turned('ex_fan', 'dark', 'z', [0, 0.475, 0.2], [[0, 0.37], [0.015, 0.37]], 14);
for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; rod('ex_fan', 'metal_steel', [0, 0.475, 0.225], [Math.cos(a) * 0.34, 0.475 + Math.sin(a) * 0.34, 0.225], 0.17, 0.02, [-Math.sin(a), Math.cos(a), 0.4]); }
turned('ex_fan', 'metal_dark', 'z', [0, 0.475, 0.21], [[0, 0.09], [0.05, 0.06]], 8); for (const y of [0.3, 0.65]) box('ex_fan', 'metal_dark', 0.8, 0.02, 0.02, 0, y, 0.26);
prism('ex_vent', 'metal_pale', [[0, 0], [0.12, 0.02], [0.14, 0.12], [0, 0.3]], -0.14, 0.14, 0.01); box('ex_vent', 'dark', 0.22, 0.02, 0.1, 0, 0.005, 0.06);
// window air conditioner, sitting on a sill
{
  const g = 'ex_ac_window';
  box(g, 'cream', 0.72, 0.44, 0.42, 0, 0.27, 0.21, 0.025); box(g, 'iron', 0.6, 0.32, 0.012, 0, 0.27, 0.424);
  for (let i = 0; i < 5; i++) box(g, 'metal_pale', 0.6, 0.022, 0.014, 0, 0.15 + i * 0.06, 0.43);
  for (const s of [-1, 1]) { rod(g, 'metal_dark', [s * 0.28, 0.05, 0.36], [s * 0.28, -0.22, 0.02], 0.035); box(g, 'iron', 0.012, 0.2, 0.24, s * 0.363, 0.28, 0.24); }
}
// a condenser on brackets, for higher up a wall
{
  const g = 'ex_condenser';
  box(g, 'metal_pale', 0.9, 0.62, 0.34, 0, 0.36, 0.22, 0.025); turned(g, 'dark', 'z', [-0.14, 0.36, 0.385], [[0, 0.25], [0.012, 0.25]], 12);
  for (const r of [0.24, 0.13]) turned(g, 'metal_steel', 'z', [-0.14, 0.36, 0.398], [[0, r], [0.006, r]], 12); turned(g, 'dark', 'z', [-0.14, 0.36, 0.402], [[0, 0.105], [0.006, 0.1]], 12);
  box(g, 'metal_steel', 0.18, 0.5, 0.012, 0.31, 0.36, 0.392);
  for (const s of [-1, 1]) { box(g, 'metal_dark', 0.05, 0.05, 0.42, s * 0.34, 0.025, 0.21); rod(g, 'metal_dark', [s * 0.34, 0.02, 0.38], [s * 0.34, -0.3, 0.01], 0.04); }
}
box('ex_number_plate', 'dark', 0.46, 0.26, 0.02, 0, 0.13, 0.01, 0.01); box('ex_number_plate', 'cream', 0.42, 0.22, 0.012, 0, 0.13, 0.02);
// house numbers: seven-stroke digits 0.15 m high
{
  const h = 0.15, w = 0.085, s = 0.024;
  const seg = { a: [0, h - s, w, h], g: [0, (h - s) / 2, w, (h + s) / 2], d: [0, 0, w, s], f: [0, h / 2, s, h], b: [w - s, h / 2, w, h], e: [0, 0, s, h / 2], c: [w - s, 0, w, h / 2] };
  ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'].forEach((keys, n) => {
    const v = [], f = [];
    for (const k of keys) { const [a, b, c, d] = seg[k]; f.push([0, 1, 2, 3].map((i) => v.length + i)); v.push([a - w / 2, b, 0.03], [c - w / 2, b, 0.03], [c - w / 2, d, 0.03], [a - w / 2, d, 0.03]); }
    sheet(`ex_digit_${n}`, 'dark', v, f, () => [0, 0, 1]);
  });
}
box('ex_letterbox', 'red', 0.36, 0.3, 0.14, 0, 0.17, 0.07, 0.02); prism('ex_letterbox', 'red', [[0, 0.3], [0.17, 0.27], [0.17, 0.3], [0, 0.36]], -0.2, 0.2); box('ex_letterbox', 'dark', 0.24, 0.025, 0.01, 0, 0.23, 0.143); box('ex_letterbox', 'cream', 0.16, 0.08, 0.008, 0, 0.12, 0.143);
prism('ex_porch_bracket', 'trim', [[0, 0], [0.09, 0], [0.09, 0.2], [0.3, 0.52], [0.6, 0.6], [0.6, 0.7], [0, 0.7]], -0.05, 0.05, 0.012);
box('ex_porch_post', 'trim', 0.16, 2.8, 0.16, 0, 1.4, 0.08, 0.02); for (const [y, h] of [[0.15, 0.3], [2.62, 0.14]]) box('ex_porch_post', 'trim', 0.24, h, 0.23, 0, y, 0.1, 0.015);
box('ex_gable_vent', 'trim', 0.7, 0.62, 0.05, 0, 0.31, 0.025, 0.012); box('ex_gable_vent', 'dark', 0.54, 0.46, 0.012, 0, 0.31, 0.052); for (let i = 0; i < 4; i++) blade('ex_gable_vent', 'trim', 0.54, 0.08, 0, 0.14 + i * 0.11, 0.07);

/* ---------------- hideout units ---------------- */
box('ex_jamb', 'metal_dark', 0.22, 1, 0.1, 0, 0.5, 0.05);
box('ex_jamb_guard', 'hazard', 0.27, 1.05, 0.15, 0, 0.525, 0.075, 0.02);
for (const y of [0.24, 0.6, 0.96]) prism('ex_jamb_guard', 'dark', [[0.152, y - 0.14], [0.158, y - 0.14], [0.158, y], [0.152, y]], -0.135, 0.135);
for (const y of [0.08, 0.78]) for (const s of [-1, 1]) bolt('ex_jamb_guard', s * 0.08, y, 0.15);
box('ex_tube_cap', 'metal_dark', 0.14, 0.36, 0.17, 0, 0.18, 0.085, 0.02);
turned('ex_lifering', 'white', 'z', [0, 0.38, 0.03], [[0, 0.3], [0.04, 0.37], [0.09, 0.37], [0.13, 0.3]], 12); turned('ex_lifering', 'dark', 'z', [0, 0.38, 0.15], [[0, 0.17], [0.016, 0.17]], 12);
for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; rod('ex_lifering', 'red', [Math.cos(a) * 0.17, 0.38 + Math.sin(a) * 0.17, 0.085], [Math.cos(a) * 0.38, 0.38 + Math.sin(a) * 0.38, 0.085], 0.13, 0.12, [-Math.sin(a), Math.cos(a), 0]); }
box('ex_lifering', 'woodDark', 0.62, 0.62, 0.03, 0, 0.38, 0.015);
for (const s of [-1, 1]) { rod('ex_oars', 'wood', [s * -0.7, 0, 0.05 + s * 0.02], [s * 0.62, 1.7, 0.05 + s * 0.02], 0.055, 0.04); rod('ex_oars', 'paint', [s * 0.62, 1.7, 0.05 + s * 0.02], [s * 0.98, 2.16, 0.05 + s * 0.02], 0.18, 0.03, [1, -0.78, 0]); }
for (const s of [-1, 1]) box('ex_oars', 'iron', 0.08, 0.1, 0.1, s * 0.33, 0.45, 0.05);
{ // coiled rope on a peg
  for (const [r, z] of [[0.26, 0.05], [0.23, 0.1]]) { const p = Array.from({ length: 11 }, (_, i) => [Math.cos(i * Math.PI / 5) * r, 0.36 + Math.sin(i * Math.PI / 5) * r * 1.25, z]); path('ex_rope', 'rope', p, 0.06, 0.06, [0, 0, 1]); }
  rod('ex_rope', 'woodDark', [0, 0.64, 0], [0, 0.68, 0.2], 0.07);
}
prism('ex_cable_box', 'metal_paint', [[0, 0], [0.22, 0], [0.22, 0.9], [0.18, 0.98], [0, 0.98]], -0.35, 0.35, 0.02); box('ex_cable_box', 'metal_dark', 0.02, 0.84, 0.012, 0, 0.48, 0.222); box('ex_cable_box', 'hazard', 0.18, 0.15, 0.01, -0.17, 0.72, 0.224); box('ex_cable_box', 'metal_steel', 0.04, 0.14, 0.04, 0.06, 0.5, 0.235);

/* ---------------- roofs ---------------- */
{ // packaged air handler: casing, louvres, two fans
  const g = 'ex_hvac';
  for (const s of [-1, 1]) box(g, 'metal_dark', 2.5, 0.18, 0.14, 0, 0.09, s * 0.7);
  box(g, 'metal_pale', 2.6, 1.15, 1.7, 0, 0.755, 0, 0.04); box(g, 'metal_steel', 2.66, 0.16, 1.76, 0, 1.32, 0, 0.02);
  for (const x of [-0.62, 0.62]) { turned(g, 'metal_dark', 'y', [x, 1.38, 0], [[0, 0.52], [0.2, 0.52]], 12); turned(g, 'dark', 'y', [x, 1.57, 0], [[0, 0.45], [0.02, 0.45]], 12); for (let i = 0; i < 2; i++) box(g, 'metal_steel', i ? 0.05 : 0.96, 0.03, i ? 0.96 : 0.05, x, 1.605, 0); }
  for (const s of [-1, 1]) { box(g, 'dark', 1.1, 0.72, 0.02, -0.6, 0.76, s * 0.855); for (let i = 0; i < 4; i++) box(g, 'metal_dark', 1.1, 0.09, 0.02, -0.6, 0.49 + i * 0.18, s * 0.87); box(g, 'metal_steel', 0.9, 0.85, 0.02, 0.62, 0.76, s * 0.856); box(g, 'metal_dark', 0.05, 0.16, 0.05, 0.28, 0.78, s * 0.875); }
}
{ // round-topped condenser
  const g = 'ex_chiller';
  box(g, 'concrete', 1.3, 0.1, 1.3, 0, 0.05, 0); box(g, 'metal_paint', 1.1, 0.95, 1.1, 0, 0.58, 0, 0.05); turned(g, 'dark', 'y', [0, 1.05, 0], [[0, 0.46], [0.05, 0.46]], 12); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; rod(g, 'metal_steel', [Math.cos(a) * 0.45, 1.115, Math.sin(a) * 0.45], [-Math.cos(a) * 0.45, 1.115, -Math.sin(a) * 0.45], 0.03); }
  for (let i = 0; i < 5; i++) { box(g, 'metal_dark', 0.9, 0.03, 1.13, 0, 0.28 + i * 0.15, 0); box(g, 'metal_dark', 1.13, 0.03, 0.9, 0, 0.28 + i * 0.15, 0); }
}
turned('ex_turbine', 'metal_steel', 'y', [0, 0, 0], [[0, 0.26], [0.05, 0.18], [0.45, 0.18]], 8); turned('ex_turbine', 'metal_pale', 'y', [0, 0.45, 0], [[0, 0.2], [0.12, 0.31], [0.26, 0.31], [0.4, 0.18], [0.45, 0.05]], 10);
turned('ex_stack', 'metal_steel', 'y', [0, 0, 0], [[0, 0.22], [0.04, 0.12], [0.85, 0.12]], 8); turned('ex_stack', 'metal_dark', 'y', [0, 0.92, 0], [[0, 0.23], [0.13, 0.05]], 8); for (const s of [-1, 1]) box('ex_stack', 'metal_dark', 0.02, 0.12, 0.02, s * 0.1, 0.88, 0);
{ // timber water tank on a steel stand
  const g = 'ex_water_tank';
  for (const x of [-1, 1]) for (const z of [-1, 1]) { rod(g, 'metal_dark', [x * 1.15, 0, z * 1.15], [x * 0.95, 2.1, z * 0.95], 0.16); box(g, 'concrete', 0.44, 0.16, 0.44, x * 1.15, 0.08, z * 1.15, 0.02); }
  for (const s of [-1, 1]) { for (const [a, b] of [[-1, 1], [1, -1]]) { rod(g, 'metal_dark', [a * 1.1, 0.35, s * 1.1], [b * 0.97, 1.9, s * 0.97], 0.06); rod(g, 'metal_dark', [s * 1.1, 0.35, a * 1.1], [s * 0.97, 1.9, b * 0.97], 0.06); } box(g, 'metal_dark', 2.5, 0.16, 0.16, 0, 2.12, s * 0.95); box(g, 'metal_dark', 0.16, 0.16, 2.5, s * 0.95, 2.12, 0); }
  turned(g, 'woodDark', 'y', [0, 2.2, 0], [[0, 1.42], [0.12, 1.42]], 14); turned(g, 'wood', 'y', [0, 2.32, 0], [[0, 1.32], [2.3, 1.24]], 14);
  for (const y of [2.6, 3.2, 3.8, 4.4]) turned(g, 'metal_dark', 'y', [0, y, 0], [[0, 1.345], [0.06, 1.34]], 14);
  turned(g, 'roof', 'y', [0, 4.6, 0], [[0, 1.42], [0.08, 1.42], [0.95, 0.12], [1.05, 0.05]], 14);
  for (const x of [-0.2, 0.2]) box(g, 'metal_steel', 0.04, 4.4, 0.04, x, 2.4, 1.42); for (let i = 0; i < 11; i++) box(g, 'metal_steel', 0.4, 0.03, 0.03, 0, 0.4 + i * 0.4, 1.42);
}
{ // stair head
  const g = 'ex_stair_hut';
  box(g, 'wall', 2.6, 2.35, 3, 0, 1.175, 0); prism(g, 'tar', [[-1.65, 2.35], [1.7, 2.35], [1.7, 2.47], [-1.65, 2.75]], -1.45, 1.45); box(g, 'trim', 2.68, 0.12, 3.08, 0, 2.3, 0);
  box(g, 'trim', 1.12, 2.1, 0.06, -0.3, 1.05, 1.52); box(g, 'metal_paint', 0.94, 2, 0.05, -0.3, 1, 1.54); box(g, 'dark', 0.5, 0.35, 0.02, -0.3, 1.55, 1.57); box(g, 'metal_brass', 0.06, 0.16, 0.06, 0.05, 1, 1.58);
  box(g, 'metal_dark', 0.2, 0.28, 0.1, 0.66, 1.95, 1.54, 0.015); box(g, 'glow_bulb', 0.12, 0.16, 0.05, 0.66, 1.93, 1.61); box(g, 'concrete', 1.5, 0.12, 0.6, -0.3, 0.06, 1.78, 0.015);
}
{ // rooftop aerial: mast, cross arms and guy wires
  const g = 'ex_aerial';
  box(g, 'concrete', 0.5, 0.12, 0.5, 0, 0.06, 0, 0.02); turned(g, 'metal_steel', 'y', [0, 0.1, 0], [[0, 0.035], [3.4, 0.022]], 6);
  rod(g, 'metal_steel', [-0.7, 3.2, 0], [0.8, 3.2, 0], 0.03); for (let i = 0; i < 6; i++) box(g, 'metal_steel', 0.02, 0.02, 1.15 - i * 0.12, -0.65 + i * 0.27, 3.22, 0);
  rod(g, 'metal_steel', [0, 2.6, -0.45], [0, 2.6, 0.5], 0.03); for (let i = 0; i < 4; i++) box(g, 'metal_steel', 0.6 - i * 0.08, 0.02, 0.02, 0, 2.62, -0.4 + i * 0.27);
}
{ // satellite dish of the big 1980s kind
  const g = 'ex_dish', c = [0, 1.5, 0.1];
  box(g, 'concrete', 0.9, 0.14, 0.9, 0, 0.07, 0, 0.02); turned(g, 'metal_dark', 'y', [0, 0.1, -0.2], [[0, 0.09], [1.3, 0.07]], 8);
  const ring = (r, d) => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2, u = Math.cos(a) * r, w = Math.sin(a) * r; return [c[0] + u, c[1] + w * 0.8 + d * 0.6, c[2] - w * 0.6 + d * 0.8]; });
  loft(g, 'white', [ring(0.2, -0.24), ring(0.75, -0.08), ring(1.15, 0.2), ring(1.12, 0.22), ring(0.72, -0.03), ring(0.18, -0.18)]);
  for (const a of [0.5, 2.6, 4.7]) rod(g, 'metal_steel', [c[0] + Math.cos(a) * 1.1, c[1] + Math.sin(a) * 0.88 + 0.12, c[2] - Math.sin(a) * 0.66 + 0.16], [0, c[1] + 0.55, c[2] + 0.75], 0.03); turned(g, 'dark', 'y', [0, c[1] + 0.47, c[2] + 0.75], [[0, 0.07], [0.16, 0.09]], 8);
}
{ // glazed roof lantern
  const g = 'ex_skylight';
  box(g, 'metal_pale', 2.6, 0.35, 1.7, 0, 0.175, 0, 0.02); prism(g, 'gloss_glass', [[-0.78, 0.35], [0.78, 0.35], [0, 0.95]], -1.22, 1.22);
  for (let i = 0; i <= 4; i++) for (const s of [-1, 1]) rod(g, 'metal_paint', [-1.22 + i * 0.61, 0.35, s * 0.8], [-1.22 + i * 0.61, 0.97, 0], 0.06, 0.04, [1, 0, 0]); box(g, 'metal_paint', 2.55, 0.07, 0.12, 0, 0.98, 0);
}
box('ex_duct', 'metal_pale', 1, 0.5, 0.6, 0, 0.5, 0); for (const s of [-1, 1]) box('ex_duct', 'metal_steel', 0.06, 0.58, 0.68, s * 0.47, 0.5, 0); box('ex_duct', 'metal_dark', 0.08, 0.26, 0.62, 0, 0.13, 0);
{ // house chimney
  const g = 'ex_chimney';
  box(g, 'brick', 0.95, 2.1, 0.7, 0, 1.05, 0, 0.01); for (const y of [0.35, 0.75, 1.15, 1.55]) box(g, 'mortar', 0.97, 0.03, 0.72, 0, y, 0); box(g, 'brick', 1.06, 0.14, 0.81, 0, 1.94, 0, 0.012); box(g, 'concrete', 1.14, 0.1, 0.89, 0, 2.13, 0, 0.02);
  for (const x of [-0.24, 0.24]) turned(g, 'curtain', 'y', [x, 2.17, 0], [[0, 0.14], [0.06, 0.11], [0.32, 0.1], [0.36, 0.13], [0.4, 0.13]], 8); box(g, 'metal_dark', 1.02, 0.05, 0.77, 0, 0.12, 0);
}

/* ---------------- fire escape: one 3 m storey of landing and flight, 3.4 m wide ---------------- */
{
  const g = 'ex_fire_escape', bar = (a, b, t = 0.045) => rod(g, 'metal_dark', a, b, t);
  box(g, 'metal_dark', 3.4, 0.05, 1.05, 0, 0.025, 0.55); for (let i = 0; i < 9; i++) box(g, 'metal_paint', 0.05, 0.02, 1, -1.5 + i * 0.375, 0.06, 0.55);
  for (const y of [0.55, 1.05]) { bar([-1.7, y, 1.05], [1.7, y, 1.05]); for (const s of [-1, 1]) bar([s * 1.7, y, 0], [s * 1.7, y, 1.05]); }
  for (let i = 0; i <= 8; i++) bar([-1.7 + i * 0.425, 0, 1.05], [-1.7 + i * 0.425, 1.05, 1.05], i % 4 ? 0.025 : 0.05);
  for (const s of [-1, 1]) { for (const z of [0.35, 0.7]) bar([s * 1.7, 0, z], [s * 1.7, 1.05, z], 0.025); prism(g, 'metal_dark', [[0, -0.75], [0.06, -0.75], [0.95, -0.02], [0.95, 0.03], [0, 0.03]], s * 1.55 - 0.03, s * 1.55 + 0.03); }
  for (const z of [0.42, 0.98]) rod(g, 'metal_dark', [-1.15, 0.05, z], [1.05, 3, z], 0.05, 0.14, [0, 0, 1]);
  for (let i = 1; i < 10; i++) box(g, 'metal_paint', 0.24, 0.035, 0.54, -1.15 + i * 0.22, 0.05 + i * 0.295, 0.7);
  bar([-1.15, 0.95, 1.0], [1.05, 3.9, 1.0], 0.035);
}
for (const x of [-0.22, 0.22]) box('ex_ladder', 'metal_dark', 0.05, 1, 0.05, x, 0.5, 0.14);
for (let i = 0; i < 3; i++) box('ex_ladder', 'metal_dark', 0.42, 0.035, 0.035, 0, 0.17 + i * 0.333, 0.14);

/* ---------------- landmarks: police HQ, City Hall and the hangars ---------------- */
{ // fluted pilaster 1 m high to stretch, with its base and cap
  for (const s of [-1, 1]) box('ex_pilaster', 'trim', 0.12, 1, 0.13, s * 0.31, 0.5, 0.065);
  box('ex_pilaster', 'trim', 0.52, 1, 0.07, 0, 0.5, 0.035);
  for (const x of [-0.125, 0.125]) box('ex_pilaster', 'trim', 0.1, 1, 0.13, x, 0.5, 0.065);
  prism('ex_pilaster_foot', 'trim', [[0, 0], [0.24, 0], [0.24, 0.26], [0.19, 0.32], [0.19, 0.4], [0, 0.44]], -0.47, 0.47);
  prism('ex_pilaster_cap', 'trim', [[0, 0], [0.17, 0], [0.17, 0.08], [0.25, 0.26], [0.27, 0.3], [0.27, 0.42], [0, 0.42]], -0.5, 0.5);
  box('ex_pilaster_cap', 'shade', 1.01, 0.03, 0.02, 0, 0.12, 0.175);
}
{ // stone surround for a tall civic window, 2.4 x 3.2 m, centred on the window
  const g = 'ex_civic_surround';
  for (const s of [-1, 1]) { box(g, 'trim', 0.22, 3.4, 0.13, s * 1.41, 0, 0.065); prism(g, 'trim', [[0, 1.72], [0.1, 1.72], [0.24, 1.98], [0.24, 2.06], [0, 2.06]], s * 1.41 - 0.11, s * 1.41 + 0.11); }
  box(g, 'trim', 2.6, 0.3, 0.12, 0, 1.86, 0.06);
  for (const s of [-1, 1]) rod(g, 'trim', [s * 1.72, 2.12, 0.14], [0, 2.72, 0.14], 0.14, 0.28, [0, 1, 0]);
  box(g, 'trim', 3.5, 0.13, 0.28, 0, 2.1, 0.14); sheet(g, 'shade', [[-1.6, 2.12, 0.05], [1.6, 2.12, 0.05], [0, 2.7, 0.05]], [[0, 1, 2]], () => [0, 0, 1]);
  for (const s of [-1, 1]) prism(g, 'trim', [[0, -2.12], [0.08, -2.08], [0.2, -1.75], [0, -1.75]], s * 1.2 - 0.09, s * 1.2 + 0.09);
  box(g, 'trim', 0.3, 0.44, 0.2, 0, 1.88, 0.1);
}
{ // 1.5 m of stone balustrade
  const g = 'ex_balustrade';
  box(g, 'trim', 1.5, 0.14, 0.3, 0, 0.07, 0); box(g, 'trim', 1.5, 0.13, 0.34, 0, 0.93, 0); box(g, 'trim', 0.24, 0.8, 0.28, -0.63, 0.47, 0);
  for (const x of [-0.28, 0.06, 0.4]) loft(g, 'trim', [[0.14, 0.05], [0.4, 0.1], [0.87, 0.045]].map(([y, r]) => [[x - r, y, -r], [x + r, y, -r], [x + r, y, r], [x - r, y, r]]));
}
{ // clock lantern for the middle of City Hall's roof
  const g = 'ex_cupola';
  box(g, 'trim', 4.4, 0.35, 4.4, 0, 0.175, 0, 0.04); box(g, 'wall', 3.7, 1.7, 3.7, 0, 1.2, 0); box(g, 'trim', 4.1, 0.24, 4.1, 0, 2.15, 0, 0.04);
  for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const sign = dx + dz, axis = dx ? 'x' : 'z', on = (u, y, out) => [dx * out + dz * u, y, dz * out - dx * u];
    for (const [mat, r, d] of [['capping', 0.72, 0.06], ['cream', 0.62, 0.09]]) turned(g, mat, axis, on(0, 1.2, 1.84), [[0, r], [sign * d, r]], 16);
    rod(g, 'dark', on(0, 1.2, 1.94), on(0.02, 1.68, 1.94), 0.06, 0.02, on(1, 0, 0)); rod(g, 'dark', on(0, 1.2, 1.94), on(0.3, 1.34, 1.94), 0.07, 0.02, [0, 1, 0]);
    for (const u of [-1.05, 0]) turned(g, 'trim', 'y', on(u, 2.27, 1.05), [[0, 0.17], [0.12, 0.13], [1.75, 0.11], [1.9, 0.18]], 8);
  }
  box(g, 'shade', 1.3, 1.9, 1.3, 0, 3.2, 0); box(g, 'trim', 2.9, 0.26, 2.9, 0, 4.28, 0, 0.04);
  turned(g, 'paint', 'y', [0, 4.4, 0], [[0, 1.3], [0.35, 1.24], [0.8, 0.98], [1.15, 0.55], [1.3, 0.16]], 12); turned(g, 'metal_brass', 'y', [0, 5.68, 0], [[0, 0.16], [0.12, 0.2], [0.3, 0.08], [1.2, 0.02]], 8);
}
{ // the force's star on a roundel, 1.7 m across, centred
  const g = 'ex_star_badge', pt = (i, r, z) => { const a = Math.PI / 2 + i * Math.PI / 5; return [Math.cos(a) * r, Math.sin(a) * r, z]; };
  turned(g, 'metal_brass', 'z', [0, 0, 0], [[0, 0.85], [0.08, 0.82]], 20); turned(g, 'paint', 'z', [0, 0, 0.08], [[0, 0.74], [0.02, 0.73]], 20);
  const v = [[0, 0, 0.2]], f = []; for (let i = 0; i < 10; i++) { v.push(pt(i, i % 2 ? 0.28 : 0.68, 0.105)); f.push([0, i + 1, ((i + 1) % 10) + 1]); }
  sheet(g, 'metal_brass', v, f, () => [0, 0, 1]);
}
{ // high barred light over the cells
  const g = 'ex_cell_window';
  box(g, 'gloss_glass', 1.5, 0.62, 0.03, 0, 0.42, 0.015); for (const s of [-1, 1]) box(g, 'concrete', 0.16, 0.94, 0.12, s * 0.82, 0.42, 0.06);
  prism(g, 'concrete', [[0, -0.06], [0.19, -0.04], [0.19, 0.06], [0, 0.11]], -0.98, 0.98); box(g, 'concrete', 1.9, 0.2, 0.16, 0, 0.82, 0.08);
  for (let i = 0; i < 6; i++) box(g, 'iron', 0.045, 0.66, 0.045, -0.625 + i * 0.25, 0.42, 0.085); box(g, 'iron', 1.5, 0.05, 0.03, 0, 0.42, 0.08);
}
{ // security grille over a ground-floor window, 3.4 x 2.2 m, centred
  const g = 'ex_grille';
  for (const s of [-1, 1]) { box(g, 'iron', 3.5, 0.06, 0.05, 0, s * 1.05, 0.2); for (const x of [-1.7, 1.7]) box(g, 'iron', 0.06, 0.06, 0.2, x, s * 1.05, 0.1); }
  box(g, 'iron', 3.5, 0.05, 0.05, 0, 0, 0.2); for (let i = 0; i < 11; i++) box(g, 'iron', 0.035, 2.2, 0.035, -1.7 + i * 0.34, 0, 0.2);
}

/* ---------------- gantries and bridges ---------------- */
{ // 1 m of box truss lying along x, 0.55 square, centred on its axis
  const g = 'ex_truss', r = 0.225;
  for (const y of [-r, r]) for (const z of [-r, r]) rod(g, 'metal_paint', [-0.5, y, z], [0.5, y, z], 0.1);
  for (const s of [-1, 1]) { rod(g, 'metal_paint', [-0.5, -r, s * r], [0, r, s * r], 0.05); rod(g, 'metal_paint', [0, r, s * r], [0.5, -r, s * r], 0.05); rod(g, 'metal_paint', [-0.5, s * r, -r], [0, s * r, r], 0.05); rod(g, 'metal_paint', [0, s * r, r], [0.5, s * r, -r], 0.05); }
}
box('ex_truss_joint', 'metal_dark', 0.16, 0.66, 0.66, 0, 0, 0, 0.02); for (const s of [-1, 1]) for (const y of [-0.24, 0, 0.24]) { bolt('ex_truss_joint', 0, y, s > 0 ? 0.33 : -0.352, 0.032); }
box('ex_gantry_foot', 'concrete', 1.1, 0.3, 1.1, 0, 0.15, 0, 0.05); box('ex_gantry_foot', 'metal_dark', 0.82, 0.05, 0.82, 0, 0.325, 0);
for (const x of [-1, 1]) for (const z of [-1, 1]) { turned('ex_gantry_foot', 'metal_steel', 'y', [x * 0.33, 0.35, z * 0.33], [[0, 0.055], [0.05, 0.055], [0.055, 0.025], [0.12, 0.025]], 6); prism('ex_gantry_foot', 'metal_paint', x > 0 ? [[z * 0.2, 0.35], [z * 0.4, 0.35], [z * 0.24, 0.8], [z * 0.2, 0.8]] : [[z * 0.2, 0.35], [z * 0.24, 0.8], [z * 0.4, 0.35]], x * 0.12 - 0.02, x * 0.12 + 0.02); }
box('ex_gantry_foot', 'hazard', 0.62, 0.09, 0.62, 0, 0.95, 0);
// back frame of a hanging sign: 1 m wide, 2.3 m high, its face on z = 0
for (const y of [-1.18, 1.18]) box('ex_sign_rail', 'metal_steel', 1, 0.09, 0.4, 0, y, 0);
box('ex_sign_post', 'metal_steel', 0.1, 2.44, 0.42, 0, 0, 0, 0.015);
{ // floodlight on an arm, shining back at a sign
  const g = 'ex_sign_lamp'; rod(g, 'metal_dark', [0, 0, 0], [0, 0.1, 0.75], 0.05); box(g, 'metal_dark', 0.5, 0.16, 0.2, 0, 0.16, 0.8, 0.03, -0.5); box(g, 'glow_bulb', 0.42, 0.1, 0.02, 0, 0.19, 0.69, 0, -0.5);
}
run('ex_jersey', 'concrete', [[-0.325, 0], [0.325, 0], [0.325, 0.1], [0.17, 0.38], [0.11, 0.82], [-0.11, 0.82], [-0.17, 0.38], [-0.325, 0.1]]);
box('ex_jersey_joint', 'concreteDark', 0.05, 0.8, 0.3, 0, 0.41, 0); for (const s of [-1, 1]) box('ex_jersey_joint', 'hazard', 0.3, 0.09, 0.02, 0.5, 0.62, s * 0.145);
{ // 2 m of tubular rail for the top of a barrier
  const g = 'ex_bridge_rail';
  for (const x of [-1, 1]) { box(g, 'metal_dark', 0.2, 0.03, 0.2, x * 0.5, 0.015, 0); prism(g, 'metal_paint', [[-0.05, 0], [0.07, 0], [0.04, 0.42], [-0.05, 0.42]], x * 0.5 - 0.04, x * 0.5 + 0.04); }
  turned(g, 'metal_steel', 'x', [-1, 0.42, 0], [[0, 0.05], [2, 0.05]], 7); turned(g, 'metal_steel', 'x', [-1, 0.21, 0], [[0, 0.032], [2, 0.032]], 6);
}
box('ex_bearing', 'concrete', 1.9, 0.3, 2.3, 0, -0.15, 0, 0.05); for (const s of [-1, 1]) { box('ex_bearing', 'dark', 0.5, 0.12, 0.6, s * 0.45, 0.05, 0); box('ex_bearing', 'metal_steel', 0.6, 0.05, 0.7, s * 0.45, 0.13, 0); }
// the side of a solid ramp: 1 m along, rising 1 m to the right
sheet('ex_ramp_side', 'wall', [[0, 0, 0.02], [1, 0, 0.02], [1, 1, 0.02]], [[0, 1, 2]], () => [0, 0, 1]);
run('ex_deck_edge', 'concrete', [[0, 0], [0.12, 0.06], [0.12, 0.3], [0.16, 0.34], [0.16, 0.42], [0, 0.42]]);
// coping for a parapet, 1 m wide, stretched to its thickness
prism('ex_cap', 'concrete', [[-0.5, 0], [0.5, 0], [0.5, 0.07], [0.4, 0.13], [-0.4, 0.13], [-0.5, 0.07]], -0.5, 0.5);
turned('ex_drain', 'metal_dark', 'y', [0, -0.5, 0.12], [[0, 0.07], [0.5, 0.07]], 7);
// expansion joint across a road, 1 m of it, flush
box('ex_expansion', 'metal_dark', 1, 0.012, 0.34, 0, 0.006, 0); for (let i = 0; i < 4; i++) box('ex_expansion', 'metal_steel', 0.13, 0.008, 0.3, -0.375 + i * 0.25, 0.014, 0);
box('ex_coupler', 'metal_steel', 0.2, 0.12, 0.2, 0, 0, 0, 0.02); bolt('ex_coupler', 0.05, 0, 0.1); bolt('ex_coupler', -0.05, 0, 0.1);
// car-park column: collar at the foot and a flared head, 1 m square, scaled to the column
box('ex_column_foot', 'hazard', 1.06, 0.9, 1.06, 0, 0.5, 0); for (const y of [0.25, 0.62]) box('ex_column_foot', 'dark', 1.075, 0.17, 1.075, 0, y + 0.06, 0); box('ex_column_foot', 'concreteDark', 1.2, 0.12, 1.2, 0, 0.06, 0);
loft('ex_column_head', 'concrete', [[0.5, -0.5], [0.52, -0.42], [0.72, -0.12], [0.72, 0]].map(([r, y]) => [[-r, y, -r], [r, y, -r], [r, y, r], [-r, y, r]]));

await ba.asset.export(await finish(params.out));
