// The tunnels under Harbor City (src/game/render/tunnelArt.ts places these). From the repo root:
//   ba --session tunnels script --params '{"out":"<abs path>/src/assets/models/art/tunnels.glb"}' art/baku/tunnels.js
// Long things lie along x, fronts face +z, and everything stands on y = 0 unless it says otherwise. Sizes that something
// solid depends on are the ones in src/game/data/tunnelNetwork.ts.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, prism, turned, rod, path, sheet, loft, finish } = kit({
  concrete: 0xa9a294, concrete_lo: 0x837d72, concrete_hi: 0xbfb8a9, joint: 0x625d55, rust: 0x7d472c, metal_rust: 0x86654f, metal_rust_lo: 0x665145,
  green: 0x35513f, green_lo: 0x243a2d, green_hi: 0x47684f, roof: 0xc9c5b4, roof_lo: 0xa29e8e, metal_steel: 0x858d90, metal_dark: 0x33393c, metal_pipe: 0x6d7a72, metal_pipe_lo: 0x4b5650, metal_pipe_hi: 0x88958c,
  dark: 0x15171a, inside: 0x4c4a3e, rubber: 0x1d1f21, tread: 0x2c2e30, hub: 0x6e6a5e, wood: 0x9c7648, wood_lo: 0x74552f, wood_hi: 0xb88f5b, white: 0xe4e0d4, top: 0xc7c2b2, hazard: 0xd9a829, red: 0xa83424, olive: 0x5d6240, olive_lo: 0x444930, cash: 0x7f9b72, paper: 0xddd6bf, cardboard: 0xb08a5a, canvas: 0x6d6146,
  gloss_glass: 0x1c2a30, gloss_lens: 0x8d8a78, metal_yellow: 0xd9a829, glow_amber: 0xffb45a, glow_white: 0xfff6e2,
});
const range = (n) => [...Array(n).keys()];
const wheel = (g, x, z, side, flat = 0) => { // on its side, its foot on the ground; `flat` sinks it
  const r = 0.5, y = r - flat;
  turned(g, 'rubber', 'z', [x, y, z - 0.15], [[0, r - 0.05], [0.04, r], [0.26, r], [0.3, r - 0.05]], 14);
  turned(g, 'hub', 'z', [x, y, z + side * 0.15 - 0.02], [[0, 0.28], [0.04, 0.28]], 10); turned(g, 'dark', 'z', [x, y, z + side * 0.18 - 0.02], [[0, 0.13], [0.04, 0.13]], 8);
};

/* ---------------- the armoured truck: nose to -x, its side hatch on +z ---------------- */
{ const g = 'tn_truck', W = 2.5, half = W / 2, x0 = -1.35, x1 = 3.55, y0 = 0.78, y1 = 2.95;
  box(g, 'dark', 6.6, 0.24, 1.5, 0.1, 0.66, 0);
  // the strong box: thick plates, a pale roof with a rim, rows of rivets
  box(g, 'green', x1 - x0, y1 - y0, W - 0.1, (x0 + x1) / 2, (y0 + y1) / 2, -0.05, 0.05);
  box(g, 'roof', x1 - x0 + 0.06, 0.12, W, (x0 + x1) / 2, y1 + 0.05, 0, 0.03); box(g, 'roof_lo', x1 - x0 - 0.5, 0.05, W - 0.5, (x0 + x1) / 2, y1 + 0.13, 0);
  box(g, 'roof_lo', 0.7, 0.16, 0.7, 2.2, y1 + 0.16, 0, 0.03);
  for (const x of [x0 + 0.06, 1.1, x1 - 0.06]) for (const s of [-1, 1]) if (s < 0 || x !== 1.1) box(g, 'green_hi', 0.12, y1 - y0, 0.05, x, (y0 + y1) / 2, s < 0 ? -half - 0.0 : half - 0.08);
  for (const y of [y0 + 0.06, y1 - 0.08]) for (const s of [-1, 1]) box(g, 'green_hi', x1 - x0, 0.12, 0.05, (x0 + x1) / 2, y, s < 0 ? -half : half - 0.08);
  for (const x of range(12).map((i) => x0 + 0.25 + i * 0.4)) for (const y of [y0 + 0.06, y1 - 0.08]) box(g, 'green_lo', 0.05, 0.05, 0.02, x, y, half - 0.05);
  // the hatch: a lit-looking hole with shelves, a counter, and the plate propped up over it
  const hx = -0.35, hw = 1.7, hy = 1.42, hh = 1.05, face = half - 0.1;
  box(g, 'dark', hw, hh, 0.02, hx, hy + hh / 2, face + 0.012); box(g, 'inside', hw - 0.14, 0.04, 0.03, hx, hy + 0.55, face + 0.03);
  for (const [i, x] of [-0.62, -0.36, -0.05, 0.3, 0.58].entries()) box(g, ['olive', 'cardboard', 'red', 'olive_lo', 'cardboard'][i], 0.2, 0.18 + (i % 3) * 0.06, 0.04, hx + x, hy + 0.68 + (i % 3) * 0.03, face + 0.035);
  for (const [i, x] of [-0.55, -0.2, 0.2, 0.55].entries()) box(g, ['olive_lo', 'canvas', 'olive', 'canvas'][i], 0.28, 0.3, 0.04, hx + x, hy + 0.2, face + 0.035);
  for (const s of [-1, 1]) box(g, 'green_hi', 0.1, hh + 0.2, 0.09, hx + s * (hw / 2 + 0.05), hy + hh / 2, face + 0.03);
  box(g, 'metal_steel', hw + 0.2, 0.06, 0.36, hx, hy - 0.05, face + 0.17); box(g, 'green_hi', hw + 0.2, 0.1, 0.09, hx, hy + hh + 0.05, face + 0.03);
  rod(g, 'green_lo', [hx, hy + hh + 0.06, face + 0.06], [hx, hy + hh + 0.42, face + 0.92], hw, 0.05, [1, 0, 0]);
  for (const s of [-1, 1]) rod(g, 'metal_steel', [hx + s * 0.75, hy + 0.7, face + 0.04], [hx + s * 0.75, hy + hh + 0.3, face + 0.68], 0.035);
  // back doors, on +x
  for (const s of [-1, 1]) { box(g, 'green_hi', 0.05, 1.82, 1.04, x1 + 0.02, 1.84, s * 0.55, 0.02); box(g, 'gloss_glass', 0.03, 0.2, 0.42, x1 + 0.05, 2.32, s * 0.55); box(g, 'green_lo', 0.03, 0.06, 0.56, x1 + 0.05, 2.46, s * 0.55); box(g, 'metal_steel', 0.06, 1.5, 0.05, x1 + 0.07, 1.8, s * 0.12);
    for (const y of [1.15, 1.85, 2.55]) box(g, 'metal_dark', 0.08, 0.16, 0.12, x1 + 0.04, y, s * 1.08); }
  box(g, 'metal_dark', 0.35, 0.16, W, x1 + 0.12, 0.62, -0.02); box(g, 'hazard', 0.02, 0.1, W - 0.2, x1 + 0.3, 0.62, -0.02); for (const s of [-1, 1]) box(g, 'red', 0.04, 0.14, 0.2, x1 + 0.03, 0.85, s * 1.05);
  // the cab: short, square and plated
  const cab = (z, k) => [[-3.62, 0.62], [-3.62, 1.42], [-2.72, 1.58], [-2.28, 2.52], [-1.42, 2.52], [-1.42, 0.62]].map(([x, y]) => [x, y, z * k]);
  loft(g, 'green', [cab(-1.12, 1), cab(1.12, 1)], 0.04);
  sheet(g, 'gloss_glass', [[-2.68, 1.68, -0.92], [-2.68, 1.68, -0.08], [-2.35, 2.38, -0.08], [-2.35, 2.38, -0.92], [-2.68, 1.68, 0.08], [-2.68, 1.68, 0.92], [-2.35, 2.38, 0.92], [-2.35, 2.38, 0.08]].map(([x, y, z]) => [x - 0.035, y + 0.015, z]), [[0, 1, 2, 3], [4, 5, 6, 7]], () => [-1, 0.4, 0]);
  for (const s of [-1, 1]) { sheet(g, 'gloss_glass', [[-2.44, 1.68, s * 1.135], [-1.72, 1.68, s * 1.135], [-1.72, 2.32, s * 1.135], [-2.22, 2.32, s * 1.135]], [[0, 1, 2, 3]], () => [0, 0, s]);
    box(g, 'green_lo', 0.03, 1.5, 0.03, -1.6, 1.4, s * 1.13); box(g, 'metal_dark', 0.16, 0.05, 0.05, -1.78, 1.45, s * 1.14); box(g, 'metal_dark', 0.05, 0.36, 0.2, -2.62, 1.9, s * 1.3); rod(g, 'metal_dark', [-2.5, 1.7, s * 1.1], [-2.62, 1.8, s * 1.3], 0.04); }
  for (const y of range(5)) box(g, 'dark', 0.03, 0.06, 1.1, -3.64, 0.86 + y * 0.12, 0); for (const s of [-1, 1]) turned(g, 'gloss_lens', 'x', [-3.67, 1.1, s * 0.82], [[0, 0.13], [0.05, 0.16]], 10);
  box(g, 'metal_dark', 0.28, 0.24, 2.36, -3.7, 0.52, 0, 0.02); for (const z of [-0.6, 0.6]) box(g, 'metal_steel', 0.1, 0.4, 0.1, -3.82, 0.62, z);
  for (const s of [-1, 1]) { box(g, 'green_lo', 1.3, 0.1, 0.3, -2.62, 1.12, s * 1.12); wheel(g, -2.62, s * 1.02, s, s > 0 ? 0.08 : 0); wheel(g, 2.1, s * 1.02, s); box(g, 'dark', 1.3, 0.5, 0.03, 2.1, 0.86, s * (half - 0.09) - (s < 0 ? 0.02 : 0)); }
  // rust along the sills
  for (const [x, w] of [[-0.8, 0.9], [0.6, 1.3], [3.1, 0.6]]) box(g, 'rust', w, 0.1, 0.02, x, y0 + 0.02, half - 0.03);
}

/* ---------------- what stands round it ---------------- */
{ const g = 'tn_table'; // a folding table, 1.9 x 0.8
  box(g, 'top', 1.9, 0.05, 0.8, 0, 0.75, 0, 0.012); box(g, 'metal_dark', 1.84, 0.04, 0.74, 0, 0.71, 0);
  for (const s of [-1, 1]) { for (const z of [-0.32, 0.32]) rod(g, 'metal_steel', [s * 0.75, 0.7, z], [s * 0.82, 0, z], 0.045); box(g, 'metal_steel', 0.04, 0.04, 0.64, s * 0.8, 0.18, 0); rod(g, 'metal_steel', [s * 0.78, 0.36, 0], [s * 0.3, 0.7, 0], 0.03); }
}
{ const g = 'tn_goods_a'; // on the first table (y = 0 is its top): a ledger, a cash box, a radio
  box(g, 'metal_dark', 0.42, 0.16, 0.3, -0.62, 0.08, -0.08, 0.015); box(g, 'metal_steel', 0.12, 0.03, 0.03, -0.62, 0.18, -0.08); box(g, 'olive_lo', 0.34, 0.04, 0.26, -0.05, 0.02, 0.12); box(g, 'paper', 0.31, 0.015, 0.24, -0.05, 0.048, 0.12);
  box(g, 'red', 0.46, 0.26, 0.14, 0.58, 0.13, -0.2, 0.015); for (const s of [-1, 1]) turned(g, 'dark', 'z', [0.58 + s * 0.13, 0.12, -0.13], [[0, 0.08], [0.015, 0.08]], 10); rod(g, 'metal_steel', [0.76, 0.26, -0.2], [0.9, 0.62, -0.24], 0.014); turned(g, 'white', 'y', [0.35, 0, 0.18], [[0, 0.04], [0.1, 0.045]], 8);
}
{ const g = 'tn_goods_b'; // on the second: boxes, a kit bag, a toolbox
  box(g, 'canvas', 0.72, 0.28, 0.34, -0.45, 0.14, -0.05, 0.07); for (const x of [-0.62, -0.28]) box(g, 'olive_lo', 0.05, 0.3, 0.36, x, 0.145, -0.05); box(g, 'cardboard', 0.34, 0.24, 0.3, 0.2, 0.12, -0.12); box(g, 'wood_lo', 0.35, 0.02, 0.06, 0.2, 0.245, -0.12); box(g, 'red', 0.4, 0.18, 0.2, 0.66, 0.09, 0.08, 0.02); box(g, 'metal_steel', 0.2, 0.03, 0.03, 0.66, 0.21, 0.08);
}
{ const g = 'tn_work_light'; // two halogen heads on a stand, shining to -z and down
  for (const i of range(3)) { const a = i * Math.PI * 2 / 3 + 0.5; rod(g, 'metal_yellow', [0, 0.62, 0], [Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.5], 0.045); }
  turned(g, 'metal_dark', 'y', [0, 0.35, 0], [[0, 0.03], [2.1, 0.03]], 6); box(g, 'metal_dark', 0.95, 0.05, 0.05, 0, 2.42, 0);
  for (const s of [-1, 1]) { box(g, 'metal_yellow', 0.38, 0.28, 0.16, s * 0.3, 2.6, 0, 0.02, 0.35); box(g, 'glow_white', 0.31, 0.21, 0.02, s * 0.3, 2.57, -0.088, 0, 0.35); }
}
{ const g = 'tn_crates'; // ammunition boxes and a wooden crate
  box(g, 'wood', 1.3, 0.6, 1.05, 0, 0.3, 0); for (const y of [0.08, 0.52]) for (const s of [-1, 1]) box(g, 'wood_hi', 1.34, 0.1, 0.04, 0, y, s * 0.54); for (const x of [-0.6, 0.6]) box(g, 'wood_lo', 0.1, 0.6, 1.12, x, 0.3, 0);
  for (const [x, y, z, t] of [[-0.3, 0.76, -0.2, 'olive'], [0.34, 0.76, -0.16, 'olive_lo'], [-0.24, 1.06, -0.2, 'olive_lo'], [0.3, 0.72, 0.32, 'canvas']]) { box(g, t, 0.56, 0.28, 0.36, x, y, z, 0.015); box(g, 'metal_steel', 0.2, 0.03, 0.02, x, y + 0.04, z + 0.19); }
}
{ const g = 'tn_spool'; // a wooden cable drum lying on its flanges, its axle along x
  for (const s of [-1, 1]) { turned(g, 'wood', 'x', [s * 0.5 - 0.05, 0.95, 0], [[0, 0.95], [0.1, 0.95]], 18); turned(g, 'wood_lo', 'x', [s * 0.555 - 0.012, 0.95, 0], [[0, 0.24], [0.024, 0.24]], 12); for (const a of range(6)) { const c = a * Math.PI / 3; rod(g, 'wood_hi', [s * 0.562, 0.95 + Math.sin(c) * 0.3, Math.cos(c) * 0.3], [s * 0.562, 0.95 + Math.sin(c) * 0.88, Math.cos(c) * 0.88], 0.14, 0.02, [0, -Math.sin(c + 1.57), Math.cos(c + 1.57)]); } }
  turned(g, 'dark', 'x', [-0.45, 0.95, 0], range(10).flatMap((i) => [[i * 0.09, 0.66], [i * 0.09 + 0.045, 0.7]]), 16);
}
{ const g = 'tn_spool_flat'; // the same, lying on its side
  for (const y of [0, 1.1]) { turned(g, 'wood', 'y', [0, y, 0], [[0, 0.95], [0.1, 0.95]], 18); turned(g, 'wood_lo', 'y', [0, y + 0.1, 0], [[0, 0.24], [0.014, 0.24]], 12); }
  for (const x of [-0.62, -0.31, 0, 0.31, 0.62]) box(g, 'top', 0.27, 0.018, 1.86 * Math.sqrt(1 - (x / 0.98) ** 2), x, 1.205, 0); box(g, 'dark', 0.2, 0.03, 0.2, 0, 1.215, 0);
  turned(g, 'dark', 'y', [0, 0.1, 0], range(11).flatMap((i) => [[i * 0.09, 0.66], [i * 0.09 + 0.045, 0.7]]), 16);
  rod(g, 'metal_dark', [0.3, 1.24, 0.35], [0.62, 1.24, 0.1], 0.05); box(g, 'red', 0.3, 0.16, 0.2, -0.35, 1.3, -0.25, 0.015);
}
{ const g = 'tn_pipes'; // big pipes stacked on battens, 6 m along x
  for (const x of [-2.2, 2.2]) box(g, 'wood_lo', 0.2, 0.12, 2.1, x, 0.06, 0);
  for (const [i, [y, z]] of [[0.5, -0.76], [0.5, 0], [0.5, 0.76], [1.15, -0.38]].entries()) { const L = 5.9 - (i % 2) * 0.3; turned(g, ['metal_rust', 'metal_pipe', 'metal_rust_lo', 'metal_pipe'][i], 'x', [-L / 2, y, z], [[0, 0.37], [L, 0.37]], 12); for (const s of [-1, 1]) turned(g, 'dark', 'x', [s * L / 2 - 0.006, y, z], [[0, 0.3], [0.012, 0.3]], 12); for (const x of [-1.4, 1.4]) turned(g, 'metal_pipe_lo', 'x', [x, y, z], [[0, 0.4], [0.12, 0.4]], 12); }
}
{ const g = 'tn_riser', r = 0.5; // a main that comes out of the floor, bends and goes up through the roof (5.4 m)
  turned(g, 'metal_pipe', 'y', [0, 1.3, 0], [[0, r], [4.1, r]], 14); turned(g, 'metal_pipe_lo', 'y', [0, 1.05, 0], [[0, r + 0.16], [0.14, r + 0.16], [0.14, r + 0.02], [0.17, r + 0.02], [0.17, r + 0.16], [0.31, r + 0.16]], 14); turned(g, 'metal_pipe_hi', 'y', [0, 3.6, 0], [[0, r + 0.05], [0.18, r + 0.05]], 14);
  loft(g, 'metal_pipe', range(5).map((i) => { const a = i / 4 * Math.PI / 2, c = [-0.9 + Math.cos(a) * 0.9, 1.05 - Math.sin(a) * 0.6]; return range(14).map((k) => { const t = (k + 0.5) / 14 * Math.PI * 2, u = Math.cos(t) * r; return [c[0] + u * Math.cos(a), c[1] - u * Math.sin(a) * 0.8 + 0, Math.sin(t) * r]; }); }));
  for (const i of range(8)) { const a = i * Math.PI / 4; box(g, 'metal_rust', 0.09, 0.4, 0.09, Math.cos(a) * (r + 0.09), 1.2, Math.sin(a) * (r + 0.09)); }
  box(g, 'concrete_lo', 1.5, 0.3, 1.4, 0, 0.15, 0, 0.04); box(g, 'concrete_lo', 1.4, 0.16, 1.4, 0, 5.32, 0);
}

/* ---------------- on the walls and roof ---------------- */
{ const g = 'tn_lamp'; // a caged lamp on a wall; its back on z = 0, its middle on y = 0
  box(g, 'metal_dark', 0.3, 0.46, 0.07, 0, 0, 0.035, 0.015); turned(g, 'metal_dark', 'z', [0, 0, 0.06], [[0, 0.17], [0.05, 0.17]], 10); turned(g, 'glow_amber', 'z', [0, 0, 0.1], [[0, 0.12], [0.12, 0.12], [0.2, 0.07]], 10);
  for (const a of range(4)) { const c = a * Math.PI / 2 + 0.785, x = Math.cos(c), y = Math.sin(c); path(g, 'metal_dark', [[x * 0.16, y * 0.16, 0.1], [x * 0.15, y * 0.15, 0.26], [x * 0.05, y * 0.05, 0.35]], 0.018, 0.018); } turned(g, 'metal_dark', 'z', [0, 0, 0.2], [[0, 0.165], [0.018, 0.165]], 10);
}
{ const g = 'tn_lamp_roof'; // the same, hung from a roof, y = 0 the roof
  box(g, 'metal_dark', 0.34, 0.06, 0.34, 0, -0.03, 0); turned(g, 'glow_amber', 'y', [0, -0.34, 0], [[0, 0.08], [0.1, 0.14], [0.28, 0.14]], 10); for (const a of range(4)) { const c = a * Math.PI / 2 + 0.785, x = Math.cos(c) * 0.18, z = Math.sin(c) * 0.18; path(g, 'metal_dark', [[x, -0.05, z], [x, -0.28, z], [x * 0.3, -0.42, z * 0.3]], 0.02, 0.02); } turned(g, 'metal_dark', 'y', [0, -0.24, 0], [[0, 0.185], [0.018, 0.185]], 10);
}
// a metre of the main and the conduits along a wall: their back on z = 0, y = 0 the middle of the main
turned('tn_main', 'metal_pipe', 'x', [-0.5, 0, 0.36], [[0, 0.19], [1, 0.19]], 8); for (const [y, r] of [[0.33, 0.045], [0.45, 0.035]]) turned('tn_main', 'metal_dark', 'x', [-0.5, y, 0.1], [[0, r], [1, r]], 5);
{ const g = 'tn_main_joint'; turned(g, 'metal_pipe_lo', 'x', [-0.09, 0, 0.36], [[0, 0.26], [0.18, 0.26]], 8); box(g, 'metal_rust', 0.07, 0.07, 0.34, 0, -0.24, 0.17); box(g, 'metal_rust', 0.07, 0.75, 0.03, 0, 0.1, 0.015); box(g, 'metal_dark', 0.06, 0.05, 0.16, 0, 0.39, 0.08); }
{ const g = 'tn_cabinet'; // a switch box on a wall, its back on z = 0, standing from y = 0
  box(g, 'metal_pipe_lo', 0.9, 1.3, 0.3, 0, 0.65, 0.15, 0.02); box(g, 'metal_pipe', 0.8, 1.16, 0.03, 0, 0.65, 0.31, 0.01); box(g, 'hazard', 0.24, 0.2, 0.01, -0.12, 0.95, 0.33); box(g, 'metal_dark', 0.05, 0.2, 0.05, 0.3, 0.65, 0.34); for (const x of [-0.2, 0.2]) box(g, 'metal_dark', 0.06, 2.4, 0.06, x, 2.5, 0.06);
}
{ const g = 'tn_board'; // a hanging sign's frame, 8 m along x: its panel 0.8 high from y = 0 up, hangers above
  box(g, 'metal_dark', 8.1, 0.88, 0.08, 0, 0.4, 0); for (const y of [-0.06, 0.86]) box(g, 'metal_steel', 8.22, 0.06, 0.16, 0, y, 0); for (const x of [-4.08, 4.08]) box(g, 'metal_steel', 0.06, 0.9, 0.16, x, 0.4, 0); for (const x of [-3, 0, 3]) box(g, 'metal_dark', 0.09, 0.2, 0.09, x, 0.86, 0);
}
{ const g = 'tn_column', h = 5.4; box(g, 'concrete', 0.9, h, 0.9, 0, h / 2, 0, 0.05); box(g, 'concrete_lo', 1, 0.2, 1, 0, 0.1, 0, 0.02);
  for (const i of range(4)) box(g, i % 2 ? 'dark' : 'hazard', 0.915, 0.22, 0.915, 0, 0.4 + i * 0.22, 0); for (const y of [2.3, 3.8]) box(g, 'joint', 0.905, 0.03, 0.905, 0, y, 0);
}

/* ---------------- up on the street ---------------- */
// a metre of the wall round a hole in the street, 0.35 thick, 0.95 high, along x
box('tn_parapet', 'concrete', 1, 0.86, 0.35, 0, 0.43, 0); box('tn_parapet', 'concrete_hi', 1, 0.1, 0.45, 0, 0.9, 0); box('tn_parapet', 'joint', 0.03, 0.84, 0.36, -0.485, 0.43, 0);
{ const g = 'tn_bollard'; turned(g, 'metal_yellow', 'y', [0, 0, 0], [[0, 0.15], [0.9, 0.15], [1, 0.08]], 10); for (const y of [0.35, 0.65]) turned(g, 'dark', 'y', [0, y, 0], [[0, 0.156], [0.12, 0.156]], 10); }
{ const g = 'tn_sluice', w = 10.4, h = 7.1, inner = 8; // a sluice gate, wound up out of the way over the drain
  for (const s of [-1, 1]) { const x = s * (inner / 2 + 0.55); box(g, 'concrete', 1.05, h - 0.9, 1.1, x, (h - 0.9) / 2, 0, 0.06); box(g, 'joint', 1.06, 0.03, 1.11, x, 2.4, 0); box(g, 'metal_dark', 0.12, h - 1, 0.24, s * (inner / 2 + 0.03), (h - 1) / 2, 0); box(g, 'hazard', 0.02, 1.4, 1.0, s * (inner / 2 + 0.018), 1.9, 0); }
  box(g, 'concrete_hi', w, 0.6, 1.3, 0, h - 0.6, 0, 0.05);
  box(g, 'metal_rust', inner - 0.1, 1.5, 0.14, 0, 5.62, 0); for (const y of [5.05, 5.62, 6.15]) for (const z of [-0.1, 0.1]) box(g, 'metal_rust_lo', inner - 0.1, 0.12, 0.08, 0, y, z);
  for (const x of [-2.4, 2.4]) { turned(g, 'metal_steel', 'y', [x, 6.2, 0], [[0, 0.07], [1.5, 0.07]], 6); box(g, 'metal_pipe', 0.5, 0.4, 0.5, x, h - 0.12, 0, 0.03); turned(g, 'metal_yellow', 'x', [x + 0.3, h - 0.05, 0], [[0, 0.34], [0.05, 0.34]], 12); }
}
{ const g = 'tn_stair_rail'; // a metre of rail for a stairhead, along x, on top of the wall
  for (const y of [0.25, 0.5]) box(g, 'metal_yellow', 1, 0.05, 0.05, 0, y, 0); box(g, 'metal_yellow', 0.05, 0.5, 0.05, 0, 0.25, 0); }
{ const g = 'tn_step'; // one tread, 1 m wide along x, 0.35 deep, its nosing at z = 0 and its top on y = 0
  box(g, 'concrete', 1, 0.3, 0.38, 0, -0.15, 0.17); box(g, 'hazard', 1, 0.012, 0.06, 0, 0.003, 0.03); }
await ba.asset.export(await finish(params.out));
