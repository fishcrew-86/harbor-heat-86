// The Cyber Bench (#24): a clear worktop with a mat for two tools and a tray with two rows of places, one for each part.
// Rebuild: ba --session bench script --params '{"out":"<abs path>/src/assets/models/cyberBench.glb"}' art/baku/cyberBench.js
// The worktop is at y = 0.905. render/cyberBenchRig.ts lays the tools and parts out on it by SPOTS in sim/cyberBench.ts.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, path, letters, pivot, finish } = kit({
  metal:0x657480, black:0x181a27, dark:0x343446, cream:0xe9dec0, grey:0xada992,
  orange:0xf28b26, red:0xcd3834, teal:0x207477, screen:0x073436, mint:0x69ffbc,
  blue:0x498bb5, gold:0xffcf57, rust:0x984530, white:0xfaf4de,
});
const b = (mat,...args) => box('frame',mat,...args);
const disc = (mat,axis,x,y,z,r,l,n=12) =>
  turned('frame',mat,axis,[x,y,z],[[-l/2,r],[l/2,r]],n);

// Steel frame and painted tool chest. Front is +Z.
for (const x of [-.81,.81]) {
  for (const z of [-.31,.31]) {
    b('black',.105,.055,.1,x,.0275,z);
    b('teal',.076,.78,.076,x,.43,z,.005);
  }
  b('teal',.074,.08,.65,x,.14,0);
}
b('dark',1.64,.28,.05,0,.5,-.31);
b('teal',.54,.65,.62,.49,.485,.01,.018);
for (let i=0;i<3;i++) {
  b('metal',.48,.17,.03,.49,.295+i*.19,.33,.007);
  b('black',.21,.032,.035,.49,.34+i*.19,.351);
}
b('black',1.82,.09,.84,0,.84,0,.016);
b('orange',1.8,.018,.014,0,.852,.421);
b('teal',1.8,.022,.82,0,.894,0);
b('dark',1.72,.58,.044,0,1.2,-.39);
b('metal',1.8,.05,.23,0,1.5,-.29,.008);
b('cream',1.54,.02,.045,0,1.464,-.21);
// Shallow green phosphor scope on the back panel, out of the way of the work.
b('cream',.52,.34,.15,-.5,1.215,-.3,.02);
b('dark',.33,.27,.02,-.56,1.22,-.222,.01);
b('screen',.29,.23,.014,-.56,1.22,-.211,.006);
for (let i=0;i<14;i++) {
  const y = j => 1.22+.06*Math.sin(j*.9);
  rod('frame','mint',[-.69+i*.0186,y(i),-.201],[-.69+(i+1)*.0186,y(i+1),-.201],.007,.007);
}
for (let i=0;i<3;i++) disc('black','z',-.315,1.3-i*.08,-.218,.025,.03);
// Hand tools hung on the back panel.
letters('frame','cream','86',.1,(u,v)=>[-.05+u,1.17+v,-.362],[0,0,1]);
for (const [i,mat] of ['orange','red','blue'].entries()) {
  const x=.24+i*.11;
  rod('frame',mat,[x,1.36,-.35],[x,1.25,-.35],.03,.026);
  rod('frame','metal',[x,1.25,-.35],[x,1.09,-.35],.012,.01);
}
for (const x of [.6,.68]) rod('frame','metal',[x,1.08,-.35],[.64,1.24,-.35],.022,.014);
for (const x of [.6,.68]) rod('frame','red',[1.28-x,1.38,-.35],[.64,1.24,-.35],.028,.022);
// Mat for the tools, and the parts tray along the front edge.
b('screen',1.4,.012,.38,0,.911,-.035);
b('mint',1.4,.004,.008,0,.919,.148);
b('dark',1.4,.012,.25,0,.911,.285);
for (const z of [.16,.285,.41]) b('metal',1.4,.03,.01,0,.92,z);
for (let i=0;i<9;i++) b('metal',.01,.03,.125,-.68+i*.17,.92,.2225);
for (let i=0;i<5;i++) b('metal',.01,.03,.125,-.68+i*.34,.92,.3475);
// Soldering iron in its stand.
b('dark',.14,.05,.15,.8,.93,-.16,.011);
rod('frame','orange',[.78,1.0,-.16],[.85,1.17,-.16],.035,.035);
rod('frame','metal',[.78,1.0,-.16],[.74,.935,-.16],.014,.014);
// Scrap bin on the right, one for Precision Parts on the left, and a jar of screws behind that.
for (const [side,mat] of [[1,'teal'],[-1,'blue']]) {
  b(mat,.15,.012,.2,side*.805,.912,.27);
  for (const x of [.733,.877]) b(mat,.01,.09,.2,side*x,.95,.27);
  for (const z of [.175,.365]) b(mat,.15,.09,.01,side*.805,.95,z);
}
disc('gold','y',-.8,.94,.05,.05,.07);
disc('black','y',-.8,.985,.05,.054,.02);
await ba.asset.export(await finish(params.out));
