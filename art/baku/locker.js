// Rebuild with ba --session locker script --params '{"out":"<absolute path>/src/assets/models/locker.glb"}' <absolute path>/art/baku/locker.js
// Game metres, +Z front. The two door origins are the hinge pins.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, pivot, letters, finish } = kit({
  frame: 0x17444b, teal: 0x288887, edge: 0x4db4a2, dark: 0x102730,
  chrome: 0xb1c6c0, cream: 0xffedc1, amber: 0xffa132, red: 0xd55028,
});
const shell = (mat, ...args) => box('cabinet', mat, ...args);
shell('dark', .81, .092, .45, 0, .046, -.012, .009);
shell('frame', .9, .065, .53, 0, .107, -.01, .009);
shell('frame', .9, .064, .53, 0, 1.618, -.01, .011);
shell('edge', .87, .012, .015, 0, 1.62, .256, .003);
shell('dark', .84, 1.46, .026, 0, .865, -.245);
for (const y of [.415, 1.214]) {
  shell('teal', .83, .03, .42, 0, y, -.014, .004);
  shell('chrome', .82, .023, .01, 0, y, .2);
}
shell('frame', .022, 1.44, .4, 0, .86, -.03);
for (const s of [-1, 1]) {
  const x = .21 * s, door = s < 0 ? 'door_neg' : 'door_pos';
  shell('frame', .044, 1.47, .49, .422*s, .86, -.016, .007);
  shell('teal', .014, 1.32, .355, .443*s, .86, -.024, .006);
  for (const z of [-.12, .07]) shell('frame', .014, 1.19, .029, .443*s, .86, z, .006);
  pivot(door, .417*s, 0, .22);
  box(door, 'teal', .406, 1.425, .035, x, .86, .219, .008);
  box(door, 'frame', .332, .713, .012, x, .76, .238, .005);
  box(door, 'teal', .31, .69, .01, x, .76, .246, .004);
  for (const y of [.26, .85, 1.46]) turned(door, 'chrome', 'y', [.417*s, y, .22], [[-.047,.015],[.047,.015]], 8);
  for (const [y, h, mat] of [[1.21,.075,'amber'],[1.148,.025,'red'],[1.269,.021,'cream']])
    box(door, mat, .397, h, .009, x, y, .239);
  for (const start of [.20, 1.335]) for (let i=0;i<4;i++) {
    const y = start + .041*i;
    box(door, 'dark', .26, .022, .012, x, y, .239, .004);
    box(door, 'edge', .27, .014, .024, x, y+.012, .244, .003, .35);
  }
  const grip = s*.08;
  box(door, 'dark', .065, .25, .012, grip, .841, .254, .005);
  for (const y of [.79,.93]) box(door, 'chrome', .025,.023,.026,grip,y,.262,.004);
  box(door,'chrome',.025,.16,.017,grip,.86,.266,.005);
  turned(door,'amber','z',[grip,.747,.26],[[0,.014],[.01,.014]],10);
  box(door,'dark',.17,.1,.012,x,.997,.253,.004);
  if (s < 0) letters(door,'cream','86',.062,(u,v)=>[x-.04+u,.966+v,.264],[0,0,1]);
  else for (const y of [.98,1.01]) box(door,'cream',.12,.012,.008,x,y,.26);
}
const result = await ba.asset.export(await finish(params.out));
return { gltf: result.gltf, warnings: result.warnings, bytes: result.bytes };
