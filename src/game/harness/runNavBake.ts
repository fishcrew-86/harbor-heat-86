import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HARBOR_CITY as city } from '../data/harborCity';
import { pedestrianCrossings } from '../data/streetLayout';
import { cell, centre, step } from '../sim/pedestrianNav';
import { bakeNav, navFile, navHash } from './bakeNav';
import { navCoverage } from './navCoverage';

// public/pedestrians.json is generated, not committed (#278):
//   (no flag)   bake, validate and draw agent-captures/nav.svg
//   --check     bake and validate (verify:spatial)
//   --if-stale  do nothing when the file matches the current map and bake code (dev, build, look, scenarios)
const ifStale = process.argv.includes('--if-stale');
const saved = (() => {
  try {
    return readFileSync(navFile, 'utf8');
  } catch {
    return '';
  }
})();
if (ifStale && saved) {
  try {
    if (JSON.parse(saved).hash === navHash(city)) process.exit(0);
  } catch {
    /* damaged file: bake it again */
  }
}

const data = bakeNav(city);
const bytes = JSON.stringify(data);
if (saved !== bytes) {
  // Write beside it and rename, so a build or test running at the same time never reads half a file
  mkdirSync(new URL('.', navFile), { recursive: true });
  const temp = `${fileURLToPath(navFile)}.${process.pid}.tmp`;
  writeFileSync(temp, bytes);
  renameSync(temp, navFile);
}
const sizes = new Map<number, number>();
const regions = new Map<number, number>();
for (const [start, length, region] of data.runs) {
  sizes.set(region, (sizes.get(region) ?? 0) + length);
  for (let i = 0; i < length; i++) regions.set(start + i, region);
}
const { main, total, fraction, missing, islands, ends } = navCoverage(city, data);
console.log(`Connected mainland: ${main[1]}/${total} (${(fraction * 100).toFixed(2)}%). Offshore: ${islands.map((d) => d.id).join(', ')}`);
if (fraction < 0.95 || missing.length) {
  console.error('Need 95% mainland connectivity and all land-linked districts. Missing:', missing);
  process.exitCode = 1;
}
const crossings = pedestrianCrossings(city);
const broken = crossings.filter(({ from, to }) => {
  const region = regions.get(cell(data.width, from.x, from.z));
  return !region || region !== regions.get(cell(data.width, to.x, to.z));
});
console.log(`Pedestrians: ${regions.size} cells, ${sizes.size} regions, ${main[1]} cells in largest. ${bytes.length} bytes.`);
if (sizes.size > 1) console.warn(`Disconnected from largest sidewalk region: ${sizes.size - 1}. Run npm run bake:nav for the region map.`);
if (broken.length) {
  console.error('Unreachable crosswalk landings:', broken.map((c) => [c.roadId, c.from, c.to]));
  process.exitCode = 1;
}
if (ifStale) process.exitCode = 0; // problems are printed above; verify:spatial is what fails on them
else if (!process.argv.includes('--check')) {
  const { worldHalfX: x, worldHalfZ: z } = city;
  const svg = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-x} ${-z} ${2*x} ${2*z}" width="${4*x}" style="background:#102435">`];
  svg.push(`<g font-family="sans-serif" fill="white" transform="translate(${20-x} ${26-z})">
    <text font-size="15">HARBOR CITY  /  Pedestrian navigation</text>
    <text y="16" font-size="9">${regions.size} cells · ${sizes.size} regions · ${crossings.length} crossings</text>
    <text y="32" font-size="9"><tspan fill="#29edbb">Largest region</tspan> · <tspan fill="#ffb05b">Disconnected regions</tspan> · Crossings</text></g>`);
  for (const road of city.roads) svg.push(road.shape === 'circle'
    ? `<circle cx="${road.x}" cy="${road.z}" r="${road.width/2}" fill="#314358"/>`
    : `<rect x="${road.x-road.width/2}" y="${road.z-road.depth/2}" width="${road.width}" height="${road.depth}" fill="#314358"/>`);
  const paths = new Map<number, string[]>();
  for (const [id, length, region, crossing] of data.runs) {
    const pos = centre(data.width, id), key = crossing ? 0 : region;
    if (!paths.has(key)) paths.set(key, []);
    paths.get(key)!.push(`M${pos.x-step/2} ${pos.z}h${length*step}`);
  }
  for (const [key, lines] of paths) {
    const colour = !key ? '#fff' : key === main[0] ? '#29edbb' : `hsl(${(key*137)%90},95%,65%)`;
    svg.push(`<path stroke="${colour}" stroke-width="${step}" d="${lines.join('')}"><title>${key ? 'Region '+key : 'Crossings'}</title></path>`);
  }
  svg.push(`<g font-family="sans-serif" font-size="10" fill="#fff" transform="translate(${20-x} ${76-z})">
    <text>${(fraction * 100).toFixed(2)}% connected · pink rings mark gaps · amber dots mark dead ends</text></g>`);
  for (const island of islands) {
    svg.push(`<text x="${island.minX}" y="${island.minZ}" fill="#b8cce0" font-family="sans-serif" font-size="9">${island.id} · offshore</text>`);
  }
  const marked = new Set<number>();
  for (const [id, , region] of data.runs) {
    if (region === main[0] || marked.has(region)) continue;
    marked.add(region);
    const p = centre(data.width, id);
    svg.push(`<circle cx="${p.x}" cy="${p.z}" r="6" fill="none" stroke="#ff5895" stroke-width="1.5"><title>Region ${region}: ${sizes.get(region)} cells</title></circle>`);
  }
  for (const id of ends) {
    const p = centre(data.width, id);
    svg.push(`<circle cx="${p.x}" cy="${p.z}" r="1.4" fill="#ffb05b"/>`);
  }
  for (const { start, end, exits, stops } of data.lanes) {
    const len = Math.hypot(end.x - start.x, end.z - start.z);
    svg.push(`<path stroke="#68bcff" fill="none" d="M${start.x} ${start.z}L${end.x} ${end.z}"/>`);
    for (const { next, control: c } of exits) {
      const q = data.lanes[next].start;
      svg.push(`<path stroke="#e2b7ff" fill="none" d="M${end.x} ${end.z}Q${c.x} ${c.z} ${q.x} ${q.z}"/>`);
    }
    for (const { distance: d } of stops) {
      svg.push(`<circle cx="${start.x + (end.x-start.x)*d/len}" cy="${start.z + (end.z-start.z)*d/len}" r="1" fill="red"/>`);
    }
  }
  mkdirSync('agent-captures', { recursive: true });
  writeFileSync('agent-captures/nav.svg', svg.join('\n') + '</svg>');
}
