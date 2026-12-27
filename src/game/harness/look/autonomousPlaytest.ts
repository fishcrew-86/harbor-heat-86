import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Autonomous recorded playtest workflow (#679):
 * Runs a scripted gameplay tour via `npm run record`, saves key stills + video, and generates
 * a clean blind-review prompt & manifest so a fresh-context subagent can inspect the frames
 * and log visual/lighting/HUD/AI findings automatically without seeing code or diffs.
 *
 *   npm run qa:playtest -- --list
 *   npm run qa:playtest -- night_checkpoint --out agent-captures/qa-night
 */

export interface PlaytestTour {
  id: string;
  loop: string;
  hour: number;
  summary: string;
}

export interface PlaytestManifest {
  tour: PlaytestTour;
  recordedAt: string;
  outDir: string;
  videoPath: string | null;
  stills: string[];
  logLines: string[];
  pageErrors: string[];
}

export const PLAYTEST_TOURS: Record<string, PlaytestTour> = {
  night_checkpoint: {
    id: 'night_checkpoint',
    loop: 'night_checkpoint',
    hour: 23,
    summary: 'Night bridge checkpoint approach, police stop, and dismount under Heat 2.',
  },
  crews: {
    id: 'crews',
    loop: 'crews',
    hour: 22,
    summary: 'Night police and gang dismount encounters on foot.',
  },
  freight: {
    id: 'freight',
    loop: 'freight',
    hour: 10,
    summary: 'Daytime freight pickup, loading, and dock delivery loop.',
  },
  streets: {
    id: 'streets',
    loop: 'streets',
    hour: 19,
    summary: 'Dusk city street driving and traffic crossings.',
  },
  doors: {
    id: 'doors',
    loop: 'doors',
    hour: 12,
    summary: 'Building entrances, doors, and interior walk-ins.',
  },
};

export function buildPlaytestManifest(
  tour: PlaytestTour,
  outDir: string,
  stills: readonly string[],
  videoPath: string | null,
  logLines: readonly string[],
  pageErrors: readonly string[],
  recordedAt = new Date().toISOString(),
): PlaytestManifest {
  return {
    tour,
    recordedAt,
    outDir,
    videoPath,
    stills: [...stills],
    logLines: [...logLines],
    pageErrors: [...pageErrors],
  };
}

/**
 * Generates a fresh-context blind reviewer prompt containing ONLY the tour description,
 * captured still paths, and reporting format (no code, diffs, or builder assumptions).
 */
export function buildBlindReviewerPrompt(manifest: PlaytestManifest): string {
  const stillList = manifest.stills.length
    ? manifest.stills.map((s, i) => `${i + 1}. \`${s}\``).join('\n')
    : '*(No stills captured.)*';

  return [
    `You are a fresh-context blind QA reviewer inspecting recorded playtest screenshots from a 1980s low-poly harbor crime town game.`,
    ``,
    `- **Tour:** \`${manifest.tour.id}\` (hour ${manifest.tour.hour}:00)`,
    `- **Summary:** ${manifest.tour.summary}`,
    ``,
    `Open and carefully inspect ONLY these captured PNG stills (do not read source code or git history):`,
    stillList,
    ``,
    `Log any real, observable defects or polish issues you see across lighting, character/vehicle materials, clipping, camera framing, HUD legibility, signage, or AI positioning.`,
    `Return ONLY a concise Markdown findings table with these columns plus a 1–2 line overall verdict:`,
    ``,
    `| Severity | Category | Still | Observation | Repro hint |`,
    `| --- | --- | --- | --- | --- |`,
    ``,
    `- **Severity:** \`P0\` (blocker/crash), \`P1\` (broken gameplay/unreadable), \`P2\` (noticeable visual/UX bug), \`P3\` (minor polish).`,
    `- **Category:** \`Visual\`, \`Lighting\`, \`Clipping\`, \`HUD\`, or \`AI\`.`,
    `- If everything looks clean in a still, say so briefly instead of inventing issues.`,
  ].join('\n');
}

export function formatQaReport(manifest: PlaytestManifest, reviewerNotes: string): string {
  const errBlock = manifest.pageErrors.length
    ? manifest.pageErrors.map((e) => `- ${e}`).join('\n')
    : '- None';
  const logBlock = manifest.logLines.length
    ? manifest.logLines.map((l) => `- ${l}`).join('\n')
    : '- None';

  return [
    `# Autonomous Playtest QA Report — \`${manifest.tour.id}\``,
    ``,
    `- **Recorded:** ${manifest.recordedAt}`,
    `- **Hour:** ${manifest.tour.hour}:00`,
    `- **Summary:** ${manifest.tour.summary}`,
    `- **Stills:** ${manifest.stills.length}`,
    `- **Video:** ${manifest.videoPath ? `\`${manifest.videoPath}\`` : 'none'}`,
    ``,
    `## Blind Reviewer Findings`,
    ``,
    reviewerNotes.trim() || '*(No reviewer notes provided.)*',
    ``,
    `## Page Errors`,
    ``,
    errBlock,
    ``,
    `## Recording Log`,
    ``,
    logBlock,
    ``,
  ].join('\n');
}

function main(): void {
  const argv = process.argv.slice(2);
  if (argv.includes('--list')) {
    for (const t of Object.values(PLAYTEST_TOURS)) {
      console.log(`${t.id.padEnd(18)} hour=${String(t.hour).padStart(2, '0')}  ${t.summary}`);
    }
    return;
  }

  const tourId = argv.find((a) => !a.startsWith('--')) ?? 'night_checkpoint';
  const baseTour = PLAYTEST_TOURS[tourId];
  if (!baseTour) {
    console.error(`Unknown tour "${tourId}". Available: ${Object.keys(PLAYTEST_TOURS).join(', ')}`);
    process.exit(1);
  }

  const hourFlag = argv.find((a) => a.startsWith('--hour='));
  const outFlag = argv.find((a) => a.startsWith('--out='));
  const hourIdx = argv.indexOf('--hour');
  const outIdx = argv.indexOf('--out');
  const hour = hourFlag ? Number(hourFlag.slice('--hour='.length)) : hourIdx >= 0 ? Number(argv[hourIdx + 1]) : baseTour.hour;
  const outDir = path.resolve(
    outFlag ? outFlag.slice('--out='.length) : outIdx >= 0 ? argv[outIdx + 1] : path.join('agent-captures', `qa-${tourId}`),
  );
  const stillsDir = path.join(outDir, 'stills');
  mkdirSync(stillsDir, { recursive: true });

  const tour: PlaytestTour = { ...baseTour, hour };
  console.log(`Recording tour "${tour.id}" (hour=${tour.hour}) -> ${outDir}`);
  const stillsArg = process.platform === 'win32' && /\s/.test(stillsDir) ? `"--stills=${stillsDir}"` : `--stills=${stillsDir}`;
  const run = spawnSync('npm', ['run', 'record', '--', tour.loop, `--hour=${tour.hour}`, stillsArg], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const combined = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
  if (run.status !== 0) {
    console.error(combined);
    process.exit(run.status ?? 1);
  }

  const lines = combined.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const pageErrors = lines.filter((l) => l.startsWith('pageerror:'));
  const videoLine = lines.find((l) => l.startsWith('video:'));
  const videoPath = videoLine ? videoLine.slice('video:'.length).trim() : null;
  const logLines = lines.filter((l) => !l.startsWith('npm notice') && !l.startsWith('pageerror:') && !l.startsWith('video:'));
  const stills = existsSync(stillsDir)
    ? readdirSync(stillsDir).filter((f) => /\.png$/i.test(f)).sort().map((f) => path.join(stillsDir, f))
    : [];

  const manifest = buildPlaytestManifest(tour, outDir, stills, videoPath, logLines, pageErrors);
  const manifestPath = path.join(outDir, 'manifest.json');
  const promptPath = path.join(outDir, 'blind-review-prompt.md');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  writeFileSync(promptPath, buildBlindReviewerPrompt(manifest));

  console.log(`Manifest: ${manifestPath}`);
  console.log(`Stills (${stills.length}): ${stillsDir}`);
  if (videoPath) console.log(`Video: ${videoPath}`);
  console.log(`Blind reviewer prompt: ${promptPath}`);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main();
}
