// Moving Day. Centred on the loose cargo origin, 14 cm above ground.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, letters, finish } = kit({
  kraft:0xc48a4a, tape:0xffcc78, seam:0x75472d, pine:0xe8ac65, wood:0x925739,
  strap:0x176468, steel:0x383945, tag:0xffefce, ink:0x263145, red:0xbb3623,
});
const part = (mat,...args) => box('parcel',mat,...args);
const crate = params.crate;
const [w,h,d] = crate ? [.96,.68,.68] : [.56,.43,.44];
const y = h/2-.14;
if (crate) {
  for (const x of [-.37,0,.37]) part('wood',.12,.08,d,x,-.1,0,.005);
  part('seam',w-.02,h-.1,d-.02,0,y+.04,0);
  for (let i=0;i<5;i++) part(i%2?'pine':'kraft',w,.112,d,0,-.001+i*.119,0,.004);
  for (const s of [-1,1]) {
    part('strap',.052,h-.065,d+.035,s*.265,y+.046,0,.003);
    for (const t of [-1,1]) {
      part('steel',.075,h-.06,.072,s*.45,y+.05,t*.315,.005);
      for (const a of [-1,1]) part('steel',.09,.064,.03,s*.265,y+.05+a*.19,t*.36,.004);
    }
  }
} else {
  part('kraft',w,h,d,0,y,0,.008);
  part('tape',.102,h+.004,d+.004,0,y,0);
  part('seam',.004,.004,d,0,h-.136,0);
  for (const s of [-1,1]) part('seam',.006,.044,.14,s*w/2,y+.065,0,.003);
}
for (const s of [-1,1]) {
  const z = s*(d/2+.005);
  part('tag',.31,.15,.006,0,y+.04,z);
  letters('parcel','ink','86',.084,(u,v)=>[s*(u-.12),y+v,z+s*.004],[0,0,s]);
  for (const x of [.055,.105]) {
    part('red',.012,.075,.006,s*x,y+.04,z+s*.005);
    for (let i=0;i<4;i++) part('red',.048-.011*i,.008,.006,s*x,y+.065+i*.008,z+s*.005);
  }
}
await ba.asset.export(await finish(params.out));
