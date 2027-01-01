import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';
import { defineConfig } from 'vite';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const brotli = promisify(brotliCompress);

export default defineConfig({
  plugins: [
    {
      // public/pedestrians.json is generated (#278). This hook runs before Vite lists public/, for dev, build, look and record.
      name: 'ensure-pedestrian-nav',
      config(_, { isPreview }) {
        if (isPreview) return;
        execFileSync(process.execPath, [at('node_modules/tsx/dist/cli.mjs'), at('src/game/harness/runNavBake.ts'), '--if-stale'], { stdio: ['ignore', 'ignore', 'inherit'] });
      },
    },
    {
      // Says in index.html which build it is, so an open tab can tell that the crew server has a newer one (#932). Built files
      // have their contents' hash in their name, so the same game gets the same id.
      name: 'build-id',
      transformIndexHtml: {
        order: 'post',
        handler(html, { bundle }) {
          if (!bundle) return; // npm run dev
          const content = createHash('sha256').update(Object.keys(bundle).sort().join()).update(html).digest('hex').slice(0, 12);
          return [{ tag: 'meta', attrs: { name: 'build', content }, injectTo: 'head' }];
        },
      },
    },
    {
      // Writes a .br beside each file that shrinks, for the crew server to send (server/compressed.ts). Sounds are compressed already.
      name: 'compress-for-crew-server',
      apply: 'build',
      async writeBundle({ dir }) {
        const files = (await readdir(dir, { recursive: true })).filter((f) => /\.(glb|js|css|json|html|svg|wasm)$/.test(f));
        await Promise.all(files.map(async (f) => {
          const file = path.join(dir, f);
          const whole = await readFile(file);
          const small = await brotli(whole, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: whole.length } });
          if (small.length < whole.length * 0.9) await writeFile(`${file}.br`, small);
        }));
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: 5175,
    strictPort: false,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    // Rollup's tree-shaking took ~6 min of every build and left the gzipped bundle the same size (#421)
    rollupOptions: { treeshake: false },
  },
});
