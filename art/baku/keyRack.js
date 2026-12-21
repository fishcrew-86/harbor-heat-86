// ba --session rack script --params '{"out":"<absolute path>/src/assets/models/keyRack.glb"}' art/baku/keyRack.js
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, letters, finish } = kit({
  enamel: 0xb33829, rim: 0xf06c36, back: 0x173641, steel: 0x869fa3,
  paper: 0xffe7ae, dark: 0x151e2c, amber: 0xffb92b, blue: 0x41c6cd,
});
const frame = (...args) => box('valet', ...args);
frame('dark', .92, .075, .52, 0,.0375,0,.015);
frame('enamel', .74,.75,.35, 0,.45,-.04,.018);
frame('back', .66,.56,.02, 0,.45,.14,.008);
for (const y of [.29,.45,.61]) frame('steel',.49,.028,.025,0,y,.16,.005);
frame('rim', .91,.065,.5,0,.84,0,.012);
frame('enamel',.86,.86,.19,0,1.3,-.09,.025);
frame('back',.78,.66,.02,0,1.25,.015,.01);
frame('dark',.83,.118,.045,0,1.646,.02,.008);
letters('valet','paper','86',.083,(u,v)=>[u-.06,1.604+v,.047],[0,0,1]);
for (const side of [-1,1]) {
  for (let j=0;j<3;j++) frame(j===0?'amber':'rim',.21,.01,.006,side*.236,1.62+j*.026,.047);
}
for (let i=0;i<8;i++) {
  const x=(i%4-1.5)*.187, y=i<4?1.455:1.14;
  frame('paper',.12,.037,.012,x,y+.059,.033);
  turned('valet','steel','z',[x,y,.03],[[0,.012],[.07,.012],[.07,.02],[.081,.02]],10);
  if(i>1) continue;
  const tag=i===0?'sedan':'truck';
  box(tag,i?'amber':'blue',.077,.102,.025,x,y-.065,.078,.009);
  box(tag,'paper',.046,.021,.008,x,y-.065,.094);
  box(tag,'steel',.023,.092,.014,x,y-.16,.076,.002);
  for(const dy of [.15,.184])box(tag,'steel',.023,.015,.014,x+.015,y-dy,.076);
}
const result=await ba.asset.export(await finish(params.out));
return { bytes:result.bytes, warnings:result.warnings };
