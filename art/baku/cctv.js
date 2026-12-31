// The watched security cameras (#801). Rebuild one (kind: securityCamera or cctvRelay) from the repo root:
//   ba --session cctv script --params '{"kind":"securityCamera","out":"<abs path>/src/assets/models/securityCamera.glb"}' art/baku/cctv.js
// The camera's front faces +Z and it turns about its origin, the middle of the housing. The relay's back is on z = 0 with its
// middle at y = 0. cctvFx.ts lights the camera's lamp and lens itself, and swings the relay's `lid` (about y).
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, path, pivot, finish } = kit({
  shell: 0xe4decf, trim: 0xb9b3a4, dark: 0x2a2d33, black: 0x121418, steel: 0x8f989f, glass: 0x1c2b3d, grey: 0x79838a, panel: 0x5d676e,
  red: 0xc93a2b, yellow: 0xe8b52a, green: 0x3c6b4c, blue: 0x2f6fae, brass: 0xc9a55a,
});
const KINDS = {
  /** An eighties tube camera in a weather housing, 0.8 long */
  securityCamera() {
    const b = (mat, ...a) => box('head', mat, ...a);
    b('shell', 0.3, 0.24, 0.66, 0, 0, -0.02, 0.03);
    b('trim', 0.37, 0.03, 0.86, 0, 0.145, 0.04, 0.01);                                // sun hood, overhanging the lens
    for (const x of [-0.178, 0.178]) b('trim', 0.016, 0.09, 0.8, x, 0.1, 0.04, 0.004);
    b('dark', 0.26, 0.2, 0.05, 0, 0, 0.32, 0.01);                                     // window frame
    turned('head', 'black', 'z', [0, -0.01, 0.33], [[0, 0.088], [0.05, 0.092], [0.09, 0.092], [0.092, 0.072]], 20); // lens barrel
    turned('head', 'steel', 'z', [0, -0.01, 0.405], [[0, 0.095], [0.016, 0.095]], 20);
    turned('head', 'glass', 'z', [0, -0.01, 0.4], [[0, 0.07], [0.012, 0.055], [0.02, 0.02], [0.022, 0.001]], 20);
    b('dark', 0.24, 0.18, 0.03, 0, 0, -0.36, 0.01);                                   // rear plate, connectors, cooling slots
    for (const x of [-0.06, 0.06]) turned('head', 'brass', 'z', [x, -0.04, -0.42], [[0, 0.018], [0.05, 0.022]], 10);
    for (let i = 0; i < 5; i++) for (const x of [-0.152, 0.152]) b('dark', 0.006, 0.014, 0.16, x, -0.05 + i * 0.026, -0.18);
    b('red', 0.306, 0.02, 0.2, 0, 0.06, 0.12);                                        // maker's stripe
    path('head', 'black', [[0.06, -0.04, -0.42], [0.09, -0.02, -0.52], [0.05, 0.16, -0.5], [0, 0.26, -0.3]], 0.014);
    b('steel', 0.1, 0.1, 0.14, 0, 0.2, -0.12, 0.01);                                  // the clamp it hangs from
    turned('head', 'dark', 'x', [-0.07, 0.22, -0.12], [[0, 0.03], [0.14, 0.03]], 12);
  },
  /** A wall cabinet 0.7 x 0.9 where the building's camera feeds are joined */
  cctvRelay() {
    const b = (mat, ...a) => box('frame', mat, ...a);
    b('panel', 0.7, 0.9, 0.03, 0, 0, 0.015);
    for (const x of [-0.335, 0.335]) b('grey', 0.03, 0.9, 0.24, x, 0, 0.12);
    for (const y of [-0.435, 0.435]) b('grey', 0.7, 0.03, 0.24, 0, y, 0.12);
    b('steel', 0.78, 0.03, 0.3, 0, 0.465, 0.14, 0.008);                               // rain lip
    for (const x of [-0.2, 0, 0.2]) b('steel', 0.05, 0.9, 0.05, x, 0.92, 0.04, 0.008); // conduits up the wall
    b('green', 0.56, 0.26, 0.02, 0, 0.22, 0.045);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) turned('frame', 'brass', 'z', [-0.22 + i * 0.088, 0.16 + r * 0.12, 0.05], [[0, 0.02], [0.04, 0.02]], 10);
    b('dark', 0.56, 0.12, 0.08, 0, -0.32, 0.07, 0.01);
    pivot('lid', -0.35, 0, 0.24);
    box('lid', 'grey', 0.7, 0.9, 0.024, 0, 0, 0.252, 0.008);
    box('lid', 'panel', 0.58, 0.78, 0.008, 0, 0, 0.267, 0.004);
    box('lid', 'yellow', 0.44, 0.2, 0.006, 0, 0.22, 0.273);
    box('lid', 'black', 0.17, 0.1, 0.006, -0.05, 0.22, 0.278, 0.004);                 // a camera, as the sign's picture
    box('lid', 'black', 0.07, 0.06, 0.006, 0.075, 0.22, 0.278);
    box('lid', 'black', 0.02, 0.07, 0.006, -0.05, 0.155, 0.278);
    for (let i = 0; i < 4; i++) box('lid', 'dark', 0.34, 0.014, 0.006, 0, -0.18 - i * 0.045, 0.273);
    turned('lid', 'steel', 'z', [0.28, -0.02, 0.268], [[0, 0.035], [0.02, 0.035]], 12);
  },
};
KINDS[params.kind]();
await ba.asset.export(await finish(params.out));
