// ba script --params '{"out":"/absolute/path/laptop.glb"}' /absolute/path/art/baku/laptop.js
// Front +Z. Laptop, small table and chair move as one starter workstation.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, pivot, finish } = kit({
  iron: 0x1a3039, teal: 0x237975, wood: 0x865038, edge: 0xd58c53,
  shell: 0xd1bc90, aged: 0x93805e, key: 0x554d41, dark: 0x101d25,
  green: 0x61ffd4, amber: 0xffae28, red: 0xd95530, paper: 0xffefba,
});
const desk = (...v) => box('desk', ...v);
for (const x of [-.85,.85]) {
  for (const z of [-.67,.08]) desk('iron',.07,.78,.07,x,.39,z,.008);
  desk('iron',.065,.06,.79,x,.16,-.3);
}
desk('teal',1.73,.32,.05,0,.57,-.67);
desk('wood',1.9,.09,.98,0,.81,-.3,.025);
desk('edge',1.88,.026,.018,0,.82,.19);
for (const x of [.28,.72]) for (const z of [.29,.7])
  desk('iron',.04,.46,.04,x,.23,z,.006);
desk('teal',.54,.11,.5,.5,.47,.5,.04);
for (const x of [.3,.7]) desk('iron',.04,.52,.05,x,.71,.72);
desk('teal',.55,.25,.085,.5,.91,.72,.038);
desk('aged',.77,.09,.53,-.12,.9,-.25,.02);
desk('shell',.79,.065,.54,-.12,.968,-.25,.018);
desk('dark',.69,.012,.284,-.12,1,-.211,.005);
for (let row=0;row<4;row++) for(let col=0;col<12;col++)
  desk(col===11&&row===2?'red':'key',.049,.022,.05,-.426+.055*col,1.011,-.31+row*.058,.004);
desk('shell',.31,.02,.038,-.13,1.012,-.049,.005);
for (let j=0;j<7;j++) desk('dark',.006,.035,.013,.268,.911,-.41+j*.027);
desk('amber',.025,.014,.01,.184,.962,.02);
pivot('display',-.12,1.02,-.466);
const lid = (...v) => box('display', ...v);
lid('shell',.78,.52,.075,-.12,1.275,-.468,.024);
lid('aged',.65,.418,.016,-.12,1.284,-.426,.007);
lid('dark',.61,.382,.014,-.12,1.285,-.414,.006);
lid('green',.53,.032,.005,-.12,1.433,-.405);
for (let i=0;i<5;i++) {
  const w=[.19,.33,.22,.3,.16][i];
  lid('green',w,.012,.005,-.37+w/2,1.38-.046*i,-.405);
  lid('amber',.079,.012,.005,.085,1.38-.046*i,-.405);
}
lid('green',.038,.02,.005,-.35,1.136,-.405);
lid('red',.065,.016,.006,.19,1.06,-.424);
for (let i=0;i<3;i++) {
  desk('paper',.32,.016,.36,-.69+i*.013,.864+i*.016,-.13,.006);
  desk('iron',.16,.021,.16,.561+i*.025,.866+i*.021,-.24,.006);
  desk('amber',.12,.003,.062,.561+i*.025,.878+i*.021,-.21);
}
const result = await ba.asset.export(await finish(params.out));
return { gltf: result.gltf, warnings: result.warnings };
