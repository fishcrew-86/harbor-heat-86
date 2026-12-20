// ba --session rod script art/baku/rod.js --params '{"out":"<absolute path>/src/assets/models/rod.glb"}'
// Cork grip centred on the right hand. Blank runs along +Z.
import { kit } from './kit.js';
await ba.session.reset({});
const { turned, box, finish } = kit({
  cork: 0xe8af65, teal: 0x147278, metal: 0xc3ded6, gold: 0xffae24, ink: 0x112135, red: 0xff5535,
});
const shaft = (paint, a, b, radius, tip = radius) =>
  turned('rod', paint, 'z', [0,0,0], [[a,radius],[b,tip]], 10);
shaft('cork', -.32, .24, .033);
shaft('ink', -.35, -.32, .037);
shaft('teal', .24, 2.08, .027, .009);
shaft('red', 2.08, 2.22, .012);
for (const z of [-.29,.2,.26,.7,1.3,1.86]) shaft('gold',z,z+.038,.036-.011*z);
for (const z of [.7,1.3,1.86,2.18]) {
  box('rod','metal',.01,.045,.012,0,-.022,z);
  turned('rod','ink','z',[0,-.05,z],[[0,.023],[.012,.023],[.012,.014],[0,.014]],8);
}
box('rod','metal',.03,.11,.032,0,-.055,.135);
turned('rod','teal','x',[0,-.126,.135],[[-.062,.081],[.062,.081]],12);
turned('rod','gold','x',[0,-.126,.135],[[-.066,.059],[.066,.059]],12);
box('rod','metal',.015,.1,.016,.073,-.08,.135);
turned('rod','ink','x',[0,-.03,.135],[[.073,.018],[.13,.018]],8);
const result = await ba.asset.export(await finish(params.out));
return { warnings: result.warnings, bytes: result.bytes };
