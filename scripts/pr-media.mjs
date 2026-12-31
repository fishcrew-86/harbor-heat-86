#!/usr/bin/env node
/**
 * PR Media & Blind-Review Packager (AGENTS.md rules 7 & 8).
 *
 * Usage:
 *   node scripts/pr-media.mjs capture --spec shots.json --out agent-captures/issue-123 [--refresh-before]
 *     - Captures `before/` once from a temporary `origin/main` git worktree (cached until the spec or
 *       origin/main changes).
 *     - Captures `after/` from the current working tree using `npm run look -- batch`.
 *   node scripts/pr-media.mjs blind --before <dir> --after <dir> --out <dir>
 *     - Shuffles matching filenames into randomized X / Y pairs. The answer key goes to `<out>-key.json`, beside
 *       the folder and not in it, so a reviewer pointed at the folder can't see it.
 *   node scripts/pr-media.mjs attach --pr <n> --dir <dir> [--body-file <md>]
 *     - Puts the clips and sounds in <dir> on the PR page as players, with sound. A sound becomes a clip of its waveform.
 *     - With --body-file, `![](clip.mp4)` or `![](shot.wav)` alone on its line becomes that player. Without it, players
 *       are added to the end of the PR's own text. Needs GitHub CLI 2.108 or newer (`gh pr edit --attach`).
 *   node scripts/pr-media.mjs gist --dir <dir> [--gist <id>] [--tag <prefix>] [--no-webp]
 *     - Optionally converts static PNGs to compact WebP via ffmpeg, pushes to a GitHub Gist,
 *       resolves the full 40-char commit SHA, verifies HTTP 200, and prints ready-to-paste Markdown.
 *     - Turns every video into a silent animated WebP, for side-by-side tables, plus an MP4 to download.
 *     - Each issue has its own secret gist, made on the first upload and found again by its description (#507).
 *       The issue comes from the branch name; elsewhere, name the gist with --tag or pass --gist.
 */
import { execFileSync, spawnSync } from 'node:child_process';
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

const clearImages = (dir) => {
  for (const f of fs.readdirSync(dir)) if (/\.(png|webp|jpg|gif)$/i.test(f)) fs.rmSync(path.join(dir, f));
};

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

  // Capture `before/` from origin/main via a temporary worktree. The stamp is written only after a capture succeeds,
  // so a changed spec, a newer main or an interrupted run all recapture.
  run('git', ['fetch', '-q', 'origin', 'main']);
  const baseSha = run('git', ['rev-parse', 'origin/main']);
  const stampFile = path.join(outRoot, '.before-stamp');
  const stamp = crypto.createHash('sha256').update(`${baseSha}\n${JSON.stringify(baseSpec)}`).digest('hex');
  const cached = fs.existsSync(stampFile) && fs.readFileSync(stampFile, 'utf8') === stamp;
  const existingBefore = fs.readdirSync(beforeDir).filter((f) => /\.(png|webp|jpg|gif)$/i.test(f));
  if (flags['refresh-before'] || !cached || existingBefore.length === 0) {
    fs.rmSync(stampFile, { force: true });
    clearImages(beforeDir);
    const wtDir = path.join(os.tmpdir(), `hh-before-${Date.now()}`);
    const beforeSpec = writeSpecFor(beforeDir, '.before-spec.json');
    const wtModules = path.join(wtDir, 'node_modules');
    let linked = false;
    try {
      run('git', ['worktree', 'add', '-q', '--detach', wtDir, baseSha]);
      // Reuse node_modules from main checkout if missing in worktree
      const rootModules = path.resolve('node_modules');
      if (!fs.existsSync(wtModules) && fs.existsSync(rootModules)) {
        fs.symlinkSync(rootModules, wtModules, 'junction');
        linked = true;
      }
      execFileSync('npm run look -- batch ' + JSON.stringify(beforeSpec), { cwd: wtDir, shell: true, stdio: 'inherit' });
    } finally {
      // Drop the link first: `git worktree remove --force` follows a junction and empties the real node_modules.
      // If this throws, the worktree is left in place on purpose.
      if (linked) fs.unlinkSync(wtModules);
      try {
        run('git', ['worktree', 'remove', '--force', wtDir]);
      } catch {
        fs.rmSync(wtDir, { recursive: true, force: true });
      }
    }
    if (!fs.readdirSync(beforeDir).some((f) => /\.png$/i.test(f))) fail('No before/ images were captured from origin/main; see the output above.');
    fs.writeFileSync(stampFile, stamp);
  } else {
    console.log(`✓ Reusing ${existingBefore.length} cached before/ capture(s) in ${beforeDir}`);
  }

  clearImages(afterDir); // no leftovers from shots that were since renamed or removed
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
  const afterFiles = new Set(fs.readdirSync(afterDir).filter((f) => mediaRe.test(f)));
  const common = [...afterFiles].filter((f) => beforeFiles.has(f)).sort();
  const unmatched = [...[...beforeFiles].filter((f) => !afterFiles.has(f)).map((f) => `before/${f}`), ...[...afterFiles].filter((f) => !beforeFiles.has(f)).map((f) => `after/${f}`)];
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
  const keyFile = `${outDir}-key.json`;
  fs.writeFileSync(keyFile, JSON.stringify(key, null, 2));
  console.log(JSON.stringify({ outDir, pairs }, null, 2));
  console.log(`\nAnswer key (keep it out of the reviewer's prompt): ${keyFile}`);
  if (unmatched.length) console.error(`\n⚠ Not in the review, no matching before/after file:\n${unmatched.map((f) => `  ${f}`).join('\n')}`);
}

const VIDEO = /\.(webm|mp4|mov)$/i;
const MAX_INLINE_BYTES = 5 * 1024 * 1024; // keeps clips quick to load on a phone

/** GitHub serves video files from a gist as downloads, so browsers never play them there. Images play in the PR itself. */
function convertVideo(ffmpeg, src, animated, mp4) {
  const even = 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_range=tv,format=yuv420p';
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', src, '-vf', even, '-c:v', 'libx264', '-crf', '23', '-movflags', '+faststart', mp4]);
  for (const [fps, width] of [[15, 720], [10, 640], [8, 480]]) {
    execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', src, '-vf', `fps=${fps},scale='min(${width},iw)':-2`, '-c:v', 'libwebp_anim', '-quality', '60', '-loop', '0', '-an', animated]);
    if (fs.statSync(animated).size <= MAX_INLINE_BYTES) return;
  }
  console.error(`⚠ ${path.basename(src)} is over 5 MB even at the smallest size. Trim it, so it loads on a phone.`);
}

const AUDIO = /\.(mp3|wav|ogg|m4a|flac)$/i;
const MAX_PLAYER_BYTES = 9.5e6; // GitHub's free plan takes videos up to 10 MB

/** An H.264 clip small enough for GitHub, with its sound */
function playerFromVideo(ffmpeg, src, out) {
  for (const [crf, width] of [[23, 1280], [28, 1280], [30, 960], [33, 720]]) {
    execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', src, '-vf', `scale='trunc(min(${width},iw)/2)*2':-2:out_range=tv,format=yuv420p`,
      '-c:v', 'libx264', '-crf', String(crf), '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out]);
    if (fs.statSync(out).size <= MAX_PLAYER_BYTES) return;
  }
  fail(`${path.basename(src)} is over 10 MB even at the smallest size. Trim it.`);
}

/** GitHub's command line takes no sound files, so a sound becomes a clip: its waveform, with a line where it is playing */
function playerFromSound(ffmpeg, src, out) {
  const { stderr } = spawnSync(ffmpeg, ['-i', src], { encoding: 'utf8' });
  const time = /Duration: (\d+):(\d+):([\d.]+)/.exec(stderr);
  if (!time) fail(`Can't read ${path.basename(src)}`);
  const sec = Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3]);
  const total = (sec + 0.4).toFixed(3); // a player cuts the very end off
  const graph = `color=0x12161f:s=960x200:r=30:d=${total}[bg];color=0xffffff:s=3x200:r=30:d=${total}[now];`
    + `[0:a]asplit[hear][see];[see]aformat=channel_layouts=mono,showwavespic=s=960x200:colors=0x3fd6c6:filter=peak:scale=sqrt[wave];`
    + `[bg][wave]overlay=0:0:eof_action=repeat[base];[base][now]overlay=x='min(W-3,W*t/${sec})':y=0,format=yuv420p[v];[hear]apad[a]`;
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', src, '-filter_complex', graph, '-map', '[v]', '-map', '[a]', '-t', total,
    '-c:v', 'libx264', '-crf', '26', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out]);
  if (fs.statSync(out).size > MAX_PLAYER_BYTES) fail(`${path.basename(src)} is too long for one clip. Trim it.`);
}

function attachCmd(flags) {
  const pr = flags.pr ?? fail('--pr <number> is required');
  const dir = path.resolve(flags.dir ?? fail('--dir <dir> is required'));
  const ffmpeg = findFfmpeg() ?? fail('This needs ffmpeg.');
  if (!run('gh', ['pr', 'edit', '--help']).includes('--attach')) fail('Update GitHub CLI to 2.108 or newer: winget upgrade GitHub.cli');
  const files = fs.readdirSync(dir).filter((f) => VIDEO.test(f) || AUDIO.test(f)).sort();
  if (!files.length) fail(`No clips or sounds in ${dir}`);

  let body = flags['body-file'] ? fs.readFileSync(flags['body-file'], 'utf8') : run('gh', ['pr', 'view', pr, '--json', 'body', '--jq', '.body']);
  body = body.replace(/\r\n/g, '\n');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-attach-'));
  // GitHub shows this name above the player
  const players = files.map((f) => ({ f, out: `${path.basename(f, path.extname(f)).replace(/[^\w-]+/g, '_')}${AUDIO.test(f) ? '-sound' : ''}.mp4` }));
  if (new Set(players.map((p) => p.out)).size < players.length) fail('Two files have the same name: rename one.');
  // every reference is checked before anything is uploaded
  for (const { f, out } of players) {
    const used = body.split('\n').filter((line) => line.includes(`](${f})`));
    if (!flags['body-file']) body += `\n\n**${path.basename(f, path.extname(f)).replace(/[_-]+/g, ' ')}**\n\n![](${out})\n`;
    else if (used.length !== 1 || !/^!\[[^\]]*\]\([^)]*\)$/.test(used[0].trim())) fail(`${f}: put ![](${f}) once in the text, alone on its line. Anywhere else it is only a link.`);
    else body = body.replace(used[0], `\n![](${out})\n`);
  }
  for (const { f, out } of players) (AUDIO.test(f) ? playerFromSound : playerFromVideo)(ffmpeg, path.join(dir, f), path.join(tmp, out));
  fs.writeFileSync(path.join(tmp, 'body.md'), body);
  run('gh', ['pr', 'edit', pr, '--body-file', path.join(tmp, 'body.md'), ...players.flatMap(({ out }) => ['--attach', path.join(tmp, out)])]);
  const live = run('gh', ['pr', 'view', pr, '--json', 'body', '--jq', '.body']);
  const left = players.filter(({ out }) => live.includes(`](${out})`));
  if (left.length) fail(`Not uploaded: ${left.map((p) => p.f).join(', ')}`);
  fs.rmSync(tmp, { recursive: true });
  console.log(`✓ ${files.length} player${files.length > 1 ? 's' : ''} on PR #${pr}: ${files.join(', ')}`);
}

/** This issue's own gist on the current account. One shared gist fills up, and then GitHub rejects every upload. */
function gistForIssue(tag) {
  const branch = run('git', ['branch', '--show-current']);
  const issue = /^\w+\/(\d+)-/.exec(branch)?.[1];
  const name = issue ? `issue-${issue}` : tag || (branch !== 'main' && branch);
  if (!name) fail('No issue branch is checked out: pass --tag <name> or --gist <id>.');
  const description = `harbor-heat-86 PR media: ${name}`;
  const found = run('gh', ['api', 'gists?per_page=100', '--paginate', '--jq', `.[] | select(.description == ${JSON.stringify(description)}) | .id`]).split('\n')[0].trim();
  if (found) return found;
  // a gist can't start empty, and gh won't create one from an image
  const url = run('gh', ['gist', 'create', '--desc', description, '--filename', 'README.md', '-'], { input: `Pictures and clips for ${name}.\n`, stdio: ['pipe', 'pipe', 'pipe'] });
  console.log(`✓ Made a gist for ${name}: ${url}`);
  return url.split('/').pop();
}

async function gistCmd(flags) {
  const dir = path.resolve(flags.dir ?? fail('--dir <dir> is required'));
  const tag = flags.tag ? `${flags.tag.replace(/[^a-z0-9._-]+/gi, '_')}_` : '';
  const ffmpeg = findFfmpeg();

  const files = fs.readdirSync(dir).filter((f) => /\.(png|webp|jpg|jpeg|gif)$/i.test(f) || VIDEO.test(f)).sort();
  if (!files.length) fail(`No media files found in ${dir}`);
  if (!ffmpeg && files.some((f) => VIDEO.test(f))) fail('Videos need ffmpeg: GitHub only plays them inside a PR as animated images.');

  const gistId = flags.gist ?? gistForIssue(flags.tag);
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
    if (VIDEO.test(f)) {
      const name = `${tag}${path.basename(f, ext)}`;
      convertVideo(ffmpeg, src, path.join(cloneDir, `${name}-anim.webp`), path.join(cloneDir, `${name}.mp4`));
      uploaded.push({ source: f, name: `${name}-anim.webp` }, { source: f, name: `${name}.mp4`, download: true });
    } else if (ext === '.png' && ffmpeg && !flags['no-webp']) {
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
  const staged = spawnSync('git', ['-C', cloneDir, 'diff', '--cached', '--quiet']).status !== 0;
  if (staged) run('git', ['-C', cloneDir, 'commit', '-m', `Upload PR media (${tag || 'batch'})`]);
  run('git', ['-C', cloneDir, 'push']); // always: an earlier run may have committed and then failed to push
  const fullSha = run('git', ['-C', cloneDir, 'rev-parse', 'HEAD']);
  const user = run('gh', ['api', 'user', '--jq', '.login']);

  const urls = [];
  for (const u of uploaded) {
    const url = `https://gist.githubusercontent.com/${user}/${gistId}/raw/${fullSha}/${u.name}`;
    const { status } = await fetch(url, { method: 'HEAD' });
    if (status !== 200) {
      console.error(`✗ Gist URL returned HTTP ${status}: ${url}`);
      process.exitCode = 1; // not process.exit(): right after a fetch it crashes Node on Windows
      return;
    }
    urls.push({ ...u, url });
  }

  console.log('\nVerified Gist URLs (40-char SHA, HTTP 200):');
  for (const u of urls) console.log(`- ${u.source} -> ${u.url}`);
  console.log('\nMarkdown snippet:\n' + urls.map((u) => (u.download ? `[Download ${u.source.replace(VIDEO, '.mp4')}](${u.url})` : `![${u.source}](${u.url})`)).join('\n'));
}

const [cmd, ...rest] = process.argv.slice(2);
const flags = parseFlags(rest);
if (cmd === 'capture') captureCmd(flags);
else if (cmd === 'blind') blindCmd(flags);
else if (cmd === 'attach') attachCmd(flags);
else if (cmd === 'gist') await gistCmd(flags);
else fail('usage: node scripts/pr-media.mjs <capture|blind|attach|gist> [options]');
