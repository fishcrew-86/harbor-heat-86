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
// Green phosphor scope, tuning knobs and trace.
b('cream',.69,.51,.41,-.44,1.165,-.127,.041);
b('dark',.51,.415,.038,-.503,1.17,.08,.018);
b('screen',.455,.355,.022,-.503,1.17,.105,.011);
for (let i=0;i<16;i++) {
  const y = j => 1.17+.087*Math.sin(j*.79);
  rod('frame','mint',[-.71+i*.026,y(i),.122],[-.71+(i+1)*.026,y(i+1),.122],.009,.012);
}
for (let i=0;i<3;i++) disc('black','z',-.179,1.32-i*.126,.091,.041,.043);
b('mint',.05,.014,.016,-.18,.976,.085);
b('grey',.6,.042,.174,-.47,.932,.27,.008);
for (let i=0;i<12;i++) for (let j=0;j<3;j++)
  b(i===11?'orange':'cream',.038,.018,.034,-.723+i*.046,.96,.22+j*.047);
// Twin card transports and colour-coded cards.
b('metal',.6,.25,.33,.264,1.033,-.15,.013);
for (const x of [.124,.405]) {
  b('black',.25,.093,.035,x,1.073,.024,.006);
  b(x<.2?'orange':'mint',.18,.012,.119,x,1.064,.085);
  b('dark',.026,.006,.09,x-.04,1.074,.091);
  disc('gold','z',x,.973,.024,.018,.018);
}
letters('frame','cream','86',.079,(u,v)=>[.206+u,1.273+v,-.36],[0,0,1]);
// Repair mat, populated board and iron in a cradle.
b('screen',.41,.016,.19,.235,.915,.274);
for (let i=0;i<4;i++) {
  b('black',.048,.02,.09,.112+i*.08,.933,.267);
  b('gold',.042,.014,.032,.112+i*.08,.929,.348);
}
b('dark',.21,.085,.21,.721,.952,.11,.011);
rod('frame','orange',[.682,1.03,.109],[.792,1.23,.11],.047,.05);
rod('frame','metal',[.682,1.03,.109],[.631,.946,.11],.016,.016);
path('frame','black',[[.792,1.23,.11],[.85,1.28,-.03],[.86,.97,-.24],[.56,.94,-.21]],.018,.018,[0,1,0]);
await ba.asset.export(await finish(params.out));
