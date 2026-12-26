// ba --session fish script art/baku/fish.js --params '{"dir":"<absolute path>/src/assets/models"}'
// The fish you can catch (#556). One metre from nose to tail tip, nose towards +Z, back up, middle at the origin;
// the game scales each to its caught length. `tail` is its own object, hinged where it meets the body, so it can flap.
import { kit } from './kit.js';

/** Sections run nose to tail: [z, half width, top, bottom, belly line as a share of the height] */
const FISH = {
  mullet: {
    paint: { back: 0x5d7486, side: 0xb9c7cd, belly: 0xeef0ea, fin: 0x8b9aa2, eye: 0x14181c, glint: 0xf2d98a },
    body: [[.5, .012, .012, -.012], [.44, .045, .045, -.04], [.3, .075, .085, -.085], [.08, .085, .1, -.1], [-.14, .068, .082, -.082], [-.3, .034, .046, -.046], [-.36, .02, .036, -.036]],
    tail: [[-.34, .03], [-.5, .15], [-.44, 0], [-.5, -.15], [-.34, -.03]],
    top: [[[.12, .095], [.07, .175], [-.02, .09]], [[-.12, .08], [-.17, .145], [-.23, .065]]],
    under: [[[-.12, -.08], [-.17, -.14], [-.24, -.06]]], side: [.2, -.03, .13], eye: [.4, .02, .017],
  },
  bass: {
    paint: { back: 0x3c4f46, side: 0xc3c8b6, belly: 0xf1efe2, fin: 0x596858, eye: 0x12161a, glint: 0xe0b040, stripe: 0x2c3833 },
    body: [[.5, .014, .0, -.03], [.43, .045, .055, -.06], [.28, .078, .115, -.115], [.06, .088, .135, -.13], [-.16, .066, .1, -.1], [-.3, .034, .055, -.055], [-.36, .02, .042, -.042]],
    tail: [[-.34, .036], [-.5, .15], [-.455, 0], [-.5, -.15], [-.34, -.036]],
    top: [[[.16, .125], [.12, .215], [.02, .2], [-.04, .12]], [[-.07, .115], [-.11, .19], [-.22, .08]]],
    under: [[[-.1, -.11], [-.15, -.18], [-.22, -.08]], [[.17, -.125], [.1, -.19], [.07, -.125]]], side: [.22, -.03, .13], eye: [.4, .02, .019], stripes: [-.55, -.25, .05, .35, .65],
  },
  catfish: {
    paint: { back: 0x3b3f45, side: 0x6b6f70, belly: 0xcfc8b4, fin: 0x43474b, eye: 0x101215, glint: 0xb9a45a, whisker: 0x26292d },
    body: [[.5, .06, .015, -.03], [.46, .1, .045, -.055], [.34, .115, .085, -.085], [.14, .095, .1, -.11], [-.1, .06, .075, -.08], [-.3, .028, .048, -.045], [-.37, .016, .036, -.034]],
    tail: [[-.35, .032], [-.49, .13], [-.46, 0], [-.49, -.13], [-.35, -.032]],
    top: [[[.2, .09], [.16, .19], [.09, .09]], [[-.18, .06], [-.24, .095], [-.27, .05]]],
    under: [[[.0, -.09], [-.08, -.145], [-.26, -.12], [-.29, -.045]]], side: [.27, -.05, .16], eye: [.4, .05, .013], whiskers: true,
  },
  butterfly: {
    paint: { back: 0xf6c51f, side: 0xffdc3c, belly: 0xfff0a0, fin: 0xf09a18, eye: 0x101010, glint: 0xffffff, stripe: 0x17181c },
    body: [[.5, .01, -.012, -.035], [.4, .024, .015, -.06], [.28, .05, .15, -.17], [.1, .062, .27, -.27], [-.12, .052, .27, -.27], [-.28, .028, .13, -.13], [-.35, .014, .055, -.055]],
    tail: [[-.33, .05], [-.5, .13], [-.485, 0], [-.5, -.13], [-.33, -.05]],
    top: [[[.16, .24], [.04, .37], [-.18, .37], [-.29, .13]]], under: [[[.04, -.265], [-.06, -.36], [-.2, -.35], [-.29, -.13]]],
    side: [.16, -.05, .12], eye: [.31, .045, .02], bands: [[.345, .275], [-.2, -.265]],
  },
};
const sizes = {};
for (const [name, f] of Object.entries(FISH)) {
  await ba.session.reset({});
  const { loft, mesh, turned, rod, body, pivot, finish } = kit(f.paint);
  // eight-sided skin in three tones: back, flank, belly
  const ring = ([, w, t, b]) => { const h = t - b, m = b + h * .5; return [[0, t], [w * .72, m + h * .33], [w, m + h * .04], [w * .72, m - h * .33], [0, b], [-w * .72, m - h * .33], [-w, m + h * .04], [-w * .72, m + h * .33]]; };
  const sections = f.body.map((s) => ({ z: s[0], ring: ring(s) }));
  const b = body(sections);
  b.skin('body', 'side');
  const ends = [f.body[0][0] - .004, f.body.at(-1)[0] + .004];
  const strip = (paint, edge, from, to, [z0, z1] = ends, lift = .0035) => b.patch('body', paint, edge, 't', [[z0, from, to], [z1, from, to]], lift);
  strip('back', 0, 0, 1);
  strip('belly', 3, 0, 1);
  for (const at of f.stripes ?? []) { // thin lines along the flank
    const [edge, t] = at > 0 ? [1, 1 - at] : [2, -at];
    strip('stripe', edge, Math.max(0, t - .075), Math.min(1, t + .075), [.3, -.33], .0065);
  }
  for (const [z0, z1] of f.bands ?? []) for (const edge of [0, 1, 2, 3]) strip('stripe', edge, 0, 1, [z0, z1], .0065);
  const fin = (group, pts, w = .007) => loft(group, 'fin', [-w, w].map((x) => pts.map(([z, y]) => [x, y, z])));
  for (const p of [...f.top, ...f.under]) fin('body', p.map(([z, y], i) => i === 0 || i === p.length - 1 ? [z, y * .88] : [z, y]));
  pivot('tail', 0, 0, f.tail[0][0]);
  fin('tail', f.tail);
  const at = (z) => { const i = f.body.findIndex((s) => s[0] <= z), [p, q] = [f.body[i - 1], f.body[i]], t = (p[0] - z) / (p[0] - q[0]); return p[1] + (q[1] - p[1]) * t; };
  for (const s of [1, -1]) {
    const [z, y, len] = f.side, x = at(z) * .9;
    loft('body', 'fin', [0, .006].map((o) => [[x * s, y + .025 + o, z], [x * s, y - .025 + o, z - .01], [(x + len * .45) * s, y - .06 + o, z - len], [(x + len * .55) * s, y - .015 + o, z - len * .85]]));
    const [ez, ey, r] = f.eye, ex = at(ez) * .93;
    turned('body', 'glint', 'x', [ex * s, ey, ez], [[-.012, r * 1.5], [s > 0 ? .006 : -.006, r * 1.5]].sort((m, n) => m[0] - n[0]), 10);
    turned('body', 'eye', 'x', [ex * s, ey, ez], [[-.011 * s, r], [.0105 * s, r]].sort((m, n) => m[0] - n[0]), 10);
    if (f.whiskers) for (const [y0, reach, drop] of [[.0, .17, .02], [-.035, .09, .1]]) {
      rod('body', 'whisker', [.06 * s, y0, .475], [(.06 + reach * .6) * s, y0 - drop * .5, .47], .01);
      rod('body', 'whisker', [(.06 + reach * .6) * s, y0 - drop * .5, .47], [(.06 + reach) * s, y0 - drop, .38], .007);
    }
  }
  const r = await ba.asset.export(await finish(`${params.dir}/fish_${name}.glb`));
  sizes[name] = { bytes: r.bytes, warnings: r.warnings };
}
return sizes;
