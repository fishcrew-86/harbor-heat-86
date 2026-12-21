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

// Compressor case, rubber feet and carry rails. Envelope 580 x 740 x 460 mm.
for (const x of [-.21,.21]) for (const z of [-.15,.15])
  b('black',.094,.054,.084,x,.027,z,.008);
b('teal',.54,.618,.384,0,.355,0,.023);
b('black',.56,.044,.41,0,.062,0,.008);
b('cream',.57,.058,.437,0,.67,0,.009);
b('mint',.554,.02,.41,0,.626,0,.004);
for (const s of [-1,1]) {
  b('dark',.029,.526,.422,.259*s,.35,0,.005);
  b('orange',.034,.032,.424,.259*s,.574,0);
  for(let i=0;i<10;i++) b('black',.021,.016,.296,.274*s,.134+i*.041,0,.003);
  b('black',.043,.04,.322,.241*s,.72,0,.007);
  for(let j=0;j<7;j++) b('metal',.02,.01,.36,s*(.027+j*.026),.703,0);
}
b('dark',.103,.518,.025,.181,.344,.195,.008);
letters('frame','cream','86',.051,(u,v)=>[.147+u,.513+v,.212],[0,0,1]);
disc('cream','z',.18,.431,.212,.041,.014);
rod('frame','red',[.18,.431,.222],[.195,.452,.222],.006,.006);
for(let i=0;i<3;i++) disc(i===0?'mint':'orange','z',.18,.337-i*.049,.212,.014,.022);
for(let i=0;i<4;i++) b('black',.064,.01,.015,.18,.108+i*.023,.209);
for (const [group,y] of [['upper',.482],['lower',.215]]) {
  const x=-.064;
  pivot(group,x,y,.207);
  disc('cream','z',x,y,.192,.132,.02,20);
  disc('black','z',x,y,.199,.12,.012,20);
  for(let i=0;i<5;i++) {
    const a=i*2*Math.PI/5;
    const pt=(r,t)=>[x+Math.cos(a+t)*r,y+Math.sin(a+t)*r,.211];
    rod(group,i===0?'gold':'blue',pt(.021,0),pt(.099,.36),.008,.058,[0,0,1],.003);
  }
  turned(group,'metal','z',[x,y,.216],[[-.008,.032],[.006,.027]],12);
  for(let j=-2;j<=2;j++){
    const r=Math.sqrt(.115**2-(j*.041)**2);
    b('metal',r*2,.006,.006,x,y+j*.041,.226);
  }
}
b('dark',.431,.44,.024,0,.34,-.195,.008);
for(let i=0;i<11;i++) b('metal',.383,.014,.017,0,.16+i*.036,-.21);
await ba.asset.export(await finish(params.out));
