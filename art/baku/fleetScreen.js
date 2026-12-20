// Fleet dispatch console, +Z front. Export to src/assets/models/fleetScreen.glb.
import { kit } from './kit.js';
await ba.session.reset({});
const { box, turned, letters, finish } = kit({
  shell:0xc8bda1, ivory:0xffe8ad, vent:0x43394a, rubber:0x171726,
  green:0x063938, mint:0x62ebbf, amber:0xf5a132, red:0xc03930, steel:0x778593,
});
const part = (mat,...args) => box('dispatch',mat,...args);
part('rubber',1.22,.08,.74,0,.04,0,.015);
part('vent',1.11,.72,.6,0,.44,-.05,.018);
part('steel',1.04,.62,.034,0,.45,.26,.013);
for(let i=0;i<7;i++)part('rubber',.66,.022,.022,0,.32+.045*i,.285);
part('amber',1.14,.055,.64,0,.8,-.05,.008);
part('shell',1.36,.16,.97,0,.91,.05,.026);
part('rubber',1.19,.055,.54,0,1.017,-.17,.013);
part('shell',1.3,.93,.58,0,1.51,-.17,.045);
part('vent',1.01,.82,.057,-.102,1.51,.135,.023);
part('rubber',.94,.75,.036,-.102,1.51,.174,.014);
part('green',.895,.683,.017,-.102,1.51,.196,.008);
for(let i=0;i<2;i++)turned('dispatch','rubber','z',[.51,1.72-i*.17,.12],[[0,.067],[.065,.065],[.076,.048]],14);
for(let i=0;i<5;i++)part('vent',.135,.015,.014,.51,1.217+.031*i,.127);
part('red',.147,.06,.017,.51,1.864,.126);
for(let i=0;i<3;i++)for(let j=0;j<12;j++)
  part(j===11?'amber':i===0?'vent':'ivory',.064,.034,.062,-.51+.074*j,1.005,.269+i*.075,.005);
for(let i=0;i<2;i++)part(i?'red':'mint',.107,.044,.077,.494,1.01,.302+i*.113,.006);
const result=await ba.asset.export(await finish(params.out));
return {bytes:result.bytes,warnings:result.warnings};
