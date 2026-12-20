// ba script --params '{"kind":"bed_mid","out":"/absolute/path/bed_mid.glb"}' /absolute/path/art/baku/essentials.js
import { kit } from './kit.js';
await ba.session.reset({});
const { box, pivot, finish } = kit({
  dark: 0x162632, teal: 0x188480, trim: 0x61cdc0, brass: 0xf5b64c,
  cream: 0xffebc2, rust: 0xbf4326, red: 0x872f39, wood: 0x693d28,
  khaki: 0xb39763, stain: 0x816540, steel: 0x95a3a6,
});
const body = (...args) => box('base', ...args);
const k = params.kind;
if (k.startsWith('bed_')) {
  const top = k === 'bed_top', starter = k === 'bed_mattress';
  const y = starter ? 0 : .32;
  const frame = top ? 'wood' : 'steel';
  if (!starter) {
    for (const x of [-.51,.51]) for (const z of [-.92,.92])
      body(frame,.09,.32,.09,x,.16,z,.01);
    body(frame,1.16,.14,2,0,.25,0,.02);
    body(frame,1.16,.68,.08,0,.62,-1,.018);
    for (let i=-2;i<=2;i++)
      body(top?'red':'teal',.207,.46,.05,.22*i,.66,-.95,.02);
    body(top?'brass':'dark',1.17,.04,.1,0,.98,-1,.01);
  }
  body(starter?'khaki':'cream',1.1,.21,1.9,0,y+.105,0,.055);
  for (const h of [.045,.165]) body(starter?'stain':'khaki',1.104,.014,1.904,0,y+h,0,.007);
  body('cream',.8,.125,.4,0,y+.269,-.663,.058,-.05);
  if (starter) {
    for (const [x,z,w] of [[-.23,-.27,.22],[-.32,-.14,.12],[.35,.12,.14]])
      body('stain',w,.006,w*.74,x,.211,z,.003);
  }
  const length = starter ? .62 : 1.34;
  body(starter?'rust':top?'red':'teal',1.13,.14,length,0,y+.21,.96-length/2,.043);
  for (const offset of [.05,.115,.14])
    body(top?'brass':'cream',1.134,.147,.02,0,y+.21,.96-length+offset,.009);
  if (top) for (let i=-2;i<=2;i++) for (let j=0;j<4;j++)
    body('rust',.203,.045,.245,i*.213,y+.279,-.056+j*.27,.022);
} else {
  const shoe = k === 'shoebox', heavy = k === 'strongbox';
  const w = shoe?.46:heavy?.78:.58, d = w*.65, h = w*.54;
  const paint = shoe?'rust':heavy?'dark':'teal';
  const edge = shoe?'cream':heavy?'brass':'trim';
  body(paint,w,.04,d,0,.02,0,.005);
  body('dark',w-.04,.01,d-.04,0,.04,0);
  for (const s of [-1,1]) {
    body(paint,.02,h,d-.04,s*(w/2-.01),h/2,0);
    body(paint,w,h,.02,0,h/2,s*(d/2-.01));
    if (heavy) body('steel',.055,h,d+.02,s*.295,h/2,0,.008);
  }
  pivot('lid',0,h,-d/2);
  box('lid',edge,w+.025,.055,d+.025,0,h+.025,0,.008);
  if (shoe) {
    body('cream',.19,.077,.005,-.087,.126,d/2);
    for (let i=0;i<9;i++) body('dark',.007,.05,.004,-.16+i*.016,.126,d/2+.004);
  } else {
    box('lid','dark',.22,.033,.046,0,h+.086,0,.008);
    for (const x of [-.09,.09]) box('lid','steel',.034,.05,.04,x,h+.07,0);
    body('steel',.11,.13,.028,0,h-.07,d/2,.009);
    body('dark',.024,.055,.01,0,h-.072,d/2+.017);
  }
}
const result = await ba.asset.export(await finish(params.out));
return { gltf: result.gltf, warnings: result.warnings };
