// ba script --params '{"out":"/absolute/path/parcel.glb"}' /absolute/path/art/baku/parcel.js
import { kit } from './kit.js';
await ba.session.reset({});
const { box, finish } = kit({
  paper: 0xb47846, top: 0xd99954, tape: 0xffbf39, ink: 0x203443, label: 0xffedbc, teal: 0x2bc9ab,
});
const part = (...args) => box('parcel', ...args);
part('paper',.85,.51,.58,0,.255,0,.018);
part('top',.856,.065,.586,0,.5,0,.009);
for (const x of [-.32,.32]) part('tape',.065,.54,.596,x,.27,0,.006);
part('ink',.862,.08,.601,0,.21,0,.006);
part('teal',.22,.21,.006,.09,.316,.303);
part('ink',.118,.036,.008,.09,.316,.307);
part('ink',.036,.118,.008,.09,.316,.307);
part('label',.26,.01,.17,-.073,.536,-.044);
for (let i=0;i<10;i++) part('ink',.009+(i%3)*.003,.005,.09,-.175+i*.022,.543,-.05);
const result = await ba.asset.export(await finish(params.out));
return { gltf: result.gltf, warnings: result.warnings };
