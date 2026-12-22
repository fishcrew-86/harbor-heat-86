import { kit } from './kit.js';

await ba.session.reset({});

const { box, turned, rod, path, letters, finish } = kit({
  wood: 0x7a5436,
  woodDark: 0x4f3522,
  metal: 0x657480,
  olive: 0x4e635a,
  oliveDark: 0x36453f,
  black: 0x1a1d24,
  dark: 0x313640,
  cream: 0xe9dec0,
  grey: 0xa4a193,
  screen: 0x073436,
  mint: 0x69ffbc,
  amber: 0xffb703,
  bulb: 0xfff0b8,
  lampGreen: 0x1d6b4b,
  red: 0xc83733,
  orange: 0xe8832a,
  brass: 0xd4a942,
  cork: 0xb88f5d,
  mapBlue: 0x2c6482,
  mapLand: 0xc7be9f,
  white: 0xf6f0dc,
});

const b = (mat, ...args) => box('frame', mat, ...args);
const disc = (mat, axis, x, y, z, r, l, n = 12) =>
  turned('frame', mat, axis, [x, y, z], [[-l / 2, r], [l / 2, r]], n);

const part = params.part ?? 'desk';

if (part === 'desk') {
  // 1980s walnut-and-steel flight dispatch desk (2.2 m wide x 1.0 m deep). Front faces +Z.
  // Side pedestals (left & right) + kickplates
  for (const sx of [-0.74, 0.74]) {
    b('black', 0.56, 0.06, 0.84, sx, 0.03, 0);
    b('oliveDark', 0.58, 0.68, 0.88, sx, 0.4, 0, 0.012);
    // 3 drawer fronts + brass handles on front (+Z)
    for (let i = 0; i < 3; i++) {
      const dy = 0.2 + i * 0.21;
      b('olive', 0.5, 0.175, 0.025, sx, dy, 0.45, 0.006);
      b('brass', 0.16, 0.022, 0.028, sx, dy + 0.02, 0.475);
      b('cream', 0.075, 0.032, 0.012, sx, dy + 0.055, 0.466);
    }
  }
  // Modesty panel & steel back trim
  b('woodDark', 0.96, 0.58, 0.04, 0, 0.42, -0.34);
  // Thick walnut desktop with brass edge strip
  b('wood', 2.2, 0.065, 1.0, 0, 0.77, 0, 0.012);
  b('woodDark', 2.2, 0.018, 0.98, 0, 0.808, 0);
  b('brass', 2.18, 0.014, 0.012, 0, 0.77, 0.503);

  // Leather desk blotter pad
  b('black', 0.82, 0.01, 0.44, -0.08, 0.822, 0.18);

  // Left side: green-phosphor CRT flight-manifest terminal + chunky keyboard
  b('cream', 0.46, 0.36, 0.36, -0.64, 1.0, -0.18, 0.025);
  b('dark', 0.36, 0.26, 0.03, -0.64, 1.01, 0.005, 0.01);
  b('screen', 0.31, 0.21, 0.016, -0.64, 1.01, 0.024);
  // Crisp manifest scanline bars
  for (let i = 0; i < 4; i++) {
    b('mint', i === 0 ? 0.22 : 0.16 + (i % 2) * 0.06, 0.016, 0.008, -0.64, 1.07 - i * 0.042, 0.036);
  }
  // Chunky keyboard in front of monitor
  b('cream', 0.44, 0.035, 0.16, -0.64, 0.835, 0.19, 0.008);
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 2; j++) {
      b(i === 8 ? 'orange' : 'grey', 0.034, 0.014, 0.034, -0.81 + i * 0.042, 0.858, 0.16 + j * 0.048);
    }
  }

  // Right side: VHF aviation radio transceiver stack + amber frequency bar
  b('black', 0.56, 0.24, 0.3, 0.58, 0.937, -0.2, 0.01);
  b('metal', 0.52, 0.2, 0.02, 0.58, 0.937, -0.045);
  // Upper & lower frequency display windows
  b('dark', 0.26, 0.06, 0.018, 0.48, 0.98, -0.032);
  b('amber', 0.2, 0.028, 0.01, 0.48, 0.98, -0.02);
  b('dark', 0.26, 0.045, 0.018, 0.48, 0.9, -0.032);
  b('mint', 0.18, 0.018, 0.01, 0.48, 0.9, -0.02);
  // Tuning dials + speaker grille
  for (let k = 0; k < 2; k++) {
    disc('black', 'z', 0.72 + k * 0.08, 0.97, -0.022, 0.028, 0.028);
    disc('brass', 'z', 0.72 + k * 0.08, 0.97, -0.008, 0.012, 0.008);
  }
  // Whip antenna rising off back of radio
  rod('frame', 'metal', [0.8, 1.05, -0.28], [0.82, 1.48, -0.32], 0.008, 0.004);
  // Handset resting beside the radio
  b('black', 0.18, 0.035, 0.06, 0.62, 0.835, 0.12, 0.008);
  path('frame', 'black', [[0.7, 0.835, 0.1], [0.76, 0.83, -0.01], [0.68, 0.84, -0.08]], 0.01, 0.01, [0, 1, 0]);

  // Center-right: iconic green banker's desk lamp with glowing warm bulb
  disc('brass', 'y', 0.18, 0.832, -0.24, 0.085, 0.03);
  rod('frame', 'brass', [0.18, 0.845, -0.24], [0.18, 1.16, -0.2], 0.016, 0.014);
  b('lampGreen', 0.28, 0.09, 0.12, 0.18, 1.19, -0.15, 0.02);
  b('bulb', 0.2, 0.035, 0.06, 0.18, 1.142, -0.15);

  // Center props: clipboard with manifest, red dispatch phone, coffee mug, rolled chart
  b('wood', 0.22, 0.012, 0.3, -0.12, 0.832, 0.18, 0.003);
  b('white', 0.18, 0.006, 0.24, -0.12, 0.84, 0.185);
  b('metal', 0.08, 0.018, 0.028, -0.12, 0.848, 0.065);

  // Red dispatch telephone
  b('red', 0.18, 0.08, 0.18, 0.18, 0.858, 0.2, 0.016);
  b('red', 0.22, 0.036, 0.05, 0.18, 0.918, 0.17, 0.012);
  b('cream', 0.08, 0.012, 0.06, 0.18, 0.9, 0.25);

  // Coffee mug
  disc('cream', 'y', -0.34, 0.865, 0.28, 0.042, 0.092);
  disc('woodDark', 'y', -0.34, 0.91, 0.28, 0.036, 0.008);

  // Rolled aviation chart sitting on back-center
  disc('white', 'x', -0.12, 0.86, -0.34, 0.038, 0.42);
  disc('amber', 'x', -0.12, 0.86, -0.34, 0.041, 0.03);
} else {
  // Twin olive-steel 4-drawer filing cabinet (1.8 m wide x 0.6 m deep) + wall-mounted corkboard chart map.
  // Front faces +Z, base on y = 0.
  for (const sx of [-0.46, 0.46]) {
    b('black', 0.86, 0.06, 0.56, sx, 0.03, 0);
    b('oliveDark', 0.88, 1.52, 0.58, sx, 0.82, 0, 0.014);
    for (let i = 0; i < 4; i++) {
      const dy = 0.26 + i * 0.355;
      b('olive', 0.79, 0.315, 0.025, sx, dy, 0.302, 0.006);
      b('brass', 0.22, 0.026, 0.03, sx, dy + 0.035, 0.328);
      b('brass', 0.13, 0.06, 0.014, sx, dy + 0.095, 0.318);
      b('cream', 0.1, 0.038, 0.008, sx, dy + 0.095, 0.324);
    }
  }
  // Top cap shelf
  b('metal', 1.8, 0.035, 0.6, 0, 1.6, 0, 0.008);

  // Flight logbook binders stacked on left side of cabinet top
  b('red', 0.07, 0.26, 0.28, -0.68, 1.748, -0.06);
  b('mapBlue', 0.07, 0.26, 0.28, -0.59, 1.748, -0.05);
  b('amber', 0.07, 0.26, 0.28, -0.5, 1.748, -0.06);
  b('olive', 0.07, 0.24, 0.26, -0.41, 1.738, -0.07);

  // Yellow aviation headset resting on right side of cabinet top
  disc('amber', 'x', 0.42, 1.665, 0.08, 0.055, 0.05);
  disc('amber', 'x', 0.64, 1.665, 0.08, 0.055, 0.05);
  disc('black', 'x', 0.45, 1.665, 0.08, 0.048, 0.016);
  disc('black', 'x', 0.61, 1.665, 0.08, 0.048, 0.016);
  path('frame', 'black', [[0.42, 1.71, 0.08], [0.46, 1.8, 0.04], [0.6, 1.8, 0.04], [0.64, 1.71, 0.08]], 0.014, 0.014, [0, 1, 0]);

  // Wall-mounted Harbor Bay route corkboard above the cabinets (y = 1.9..2.58 m, flush to back -Z)
  b('woodDark', 1.62, 0.72, 0.05, 0, 2.26, -0.25, 0.01);
  b('cork', 1.5, 0.6, 0.025, 0, 2.26, -0.22);
  // Harbor chart map pinned inside corkboard
  b('mapBlue', 0.96, 0.48, 0.012, -0.2, 2.26, -0.203);
  b('mapLand', 0.48, 0.42, 0.012, -0.42, 2.26, -0.195);
  // Offshore island blobs
  b('mapLand', 0.14, 0.12, 0.012, 0.1, 2.38, -0.195);
  b('mapLand', 0.12, 0.1, 0.012, 0.14, 2.13, -0.195);
  // Red route strings connecting airstrip to offshore drops
  rod('frame', 'red', [-0.26, 2.22, -0.184], [0.1, 2.38, -0.184], 0.008, 0.008);
  rod('frame', 'red', [-0.26, 2.22, -0.184], [0.14, 2.13, -0.184], 0.008, 0.008);
  // Push pins
  for (const [px, py, pm] of [[-0.26, 2.22, 'amber'], [0.1, 2.38, 'red'], [0.14, 2.13, 'red']]) {
    disc(pm, 'z', px, py, -0.175, 0.02, 0.018);
  }
  // Pinned flight note cards on right side of corkboard
  b('white', 0.24, 0.18, 0.008, 0.48, 2.36, -0.204);
  b('cream', 0.22, 0.16, 0.008, 0.49, 2.14, -0.204);
  letters('frame', 'white', 'AIR', 0.055, (u, v) => [0.38 + u, 2.47 + v, -0.196], [0, 0, 1]);
}

await ba.asset.export(await finish(params.out));
