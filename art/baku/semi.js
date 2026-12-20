// Set params.model to one of cabOver boxTrailer, and params.out to the output GLB.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, rod, letters, pivot, finish } = kit({
  metal:0x657480, black:0x181a27, dark:0x343446, cream:0xe9dec0, grey:0xada992,
  orange:0xf28b26, red:0xcd3834, teal:0x207477, screen:0x073436, mint:0x69ffbc,
  blue:0x498bb5, gold:0xffcf57, rust:0x984530, white:0xfaf4de, wine:0x852d48, aqua:0x36bdb8,
});
const b = (mat,...args) => box('frame',mat,...args);
const disc = (mat,axis,x,y,z,r,l,n=12) =>
  turned('frame',mat,axis,[x,y,z],[[-l/2,r],[l/2,r]],n);

// Both origins are directly below the kingpin, so yaw the trailer about Y there.
// Wheels pivot on local X. Translate landingGear by -0.48 m when parked.
const sides = [-1,1];
function axle(z, dual=true) {
  disc('dark','x',0,.48,z,.104,1.94);
  for (const s of sides) {
    const name = 'wheel_'+(s<0?'L':'R')+'_'+Math.round(100*z);
    const x = s*(dual?.91:1.008);
    pivot(name,x,.48,z);
    const wheel = (mat,offset,profile) => turned(name,mat,'x',[x+s*offset,.48,z],profile,16);
    for(const dx of dual?[-.141,.141]:[0]) {
      const r=.48/Math.cos(Math.PI/16);
      wheel('black',dx,[[-.13,.441],[-.102,r],[.102,r],[.13,.441]]);
    }
    const side=dual?.271:.13;
    wheel('metal',side,[[-.02,.30],[.02,.30]]);
    wheel('dark',side+.018,[[-.012,.225],[.012,.225]]);
    wheel('grey',side+.047,[[-.018,.113],[.018,.113]]);
    for(let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      turned(name,'cream','x',[x+s*(side+.04),.48+.166*Math.cos(a),z+.166*Math.sin(a)],[[-.018,.022],[.018,.022]],6);
    }
  }
}
if (params.model === 'cabOver') {
  axle(-.58); axle(.58); axle(2.995,false);
  b('dark',1.34,.29,5.23,0,.87,1.35);
  disc('black','y',0,1.078,0,.448,.144,16);
  b('red',2.34,1.98,2.04,0,2.034,2.93,.082);
  b('wine',2.36,.22,2,0,1.17,2.93,.028);
  b('cream',2.39,.105,2.092,0,3.046,2.93,.045);
  for(const [y,m] of [[1.68,'gold'],[1.81,'cream']]) b(m,2.354,.115,2.055,0,y,2.93);
  for(const s of sides) {
    // Split windscreen, windshield wipers, door glass and mirrors.
    b('black',1.09,.789,.057,.554*s,2.445,3.949,.025);
    b('screen',1.02,.708,.042,.554*s,2.445,3.979,.019);
    rod('frame','metal',[.95*s,2.13,4.011],[.36*s,2.285,4.011],.022,.023);
    b('black',.039,.775,1.341,1.173*s,2.443,3.149,.019);
    b('screen',.024,.69,1.248,1.197*s,2.443,3.149);
    b('metal',.04,.071,.263,1.19*s,1.958,2.591);
    for(const y of [2.14,2.68]) b('metal',.286,.031,.048,1.302*s,y,3.593);
    b('black',.088,.48,.208,1.424*s,2.412,3.596,.032);
    b('grey',.079,.412,.024,1.424*s,2.412,3.486);
    // Chrome stacks, fuel tanks, steps and mudflaps.
    disc('metal','y',.968*s,2.33,1.658,.081,2.38);
    disc('grey','y',.968*s,1.93,1.658,.124,1.24);
    disc('black','y',.968*s,3.524,1.658,.065,.015);
    disc('metal','z',.919*s,.659,1.736,.308,1.17);
    for(const z of [1.31,2.15]) disc('dark','z',.919*s,.659,z,.313,.065);
    for(const y of [.459,.762]) b('metal',.225,.065,.73,1.21*s,y,1.753,.012);
    b('black',.59,.62,.043,.906*s,.504,-1.11);
    b('dark',.552,.306,.087,.85*s,1.246,3.97,.025);
    for(const dx of [-.119,.119]) b('white',.194,.147,.043,.85*s+dx,1.237,4.026,.015);
    b('orange',.31,.068,.03,.85*s,1.461,3.97);
    b('red',.255,.107,.037,.458*s,.887,-1.286);
  }
  b('metal',2.436,.287,.257,0,.82,4.012,.036);
  b('black',1.143,.931,.135,0,1.511,3.99,.033);
  for(let i=0;i<9;i++) b('grey',1.1,.032,.04,0,1.135+i*.091,4.062);
  b('wine',.28,.142,.051,0,1.604,4.09);
  letters('frame','cream','86',.092,(u,v)=>[u-.062,1.558+v,4.12],[0,0,1]);
  for(let i=-2;i<=2;i++) b('orange',.116,.065,.156,i*.439,3.124,3.813,.016);
} else if (params.model === 'boxTrailer') {
  axle(-7.05); axle(-8.235);
  b('dark',1.31,.287,3.49,0,.936,-7.531);
  b('metal',2.416,.163,10.74,0,1.2315,-4.31);
  disc('metal','y',0,1.089,0,.056,.16);
  b('cream',2.377,2.47,10.673,0,2.535,-4.31,.029);
  b('metal',2.426,.09,10.76,0,3.798,-4.31);
  pivot('landingGear',0,1.15,-2.01);
  for (const s of sides) {
    // Telescoping sleeve keeps the deployed legs attached below the floor.
    b('black',.19,.583,.193,s*.879,.864,-2.01);
    box('landingGear','dark',.143,.66,.151,s*.879,.831,-2.01);
    box('landingGear','metal',.31,.05,.326,s*.879,.505,-2.01);
    for(let i=0;i<23;i++) b('grey',.022,2.35,.041,1.196*s,2.529,.86-i*.472);
    for(const [y,m,h] of [[2.15,'teal',.51],[1.806,'orange',.11],[1.627,'red',.166]])
      b(m,.023,h,10.614,s*1.217,y,-4.31);
    letters('frame','cream','HH86',.359,(u,v)=>[1.236*s,1.972+v,-4.11-s*u],[s,0,0]);
    for(let i=0;i<8;i++) b('gold',.03,.067,.132,1.218*s,1.227,.827-i*1.463);
    b('grey',1.146,2.32,.041,s*.584,2.546,-9.666);
    b('dark',.044,2.26,.045,s*.442,2.556,-9.704);
    b('metal',.316,.067,.076,s*.551,1.95,-9.739);
    b('dark',.128,.654,.11,s*.92,.838,-9.522);
    b('red',.39,.124,.06,s*.906,1.211,-9.701);
  }
  b('metal',2.34,.153,.188,0,.515,-9.53);
} else throw Error('Unknown truck asset');
await ba.asset.export(await finish(params.out));
