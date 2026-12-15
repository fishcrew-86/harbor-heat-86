#!/usr/bin/env node
/**
 * PR Media & Blind-Review Packager (AGENTS.md rules 7 & 8).
 *
 * Usage:
 *   node scripts/pr-media.mjs capture --spec shots.json --out agent-captures/issue-123 [--refresh-before]
 *     - Captures `before/` once from a temporary `origin/main` git worktree (cached for subsequent rounds).
 *     - Captures `after/` from the current working tree using `npm run look -- batch`.
 *   node scripts/pr-media.mjs blind --before <dir> --after <dir> --out <dir>
 *     - Shuffles matching filenames into randomized X / Y pairs and writes `key.json` separately.
 *   node scripts/pr-media.mjs gist --dir <dir> [--gist <id>] [--tag <prefix>] [--no-webp]
 *     - Optionally converts static PNGs to compact WebP via ffmpeg, pushes to a GitHub Gist,
 *       resolves the full 40-char commit SHA, verifies HTTP 200, and prints ready-to-paste Markdown.
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  process.exit(1);
};

function findFfmpeg() {
  for (const bin of ['ffmpeg', path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft/WinGet/Links/ffmpeg.exe')]) {
    try {
      execFileSync(bin, ['-version'], { stdio: 'ignore' });
      return bin;
    } catch {
      /* try next */
    }
  }
  return null;
}

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) flags[key] = true;
    else {
      flags[key] = next;
      i++;
    }
  }
  return flags;
}

function captureCmd(flags) {
  const specPath = path.resolve(flags.spec ?? fail('--spec <shots.json> is required'));
  const outRoot = path.resolve(flags.out ?? fail('--out <dir> is required'));
  const beforeDir = path.join(outRoot, 'before');
  const afterDir = path.join(outRoot, 'after');
  fs.mkdirSync(beforeDir, { recursive: true });
  fs.mkdirSync(afterDir, { recursive: true });

  const baseSpec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
  const writeSpecFor = (targetDir, fileName) => {
    const p = path.join(outRoot, fileName);
    const patched = {
      shots: baseSpec.shots.map((s) => ({ ...s, outDir: targetDir })),
    };
    fs.writeFileSync(p, JSON.stringify(patched, null, 2));
    return p;
  };

  // Capture `before/` once from origin/main via a temporary worktree unless --refresh-before is set
  const existingBefore = fs.readdirSync(beforeDir).filter((f) => /\.(png|webp|jpg|gif)$/i.test(f));
  if (flags['refresh-before'] || existingBefore.length === 0) {
    const wtDir = path.join(os.tmpdir(), `hh-before-${Date.now()}`);
    const beforeSpec = writeSpecFor(beforeDir, '.before-spec.json');
    try {
      run('git', ['fetch', '-q', 'origin', 'main']);
      run('git', ['worktree', 'add', '-q', '--detach', wtDir, 'origin/main']);
      // Reuse node_modules from main checkout if missing in worktree
      const wtModules = path.join(wtDir, 'node_modules');
      const rootModules = path.resolve('node_modules');
      if (!fs.existsSync(wtModules) && fs.existsSync(rootModules)) {
        fs.symlinkSync(rootModules, wtModules, 'junction');
      }
      execFileSync('npm run look -- batch ' + JSON.stringify(beforeSpec), { cwd: wtDir, shell: true, stdio: 'inherit' });
    } finally {
      try {
        run('git', ['worktree', 'remove', '--force', wtDir]);
      } catch {
        fs.rmSync(wtDir, { recursive: true, force: true });
      }
    }
  } else {
    console.log(`✓ Reusing ${existingBefore.length} cached before/ capture(s) in ${beforeDir}`);
  }

  const afterSpec = writeSpecFor(afterDir, '.after-spec.json');
  execFileSync('npm run look -- batch ' + JSON.stringify(afterSpec), { shell: true, stdio: 'inherit' });
  console.log(`✓ Capture complete:\n  before: ${beforeDir}\n  after:  ${afterDir}`);
}

function blindCmd(flags) {
  const beforeDir = path.resolve(flags.before ?? fail('--before <dir> is required'));
  const afterDir = path.resolve(flags.after ?? fail('--after <dir> is required'));
  const outDir = path.resolve(flags.out ?? fail('--out <dir> is required'));
  fs.mkdirSync(outDir, { recursive: true });

  const mediaRe = /\.(png|webp|jpg|jpeg|gif|webm|mp4)$/i;
  const beforeFiles = new Set(fs.readdirSync(beforeDir).filter((f) => mediaRe.test(f)));
  const common = fs.readdirSync(afterDir).filter((f) => mediaRe.test(f) && beforeFiles.has(f)).sort();
  if (!common.length) fail('No matching before/after media files found.');

  const key = {};
  const pairs = [];
  for (const file of common) {
    const ext = path.extname(file);
    const stem = path.basename(file, ext);
    const flip = crypto.randomInt(0, 2) === 1;
    const xSrc = flip ? path.join(afterDir, file) : path.join(beforeDir, file);
    const ySrc = flip ? path.join(beforeDir, file) : path.join(afterDir, file);
    const xPath = path.join(outDir, `${stem}__X${ext}`);
    const yPath = path.join(outDir, `${stem}__Y${ext}`);
    fs.copyFileSync(xSrc, xPath);
    fs.copyFileSync(ySrc, yPath);
    key[stem] = { X: flip ? 'after' : 'before', Y: flip ? 'before' : 'after' };
    pairs.push({ view: stem, X: xPath, Y: yPath });
  }
  const keyFile = path.join(outDir, 'blind-key.json');
  fs.writeFileSync(keyFile, JSON.stringify(key, null, 2));
  console.log(JSON.stringify({ outDir, keyFile, pairs }, null, 2));
}

function gistCmd(flags) {
  const dir = path.resolve(flags.dir ?? fail('--dir <dir> is required'));
  const gistId = flags.gist ?? 'a52ad97c31862e2c3dcddc3b8f5d6a0f';
  const tag = flags.tag ? `${flags.tag.replace(/[^a-z0-9._-]+/gi, '_')}_` : '';
  const ffmpeg = flags['no-webp'] ? null : findFfmpeg();

  const files = fs.readdirSync(dir).filter((f) => /\.(png|webp|jpg|jpeg|gif|webm|mp4)$/i.test(f)).sort();
  if (!files.length) fail(`No media files found in ${dir}`);

  const cloneDir = path.join(os.tmpdir(), `hh-gist-${gistId}`);
  if (!fs.existsSync(cloneDir)) {
    run('gh', ['gist', 'clone', gistId, cloneDir]);
  } else {
    run('git', ['-C', cloneDir, 'pull', '--ff-only']);
  }

  const uploaded = [];
  for (const f of files) {
    const src = path.join(dir, f);
    const ext = path.extname(f).toLowerCase();
    if (ext === '.png' && ffmpeg) {
      const outName = `${tag}${path.basename(f, ext)}.webp`;
      const dest = path.join(cloneDir, outName);
      execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', src, '-c:v', 'libwebp', '-quality', '90', dest]);
      uploaded.push({ source: f, name: outName });
    } else {
      const outName = `${tag}${f}`;
      fs.copyFileSync(src, path.join(cloneDir, outName));
      uploaded.push({ source: f, name: outName });
    }
  }

  run('git', ['-C', cloneDir, 'add', ...uploaded.map((u) => u.name)]);
  try {
    run('git', ['-C', cloneDir, 'commit', '-m', `Upload PR media (${tag || 'batch'})`]);
    run('git', ['-C', cloneDir, 'push']);
  } catch {
    /* already up to date */
  }
  const fullSha = run('git', ['-C', cloneDir, 'rev-parse', 'HEAD']);
  const user = run('gh', ['api', 'user', '--jq', '.login']);

  const urls = uploaded.map((u) => {
    const url = `https://gist.githubusercontent.com/${user}/${gistId}/raw/${fullSha}/${u.name}`;
    const status = execFileSync('curl.exe', ['-s', '-o', os.platform() === 'win32' ? 'NUL' : '/dev/null', '-w', '%{http_code}', '-I', url], { encoding: 'utf8' }).trim();
    if (status !== '200') fail(`Gist URL returned HTTP ${status}: ${url}`);
    return { ...u, url };
  });

  console.log('\nVerified Gist URLs (40-char SHA, HTTP 200):');
  for (const u of urls) console.log(`- ${u.source} -> ${u.url}`);
  console.log('\nMarkdown snippet:\n' + urls.map((u) => `![${u.source}](${u.url})`).join('\n'));
}

const [cmd, ...rest] = process.argv.slice(2);
const flags = parseFlags(rest);
if (cmd === 'capture') captureCmd(flags);
else if (cmd === 'blind') blindCmd(flags);
else if (cmd === 'gist') gistCmd(flags);
else fail('usage: node scripts/pr-media.mjs <capture|blind|gist> [options]');
