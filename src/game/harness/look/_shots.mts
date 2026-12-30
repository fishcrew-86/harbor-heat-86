import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { HARBOR_CITY } from '../../data/harborCity';
const out = resolve(process.argv[2]); mkdirSync(out, { recursive: true });
const root = process.argv[3] ? resolve(process.argv[3]) : process.cwd();
const only = process.argv[4]?.split(',');
const server = await createServer({ root, logLevel: 'error', cacheDir: process.env.LOOK_CACHE, server: { port: 5390, strictPort: false, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls!.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto(`${url}/?paused=1&room=look-${Date.now()}&hour=${process.env.HOUR ?? 13}`);
await page.waitForFunction(() => Boolean((window as any).__HARBOR_HEAT_DEBUG__), null, { timeout: 60000 });
const run = (c: unknown) => page.evaluate((x) => (window as any).__HARBOR_HEAT_DEBUG__.runCommand(x), c);
const site = (id: string) => HARBOR_CITY.sites.find((s) => s.id === id)!.nodes as any;
const shot = async (name: string, pose: number[] | null) => {
  await page.evaluate((p) => (window as any).__HARBOR_HEAT_DEBUG__.setFreePose(p), pose);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 250)));
  await page.evaluate(() => (window as any).__HARBOR_HEAT_DEBUG__.renderNow());
  await page.screenshot({ path: `${out}/${name}.png` });
};
const at = async (x: number, z: number, y: number, yaw = 0) => { await run({ cmd: 'cheat', teleport: { x, z, y, yaw } }); await run({ cmd: 'wait', seconds: 0.3 }); };
const want = (n: string) => !only || only.includes(n);
const D = site('bldg_armored_depot'), C = site('bldg_pierlight_casino'), L = site('bldg_evidence_lockup'), G = site('bldg_art_gallery');
await run({ cmd: 'exit' }); await run({ cmd: 'press', button: 'enterExit' });
for (const [n, s, k] of [['casino_floor', C, 'camera_floor'], ['depot_dock', D, 'camera_dock'], ['depot_lobby', D, 'camera_lobby'], ['lockup_lobby', L, 'camera_lobby'], ['casino_front', C, 'camera_front'], ['gallery_hall', G, 'camera_hall']] as const) {
  if (!want(n)) continue;
  const c = s[k], f = [Math.sin(c.yaw), Math.cos(c.yaw)], r = [Math.cos(c.yaw), -Math.sin(c.yaw)], floor = c.baseY > 4.2 ? 4.5 : 0;
  await at(c.x + f[0] * 9 + r[0] * 7, c.z + f[1] * 9 + r[1] * 7, floor);
  await shot(`${n}_wide`, [c.x + f[0] * 9 + r[0] * 1.5, floor + 2.6, c.z + f[1] * 9 + r[1] * 1.5, c.x, floor + 1.6, c.z]);
  await shot(`${n}_near`, [c.x + f[0] * 2 + r[0] * 1.2, c.baseY - 0.7, c.z + f[1] * 2 + r[1] * 1.2, c.x, c.baseY, c.z]);
}
for (const [n, s] of [['depot', D], ['casino', C], ['lockup', L], ['gallery', G]] as const) {
  if (!want(`relay_${n}`)) continue;
  const b = s.back_entry, o = [-Math.sin(b.yaw), -Math.cos(b.yaw)], r = [Math.cos(b.yaw), -Math.sin(b.yaw)];
  await at(b.x + o[0] * 4, b.z + o[1] * 4, b.baseY, b.yaw);
  await shot(`relay_${n}`, [b.x + o[0] * 6 + r[0] * 1, b.baseY + 1.9, b.z + o[1] * 6 + r[1] * 1, b.x + r[0] * 1.5, b.baseY + 1.3, b.z + r[1] * 1.5]);
}
for (const [n, s] of [['depot', D], ['casino', C], ['lockup', L], ['gallery', G]] as const) {
  if (!want(`desk_${n}`)) continue;
  const b = s.security_office, f = [Math.sin(b.yaw), Math.cos(b.yaw)], r = [Math.cos(b.yaw), -Math.sin(b.yaw)];
  await at(b.x - f[0] * 2, b.z - f[1] * 2, b.baseY, b.yaw);
  await shot(`desk_${n}`, [b.x - f[0] * 2.4 + r[0] * 1, b.baseY + 1.9, b.z - f[1] * 2.4 + r[1] * 1, b.x, b.baseY + 1.1, b.z]);
}
await browser.close(); await server.close(); process.exit(0);
