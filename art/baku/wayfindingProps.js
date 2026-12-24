// ba script --params '{"part":"airDropBeacon","out":"<abs>/src/assets/models/airDropBeacon.glb"}' art/baku/wayfindingProps.js
// Builds 4 low-poly 1980s Harbor City wayfinding props replacing generic flat billboards (PR 2 of Sign Audit).
import { kit } from './kit.js';

// Crisp 3D block-stroke letters built from thin boxes so every glyph renders reliably in Blender & Three.js
const GLYPHS = {
  A: [[0,0,0.18,1],[0.82,0,0.18,1],[0,0.82,1,0.18],[0,0.42,1,0.18]],
  G: [[0,0,0.18,1],[0,0.82,1,0.18],[0,0,1,0.18],[0.82,0,0.18,0.5],[0.45,0.36,0.55,0.16]],
  H: [[0,0,0.18,1],[0.82,0,0.18,1],[0,0.42,1,0.18]],
  M: [[0,0,0.16,1],[0.84,0,0.16,1],[0.42,0.28,0.16,0.72],[0.14,0.68,0.32,0.2],[0.54,0.68,0.32,0.2]],
  R: [[0,0,0.18,1],[0,0.82,0.92,0.18],[0,0.42,0.92,0.18],[0.8,0.46,0.18,0.48],[0.58,0,0.26,0.46]],
  S: [[0,0.82,1,0.18],[0,0.42,1,0.18],[0,0,1,0.18],[0,0.48,0.18,0.44],[0.82,0.08,0.18,0.42]],
  T: [[0,0.82,1,0.18],[0.41,0,0.18,0.92]],
};

function blockText(boxFn, group, mat, text, h, zFace, signDir, cx, yBottom, depth = 0.022) {
  const chW = h * 0.68;
  const gap = h * 0.2;
  const totalW = text.length * chW + (text.length - 1) * gap;
  let xStart = cx - totalW * 0.5;
  for (const ch of text) {
    const rects = GLYPHS[ch] ?? [];
    for (const [rx, ry, rw, rh] of rects) {
      const lx = xStart + (rx + rw * 0.5) * chW;
      const gx = signDir > 0 ? lx : (2 * cx - lx);
      const gy = yBottom + (ry + rh * 0.5) * h;
      boxFn(group, mat, rw * chW, rh * h, depth, gx, gy, zFace);
    }
    xStart += chW + gap;
  }
}

await ba.session.reset({});
const part = params.part;

if (part === 'airDropBeacon') {
  const { box, turned, rod, loft, finish } = kit({
    concrete: 0x7b7e7a,
    steel: 0x5c666a,
    steel_dark: 0x363d41,
    sock_orange: 0xe66524,
    sock_white: 0xf1ece1,
    solar: 0x1b2b3e,
    olive: 0x4b583e,
    wood_dark: 0x5c422c,
    amber_glow: 0xffb627,
  });
  // Concrete anchor pad + steel flange
  box('beacon', 'concrete', 1.35, 0.22, 1.35, 0, 0.11, 0, 0.03);
  box('beacon', 'steel_dark', 0.56, 0.09, 0.56, 0, 0.26, 0, 0.01);
  // Anchor bolts
  for (const sx of [-0.2, 0.2]) {
    for (const sz of [-0.2, 0.2]) {
      box('beacon', 'steel', 0.06, 0.06, 0.06, sx, 0.32, sz);
    }
  }
  // Tapered steel windsock mast (5.1 m)
  turned('beacon', 'steel', 'y', [0, 0.28, 0], [[0, 0.11], [2.4, 0.085], [4.95, 0.055]], 10);
  // Cross brace & guy-wire collars
  turned('beacon', 'steel_dark', 'y', [0, 2.2, 0], [[0, 0.11], [0.1, 0.11]], 10);
  turned('beacon', 'steel_dark', 'y', [0, 4.15, 0], [[0, 0.095], [0.09, 0.095]], 10);
  for (const a of [0, 2.094, 4.188]) {
    rod('beacon', 'steel_dark', [Math.cos(a) * 0.58, 0.22, Math.sin(a) * 0.58], [Math.cos(a) * 0.09, 2.25, Math.sin(a) * 0.09], 0.035, 0.035);
  }
  // Battery box + tilted solar panel mid-mast
  box('beacon', 'steel_dark', 0.36, 0.44, 0.26, 0.22, 2.05, 0, 0.015);
  box('beacon', 'steel', 0.24, 0.04, 0.04, 0.2, 2.65, 0);
  box('beacon', 'solar', 0.72, 0.05, 0.52, 0.42, 2.82, 0, 0.01, -0.45);
  box('beacon', 'steel', 0.76, 0.035, 0.56, 0.42, 2.79, 0, 0.008, -0.45);
  // Windsock hoop & 5 alternating orange/white rings angled slightly downwind (+z)
  rod('beacon', 'steel_dark', [0, 4.55, 0], [0, 4.55, 0.42], 0.04, 0.04);
  turned('beacon', 'steel_dark', 'z', [0, 4.55, 0.42], [[0, 0.36], [0.06, 0.36]], 12);
  const segs = 12;
  const ringPts = (z, y, r) => Array.from({ length: segs }, (_, i) => {
    const a = ((i + 0.5) / segs) * Math.PI * 2;
    return [Math.cos(a) * r, y + Math.sin(a) * r, z];
  });
  const sockSlices = [
    [0.46, 4.55, 0.34],
    [0.86, 4.49, 0.30],
    [1.26, 4.41, 0.26],
    [1.66, 4.32, 0.22],
    [2.06, 4.22, 0.18],
    [2.46, 4.10, 0.14],
  ];
  for (let i = 0; i < 5; i++) {
    const [z0, y0, r0] = sockSlices[i];
    const [z1, y1, r1] = sockSlices[i + 1];
    loft('beacon', i % 2 === 0 ? 'sock_orange' : 'sock_white', [ringPts(z0, y0, r0), ringPts(z1, y1, r1)]);
  }
  // Top amber aviation beacon dome
  turned('beacon', 'steel_dark', 'y', [0, 5.2, 0], [[0, 0.12], [0.08, 0.13]], 10);
  turned('beacon', 'amber_glow', 'y', [0, 5.28, 0], [[0, 0.11], [0.12, 0.12], [0.22, 0.08], [0.28, 0.02]], 10);
  // Lashed smuggler crate + flare marker at base
  box('beacon', 'olive', 0.92, 0.62, 0.72, -1.05, 0.31, 0.35, 0.02);
  for (const dx of [-0.36, 0.36]) {
    box('beacon', 'wood_dark', 0.07, 0.64, 0.74, -1.05 + dx, 0.31, 0.35);
  }
  box('beacon', 'wood_dark', 0.94, 0.07, 0.74, -1.05, 0.56, 0.35);
  turned('beacon', 'steel_dark', 'y', [-1.05, 0, -0.45], [[0, 0.12], [0.16, 0.09]], 8);
  turned('beacon', 'amber_glow', 'y', [-1.05, 0.16, -0.45], [[0, 0.07], [0.14, 0.05]], 8);

  const result = await ba.asset.export(await finish(params.out));
  return { bytes: result.bytes, warnings: result.warnings };
}

if (part === 'gasTotem') {
  const { box, letters, finish } = kit({
    concrete: 0x8d8b84,
    cream: 0xf2e7cf,
    cream_glow: 0xfff1cc,
    rust: 0x9b3b24,
    red_sign: 0xc22b23,
    charcoal: 0x22262b,
    steel: 0x5c6469,
    amber_glow: 0xffb336,
  });
  // Concrete island curb plinth
  box('totem', 'concrete', 2.45, 0.28, 1.05, 0, 0.14, 0, 0.05);
  // Twin steel pylon legs with retro cream/rust bands
  for (const sx of [-0.78, 0.78]) {
    box('totem', 'cream', 0.28, 5.4, 0.34, sx, 2.98, 0, 0.02);
    box('totem', 'rust', 0.31, 0.55, 0.37, sx, 0.55, 0, 0.01);
    box('totem', 'rust', 0.31, 0.18, 0.37, sx, 2.15, 0, 0.01);
  }
  // Bold red/cream top brand marquee box
  box('totem', 'red_sign', 2.35, 1.25, 0.56, 0, 5.05, 0, 0.04);
  box('totem', 'cream_glow', 2.12, 0.96, 0.04, 0, 5.05, 0.28, 0.01);
  box('totem', 'cream_glow', 2.12, 0.96, 0.04, 0, 5.05, -0.28, 0.01);
  // Raised retro GAS lettering on both faces
  blockText(box, 'totem', 'red_sign', 'GAS', 0.44, 0.315, 1, 0, 4.83, 0.032);
  blockText(box, 'totem', 'red_sign', 'GAS', 0.44, -0.315, -1, 0, 4.83, 0.032);
  // Price display cabinet with 3 backlit rows (regular / unleaded / diesel)
  box('totem', 'charcoal', 2.02, 2.05, 0.44, 0, 3.25, 0, 0.03);
  for (const rowY of [3.82, 3.25, 2.68]) {
    for (const faceZ of [0.23, -0.23]) {
      box('totem', 'steel', 1.74, 0.42, 0.025, 0, rowY, faceZ);
      box('totem', 'amber_glow', 0.92, 0.24, 0.03, faceZ > 0 ? 0.34 : -0.34, rowY, faceZ + (faceZ > 0 ? 0.012 : -0.012));
      box('totem', 'cream', 0.64, 0.14, 0.028, faceZ > 0 ? -0.49 : 0.49, rowY, faceZ + (faceZ > 0 ? 0.012 : -0.012));
    }
  }
  // Base skirt bar
  box('totem', 'rust', 2.15, 0.24, 0.46, 0, 1.95, 0, 0.02);

  const result = await ba.asset.export(await finish(params.out));
  return { bytes: result.bytes, warnings: result.warnings };
}

if (part === 'atmKiosk') {
  const { box, letters, finish } = kit({
    chassis: 0x263138,
    steel: 0x9aa6ad,
    steel_dark: 0x182026,
    teal: 0x176e6b,
    atm_header_glow: 0xdffbf4,
    crt_glow: 0x4ef59e,
    key_dark: 0x3b444a,
    red_slot: 0xb8382c,
  });
  // Plinth base
  box('atm', 'steel_dark', 1.06, 0.14, 0.78, 0, 0.07, 0, 0.02);
  // Main dark steel chassis
  box('atm', 'chassis', 1.0, 1.72, 0.68, 0, 1.0, -0.04, 0.025);
  // Recessed stainless face bezel
  box('atm', 'steel', 0.84, 1.02, 0.08, 0, 1.24, 0.31, 0.015);
  // Glowing green-phosphor CRT display
  box('atm', 'steel_dark', 0.46, 0.36, 0.04, -0.1, 1.44, 0.355, 0.008);
  box('atm', 'crt_glow', 0.38, 0.28, 0.02, -0.1, 1.44, 0.37, 0.004);
  // Function buttons flanking CRT
  for (const side of [-0.34, 0.14]) {
    for (const dy of [1.5, 1.44, 1.38]) {
      box('atm', 'key_dark', 0.035, 0.03, 0.025, side, dy, 0.36);
    }
  }
  // Card reader slot + indicator light
  box('atm', 'steel_dark', 0.16, 0.1, 0.05, 0.28, 1.4, 0.355, 0.006);
  box('atm', 'red_slot', 0.11, 0.018, 0.02, 0.28, 1.4, 0.382);
  // Receipt slot
  box('atm', 'steel_dark', 0.16, 0.035, 0.03, 0.28, 1.26, 0.355);
  // Angled keypad shelf with key grid
  box('atm', 'steel', 0.72, 0.06, 0.24, 0, 1.08, 0.42, 0.01, 0.32);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      box('atm', 'key_dark', 0.045, 0.025, 0.04, -0.22 + c * 0.065, 1.11 + (1 - r) * 0.016, 0.4 + r * 0.055);
    }
  }
  // Cash dispenser slot
  box('atm', 'steel_dark', 0.34, 0.12, 0.04, 0, 0.88, 0.35, 0.008);
  // Side privacy fins
  for (const sx of [-0.5, 0.5]) {
    box('atm', 'teal', 0.06, 0.92, 0.42, sx, 1.4, 0.22, 0.01);
  }
  // Overhanging 1980s backlit ATM hood canopy
  box('atm', 'teal', 1.12, 0.34, 0.88, 0, 2.0, 0.08, 0.025);
  box('atm', 'atm_header_glow', 0.96, 0.22, 0.04, 0, 2.0, 0.515, 0.008);
  blockText(box, 'atm', 'teal', 'ATM', 0.145, 0.542, 1, 0, 1.928, 0.018);

  const result = await ba.asset.export(await finish(params.out));
  return { bytes: result.bytes, warnings: result.warnings };
}

if (part === 'marshTrailGate') {
  const { box, rod, letters, finish } = kit({
    stone: 0x6f7368,
    timber: 0x5c422c,
    timber_light: 0x7a593a,
    plank: 0x6e5237,
    iron: 0x353839,
    paint: 0xefe3c2,
    amber_glow: 0xffa62b,
    red_reflect: 0xc83728,
  });
  // Twin rough-hewn timber posts anchored in mossy stone footings
  for (const sx of [-2.05, 2.05]) {
    box('gate', 'stone', 0.62, 0.42, 0.62, sx, 0.21, 0, 0.04);
    box('gate', 'timber', 0.28, 3.25, 0.28, sx, 1.85, 0, 0.02);
    // Angled knee braces
    rod('gate', 'timber_light', [sx, 2.25, 0], [sx + (sx < 0 ? 0.72 : -0.72), 2.95, 0], 0.14, 0.14);
    // Reflector studs facing road (+z) and back (-z)
    for (const sz of [0.15, -0.15]) {
      box('gate', sz > 0 ? 'amber_glow' : 'red_reflect', 0.11, 0.11, 0.03, sx, 1.15, sz);
      box('gate', 'red_reflect', 0.11, 0.11, 0.03, sx, 0.92, sz);
    }
  }
  // Horizontal timber crossbeam + rustic cap
  box('gate', 'timber', 4.95, 0.26, 0.34, 0, 3.12, 0, 0.02);
  box('gate', 'timber_light', 5.15, 0.1, 0.46, 0, 3.28, 0, 0.02);
  // Slung nailed plank signboard with iron hanging straps
  for (const sx of [-1.25, 1.25]) {
    box('gate', 'iron', 0.09, 0.32, 0.06, sx, 2.86, 0.08);
    box('gate', 'iron', 0.09, 0.32, 0.06, sx, 2.86, -0.08);
  }
  box('gate', 'plank', 3.45, 0.68, 0.12, 0, 2.48, 0, 0.015);
  box('gate', 'timber_light', 3.55, 0.08, 0.15, 0, 2.82, 0, 0.01);
  box('gate', 'timber_light', 3.55, 0.08, 0.15, 0, 2.14, 0, 0.01);
  // Painted stencil letters on both sides
  blockText(box, 'gate', 'paint', 'MARSH', 0.34, 0.072, 1, 0, 2.31, 0.025);
  blockText(box, 'gate', 'paint', 'MARSH', 0.34, -0.072, -1, 0, 2.31, 0.025);

  const result = await ba.asset.export(await finish(params.out));
  return { bytes: result.bytes, warnings: result.warnings };
}

throw new Error(`Unknown wayfinding prop part: ${part}`);
