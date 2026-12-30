import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * Guardrail (`npm run verify:headless`): code that runs without a browser (map data, the simulation, scenarios, the
 * crew server) must not import a model, sound, picture or stylesheet, not even through another file. Node can't load
 * those, so one such import stops every scenario with `Unknown file extension ".glb"`. Put the part that needs the
 * file in its own render/ module and import only the rest. `import type` and `await import()` are fine.
 */

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
/** Everything here runs in Node, apart from harness/look's viewer page */
const STARTS = ['src/game/data', 'src/game/sim', 'src/game/harness', 'server'];
const BROWSER_PAGES = ['src/game/harness/look'];
const BROWSER_ONLY = /\.(glb|gltf|ktx2|png|jpe?g|webp|svg|mp3|ogg|wav|css|wasm)$|\?(url|raw|worker|inline)\b|\/KTX2Loader(\.js)?$/;

/** What a file still imports once types are gone, as Node will run it */
function importsOf(file: string): string[] {
  const js = ts.transpileModule(readFileSync(file, 'utf8'), {
    fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, isolatedModules: true },
  }).outputText;
  return ts.createSourceFile(file, js, ts.ScriptTarget.Latest).statements.flatMap((s) =>
    ((ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier) ? [s.moduleSpecifier.text] : []));
}

const sourceOf = (from: string, name: string): string | undefined => {
  if (!name.startsWith('.')) return undefined; // a package
  const base = resolve(dirname(from), name);
  return [base, `${base}.ts`, resolve(base, 'index.ts')].find((f) => f.endsWith('.ts') && existsSync(f) && statSync(f).isFile());
};
const short = (file: string) => relative(ROOT, file).replaceAll('\\', '/');

/** Each file, and the one that led to it (breadth first, so the way there is the shortest) */
const cameFrom = new Map<string, string | null>();
for (const start of STARTS) {
  for (const f of readdirSync(resolve(ROOT, start), { recursive: true, encoding: 'utf8' })) {
    const file = resolve(ROOT, start, f);
    if (file.endsWith('.ts') && !BROWSER_PAGES.some((p) => short(file).startsWith(`${p}/`))) cameFrom.set(file, null);
  }
}
const starts = cameFrom.size;
let violations = 0;
for (const file of cameFrom.keys()) { // files added on the way are visited too
  for (const name of importsOf(file)) {
    if (BROWSER_ONLY.test(name)) {
      const way = [name];
      for (let f: string | null | undefined = file; f; f = cameFrom.get(f)) way.unshift(short(f));
      console.error(`Needs a browser: ${way.join(' -> ')}`);
      violations++;
      continue;
    }
    const next = sourceOf(file, name);
    if (next && !cameFrom.has(next)) cameFrom.set(next, file);
  }
}
if (violations) {
  console.error(`${violations} import(s) that Node can't load. Move the code that needs the file into its own render/ module.`);
  process.exitCode = 1;
} else console.log(`Headless imports: ${starts} files checked, ${cameFrom.size} with what they import. None needs a browser.`);
