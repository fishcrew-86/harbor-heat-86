// Set params.model to one of couch crtTV jukebox arcade, and params.out to the output GLB.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, path, letters, finish } = kit({
  metal:0x657480, black:0x181a27, dark:0x343446, cream:0xe9dec0, grey:0xada992,
  orange:0xf28b26, red:0xcd3834, teal:0x207477, screen:0x073436, mint:0x69ffbc,
  blue:0x498bb5, gold:0xffcf57, rust:0x984530, white:0xfaf4de, wine:0x852d48, aqua:0x36bdb8,
});
const b = (mat,...args) => box('frame',mat,...args);
const disc = (mat,axis,x,y,z,r,l,n=12) =>
  turned('frame',mat,axis,[x,y,z],[[-l/2,r],[l/2,r]],n);

const sides = [-1, 1];
if (params.model === 'couch') {
  // Corduroy rolls, separate seat pads and button-tufted backs.
  for (const x of [-.91,.91]) for (const z of [-.32,.32]) b('rust',.12,.14,.12,x,.07,z,.014);
  b('wine',2.08,.24,.86,0,.23,0,.047);
  b('rust',2.06,.044,.87,0,.145,0);
  for (const x of [-.59,0,.59]) {
    b('orange',.584,.185,.67,x,.389,.1,.042);
    b('orange',.584,.565,.235,x,.634,-.295,.055,-.14);
    for (const dx of [-.125,.125]) disc('rust','z',x+dx,.69,-.177,.022,.022);
  }
  for (const s of sides) {
    b('wine',.18,.46,.88,s*.983,.433,0,.044);
    b('rust',.226,.155,.904,s*.984,.64,0,.047);
  }
} else if (params.model === 'crtTV') {
  // Walnut cart, tape deck and rabbit ears.
  for (const s of sides) {
    b('rust',.069,.48,.51,s*.406,.24,0);
    rod('frame','metal',[s*.04,1.145,-.15],[s*.33,1.49,-.15],.012);
    disc('black','z',s*.33,1.49,-.15,.018,.025);
  }
  for (const y of [.12,.47]) b('rust',.95,.067,.57,0,y,0,.01);
  b('black',.592,.124,.31,0,.224,.115,.01);
  b('metal',.31,.027,.016,-.084,.24,.275);
  b('mint',.083,.028,.016,.19,.237,.275);
  b('rust',.9,.626,.51,0,.815,0,.036);
  b('dark',.855,.574,.042,0,.817,.257,.019);
  b('grey',.64,.523,.06,-.086,.819,.271,.033);
  b('screen',.585,.478,.057,-.086,.819,.295,.027);
  ['cream','gold','aqua','teal','wine','red','blue'].forEach((m,i)=>b(m,.076,.305,.01,-.32+.078*i,.867,.326));
  for (const y of [.875,1.019]) {
    disc('grey','z',.329,y,.295,.057,.041);
    b('black',.017,.085,.012,.329,y,.321);
  }
  for (let i=0;i<7;i++) b('black',.124,.014,.016,.33,.589+i*.029,.281);
  b('black',.22,.05,.14,0,1.149,-.15,.021);
} else if (params.model === 'jukebox') {
  // Arched light tubes and a diamond grille.
  b('wine',.83,1.066,.545,0,.553,0,.039);
  disc('wine','z',0,1.05,0,.416,.535,24);
  b('black',.87,.085,.592,0,.0425,0,.015);
  b('dark',.59,.887,.04,0,.555,.284);
  disc('black','z',0,1.062,.28,.303,.049,24);
  for (const [r,mat] of [[.375,'gold'],[.313,'aqua']]) {
    const pts = [[r,.09,.302]];
    for(let i=0;i<=16;i++) pts.push([r*Math.cos(i*Math.PI/16),1.05+r*Math.sin(i*Math.PI/16),.302]);
    pts.push([-r,.09,.302]);
    path('frame',mat,pts,.044,.044,[0,0,1]);
  }
  disc('rust','z',0,1.058,.313,.206,.032,20);
  disc('black','z',0,1.058,.335,.178,.017,20);
  disc('gold','z',0,1.058,.351,.064,.021);
  b('cream',.575,.187,.093,0,.831,.34,.017);
  for(let i=0;i<10;i++) b(i%2?'red':'black',.039,.069,.023,-.226+i*.05,.816,.395);
  for(const s of sides) for(let i=-2;i<=2;i++){
    const d=i*.102, h=.248-Math.abs(d);
    rod('frame','gold',[d-h,.419-s*h,.322],[d+h,.419+s*h,.322],.013,.014);
  }
} else if (params.model === 'arcade') {
  b('black',.72,1.81,.634,0,.905,-.082,.022);
  for(const s of sides) {
    b('teal',.05,1.82,.707,.37*s,.91,-.059,.014);
    b('aqua',.038,1.73,.022,.37*s,.911,.295);
    for(let i=0;i<3;i++) b(['gold','orange','red'][i],.018,.07,.64,.399*s,1.11+i*.089,-.06,0,-.29);
  }
  b('wine',.713,.219,.179,0,1.698,.312,.019);
  letters('frame','gold','HH86',.117,(u,v)=>[u-.166,v+1.644,.407],[0,0,1]);
  b('screen',.554,.439,.044,0,1.327,.245,.02,-.11);
  for(let i=0;i<5;i++) for(let j=0;j<3;j++) b(['orange','gold','mint'][j],.059,.031,.017,-.166+i*.083,1.32+j*.06,.282);
  b('white',.108,.015,.012,0,1.168,.296);
  b('white',.018,.018,.014,.066,1.212,.295);
  b('teal',.75,.131,.298,0,.98,.342,.021);
  disc('metal','y',-.18,1.09,.39,.014,.103);
  disc('red','y',-.18,1.145,.39,.039,.051);
  for(let i=0;i<3;i++) disc(i===0?'gold':'red','y',.063+i*.069,1.06,.407,.029,.027);
  b('dark',.292,.42,.038,0,.566,.25,.02);
  for(const s of sides) b('orange',.055,.088,.013,.063*s,.673,.275);
} else throw Error('Unknown furnishing');
await ba.asset.export(await finish(params.out));
