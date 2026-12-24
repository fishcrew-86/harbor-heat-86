// Home furniture for the art library (src/game/render/artModels.ts). Rebuild from the repo root:
//   ba --session furniture_home script --params '{"out":"<abs path>/src/assets/models/art/furniture_home.glb"}' art/baku/furniture_home.js
// Each group is one model on its own origin: base on y = 0, front to +z. Material names set the finish (metal_, gloss_,
// glow_, glass_, else matte); `seat`, `wood`, `trim` and `top` are recoloured to suit the room.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, finish } = kit({ seat: 0xb0543a, wood: 0x7a4a2b, trim: 0x3a2a20, top: 0xe6ddc8, piping: 0x5a2a20 });

// a sofa is two arms and as many 0.8 m seats as fit between them
box('sofa_seat', 'trim', 0.8, 0.08, 0.92, 0, 0.12, 0);
box('sofa_seat', 'seat', 0.8, 0.2, 0.98, 0, 0.26, 0.01, 0.02);
box('sofa_seat', 'seat', 0.77, 0.17, 0.74, 0, 0.44, 0.13, 0.045);
box('sofa_seat', 'piping', 0.775, 0.014, 0.745, 0, 0.44, 0.131);
box('sofa_seat', 'seat', 0.77, 0.5, 0.2, 0, 0.72, -0.33, 0.055, -0.16);
box('sofa_seat', 'seat', 0.8, 0.52, 0.12, 0, 0.56, -0.46, 0.03);
for (const x of [-0.16, 0.16]) turned('sofa_seat', 'piping', 'z', [x, 0.76, -0.245], [[0, 0.02], [0.018, 0.012]], 8);
box('sofa_arm', 'seat', 0.25, 0.46, 1.03, 0, 0.37, 0, 0.03);
turned('sofa_arm', 'seat', 'z', [0, 0.6, -0.5], [[0, 0.1], [0.02, 0.135], [1, 0.135], [1.02, 0.1]], 12, 0.8);
turned('sofa_arm', 'piping', 'z', [0, 0.6, 0.51], [[0, 0.09], [0.02, 0.07]], 12, 0.8);
for (const z of [-0.42, 0.42]) turned('sofa_arm', 'wood', 'y', [0, 0, z], [[0, 0.025], [0.15, 0.045]], 8);

await ba.asset.export(await finish(params.out));
