// Set params.model to one of loanShark, and params.out to the output GLB.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, letters, loft, finish } = kit({
  skin:0xcb865a, hair:0x302024, lens:0x382138, sand:0xc49264, wood:0x65382f, metal:0x657480, black:0x181a27, dark:0x343446, cream:0xe9dec0, grey:0xada992,
  orange:0xf28b26, red:0xcd3834, teal:0x207477, screen:0x073436, mint:0x69ffbc,
  blue:0x498bb5, gold:0xffcf57, rust:0x984530, white:0xfaf4de, wine:0x852d48, aqua:0x36bdb8,
});
const b = (mat,...args) => box('frame',mat,...args);
const disc = (mat,axis,x,y,z,r,l,n=12) =>
  turned('frame',mat,axis,[x,y,z],[[-l/2,r],[l/2,r]],n);

// The character and chair sit behind the counter, facing the customer at +Z.
// The counter is 0.81 m high. All dimensions are in metres.
const sides = [-1,1];
const piece = (m,...args) => box('broker',m,...args);
const taper = (m,rings,n=12) => loft('broker',m,rings.map(([y,w,d,z,x=0]) =>
  Array.from({length:n},(_,i)=>{
    const a=2*Math.PI*i/n;
    return [x+w*Math.sin(a),y,z+d*Math.cos(a)];
  })));
const bar = (m,a,c,w,t,flat=[0,0,1])=>rod('broker',m,a,c,w,t,flat,.005);
const button = (m,x,y,z,r,d) => turned('broker',m,'z',[x,y,z],[[-d/2,r],[d/2,r]],10);
// Upholstered chair and brass feet.
b('wine',.576,.117,.546,0,.412,-.42,.039);
b('wine',.59,.835,.113,0,.825,-.685,.042,-.055);
for(const x of [-.236,.236]) for(const z of [-.63,-.21]) {
  b('wood',.059,.355,.058,x,.19,z,.005);
  b('gold',.065,.04,.062,x,.02,z);
}
// Trouser creases and loafers under the desk.
for(const s of sides) {
  const x=s*.14;
  piece('black',.134,.087,.277,x,.048,.152,.029);
  piece('rust',.132,.024,.045,x,.091,.181);
  bar('dark',[x,.08,.076],[x,.514,.008],.153,.151);
  piece('dark',.201,.178,.565,x,.548,-.199,.061);
}
// Double-breasted jacket, contrasting shirt and open lapels.
taper('sand',[[.53,.226,.156,-.416],[.71,.247,.168,-.404],[.971,.275,.166,-.377],[1.074,.286,.124,-.38],[1.127,.138,.104,-.393]]);
taper('wine',[[.82,.036,.053,-.273],[1.024,.114,.095,-.294],[1.108,.098,.082,-.354]]);
taper('skin',[[1.052,.073,.077,-.346],[1.194,.079,.078,-.323]]);
for(const s of sides) {
  bar('cream',[.023*s,.863,-.208],[.151*s,1.086,-.261],.034,.069);
  bar('cream',[.153*s,1.083,-.271],[.089*s,1.109,-.283],.038,.065);
  for(const y of [.73,.806]) button('gold',s*.073,y,-.231,.015,.026);
  // Bent elbow, cuff and folded fingers resting on the ledger.
  bar('sand',[s*.234,1.036,-.368],[s*.333,.86,-.156],.154,.151);
  bar('sand',[s*.333,.867,-.188],[s*.164,.875,.086],.127,.139,[1,0,0]);
  bar('white',[s*.179,.877,.069],[s*.147,.871,.115],.122,.101,[1,0,0]);
  piece('skin',.105,.064,.133,s*.126,.856,.157,.023);
  for(let i=0;i<4;i++) piece('skin',.021,.032,.076,s*(.079+i*.024),.841,.224-.004*i,.009);
  piece('skin',.041,.045,.1,s*.068,.854,.167,.015);
}
piece('gold',.11,.015,.046,.166,.922,.091,.005);
button('gold',-.182,1,-.244,.023,.023);
// Swept-back hair, tinted glasses, squared jaw and moustache.
taper('skin',[[1.125,.055,.067,-.269],[1.151,.088,.091,-.286],[1.223,.116,.118,-.301],[1.314,.123,.131,-.313],[1.385,.105,.115,-.321],[1.42,.071,.087,-.328]]);
taper('hair',[[1.332,.127,.137,-.315],[1.395,.127,.141,-.315],[1.436,.099,.116,-.36],[1.449,.06,.099,-.38]]);
piece('hair',.204,.144,.104,0,1.3,-.402,.027);
for (const s of sides) {
  piece('skin',.039,.078,.044,s*.115,1.247,-.323,.016);
  piece('grey',.025,.066,.065,s*.114,1.315,-.294,.007);
  piece('gold',.1,.067,.018,s*.057,1.275,-.188,.009);
  piece('lens',.088,.056,.018,s*.057,1.275,-.18,.008);
  piece('gold',.012,.011,.141,s*.11,1.29,-.255);
  bar('hair',[s*.026,1.312,-.179],[s*.087,1.327,-.216],.014,.014);
  bar('hair',[0,1.209,-.176],[s*.06,1.193,-.197],.016,.021);
}
piece('gold',.025,.012,.018,0,1.285,-.178);
piece('skin',.033,.062,.055,0,1.247,-.182,.009);
piece('rust',.062,.009,.018,0,1.175,-.191);
// Walnut counter with brass trim and a green writing pad.
for(const s of sides) {
  b('wood',.39,.75,.606,s*.648,.375,.273,.017);
  b('dark',.405,.082,.613,s*.648,.043,.273);
  b('rust',.31,.587,.032,s*.648,.405,.583,.014);
}
b('wood',.944,.576,.054,0,.46,.511);
for(let i=-6;i<=6;i++) b('rust',.032,.51,.026,i*.067,.459,.543);
b('wood',1.82,.078,.76,0,.771,.281,.014);
b('gold',1.815,.017,.014,0,.776,.66);
b('screen',.872,.009,.482,0,.815,.269);
for(const s of sides) {
  b('cream',.231,.017,.279,.121*s,.826,.229,.004);
  for(let i=0;i<6;i++) b('grey',.154,.004,.006,.129*s,.837,.29+.016*i);
}
b('gold',.012,.013,.165,-.312,.825,.294);
// Green shade, brass stem and pull chain.
disc('gold','y',-.653,.832,.357,.115,.04,16);
disc('gold','y',-.653,1.018,.357,.016,.364);
disc('teal','x',-.653,1.181,.389,.093,.306,12);
b('cream',.289,.028,.177,-.653,1.126,.389,.01);
disc('gold','y',-.527,1.045,.425,.006,.17,6);
disc('gold','y',-.527,.963,.425,.012,.023,8);
// Push-button telephone, curled receiver and bound cash.
b('red',.289,.084,.218,.618,.858,.24,.02);
b('wine',.335,.048,.072,.618,.968,.191,.017);
for(const s of sides) b('wine',.068,.076,.087,.618+s*.132,.934,.191,.018);
for(let i=-1;i<=1;i++) for(let j=0;j<4;j++) b('cream',.023,.017,.019,.62+i*.033,.901,.249+j*.025);
for(const [x,y] of [[.493,.836],[.695,.836],[.54,.883]]) {
  b('teal',.164,.046,.081,x,y,.505,.003);
  b('cream',.037,.052,.084,x,y,.505);
}
b('black',.314,.094,.049,0,.86,.593,.006);
b('gold',.299,.079,.012,0,.861,.622);
letters('frame','black','HH86',.056,(u,v)=>[u-.08,.833+v,.632],[0,0,1]);
await ba.asset.export(await finish(params.out));
