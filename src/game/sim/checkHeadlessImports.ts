import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * Guardrail (`npm run verify:headless`): code that runs without a browser (map data, the simulation, scenarios, the
 * crew server) must not import a model, sound, picture or stylesheet, not even through another file. Node can't load
 * those, so one such import stops every scenario with `Unknown file extension ".glb"`. The same goes for an
 * `import.meta.glob` that runs as its file loads: only Vite has it. Put the part that needs the file in its own
 * render/ module and import only the rest. `import type`, `await import()` and a glob inside a function are fine.
 */

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const STARTS = ['src/game/data', 'src/game/sim', 'src/game/harness', 'server'];
/** Not these two: they are the viewer page, which runs in a browser */
const BROWSER_PAGE = ['src/game/harness/look/viewer.ts', 'src/game/harness/look/modelCatalog.ts'];
const CODE = /(?<!\.d)\.(ts|tsx|js|mjs)$/;
const PACKAGE_ASSET = /\?|\.(css|wasm|glb|ktx2|png|jpe?g|webp|svg|mp3|ogg|wav|woff2?)$|\/KTX2Loader(\.js)?$/;

/** Whether an `import.meta.glob` runs as soon as the file loads, rather than when something calls a function */
function globsOnLoad(node: ts.Node): boolean {
  if (ts.isFunctionLike(node)) return false;
  if (ts.isPropertyDeclaration(node) && !node.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)) return false;
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'glob' && ts.isMetaProperty(node.expression.expression)) return true;
  return ts.forEachChild(node, globsOnLoad) ?? false;
}

/** What a file still imports once types are gone, as Node will run it */
function readCode(file: string): { imports: string[]; globs: boolean } {
  const js = ts.transpileModule(readFileSync(file, 'utf8'), {
    fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, isolatedModules: true, allowJs: true },
  }).outputText;
  const source = ts.createSourceFile('code.js', js, ts.ScriptTarget.Latest);
  const imports = source.statements.flatMap((s) =>
    ((ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier) ? [s.moduleSpecifier.text] : []));
  return { imports, globs: globsOnLoad(source) };
}

/** The code file an import leads to. `./a`, `./a.ts`, `./a.js` (for a.ts) and a folder with an index all work, as in Node with tsx. */
const codeAt = (from: string, name: string): string | undefined => {
  const base = resolve(dirname(from), name);
  return [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.tsx'), resolve(base, 'index.ts')]
    .find((f) => CODE.test(f) && existsSync(f) && statSync(f).isFile());
};
const short = (file: string) => relative(ROOT, file).replaceAll('\\', '/');

/** Each file, and the one that led to it (breadth first, so the way there is the shortest) */
const cameFrom = new Map<string, string | null>();
for (const start of STARTS) {
  for (const f of readdirSync(resolve(ROOT, start), { recursive: true, encoding: 'utf8' })) {
    const file = resolve(ROOT, start, f);
    if (CODE.test(file) && !BROWSER_PAGE.includes(short(file))) cameFrom.set(file, null);
  }
}
const starts = cameFrom.size;
let violations = 0;
for (const file of cameFrom.keys()) { // files added on the way are visited too
  const { imports, globs } = readCode(file);
  const bad = globs ? ['import.meta.glob as the file loads'] : [];
  for (const name of imports) {
    const own = name.startsWith('.');
    const next = own ? codeAt(file, name) : undefined;
    if (next) {
      if (!cameFrom.has(next)) cameFrom.set(next, file);
    } else if (own ? !name.endsWith('.json') : PACKAGE_ASSET.test(name)) bad.push(name); // of our own files, Node can load code and JSON
  }
  if (!bad.length) continue;
  const way = [bad[0]];
  for (let f: string | null | undefined = file; f; f = cameFrom.get(f)) way.unshift(short(f));
  console.error(`Needs a browser: ${way.join(' -> ')}${bad.length > 1 ? ` (and ${bad.length - 1} more there)` : ''}`);
  violations++;
}
if (violations) {
  console.error(`${violations} file(s) that Node can't load. Move the code that needs the browser into its own render/ module.`);
  process.exitCode = 1;
} else console.log(`Headless imports: ${starts} files checked, ${cameFrom.size} with what they import. None needs a browser.`);
