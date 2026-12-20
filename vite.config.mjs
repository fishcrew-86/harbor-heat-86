import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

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
