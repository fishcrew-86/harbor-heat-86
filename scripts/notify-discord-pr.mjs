#!/usr/bin/env node
/**
 * Zero-AI Discord PR Notifier.
 *
 * Parses a GitHub Pull Request's metadata, `## Summary` section, and embedded media URLs
 * (screenshots, GIFs, WebM/MP4 videos, WAV/MP3/OGG audio previews), downloads the media
 * files, and posts them directly to a Discord channel via `DISCORD_WEBHOOK_URL`.
 *
 * Usage:
 *   node scripts/notify-discord-pr.mjs [--pr <number>] [--repo <owner/name>] [--dry-run]
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';

const MEDIA_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp',
  '.webm', '.mp4', '.mov',
  '.wav', '.mp3', '.ogg',
]);

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB per file (safe on unboosted Discord servers)
const MAX_BATCH_BYTES = 22 * 1024 * 1024; // 22 MB total payload per webhook POST
const MAX_FILES_PER_POST = 10; // Discord webhook limit

function parseArgs(argv) {
  const out = { pr: process.env.PR_NUMBER ?? '', repo: process.env.REPO ?? '', dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--pr' && argv[i + 1]) out.pr = argv[++i];
    else if (a === '--repo' && argv[i + 1]) out.repo = argv[++i];
    else if (a === '--dry-run') out.dryRun = true;
  }
  return out;
}

function stripComments(md) {
  return md.replace(/<!--[\s\S]*?-->/g, '').trim();
}

/** Extracts the `## Summary` section (or first non-empty prose block) without any AI. */
export function extractSummary(rawBody) {
  const body = stripComments(rawBody || '');
  if (!body) return '_No PR description provided._';

  const headingMatch = body.match(/^##\s+Summary\s*\r?\n([\s\S]*)/im);
  let text = headingMatch ? headingMatch[1].split(/\r?\n##\s+/)[0].trim() : '';

  if (!text) {
    // Fallback: take lines before the first ## heading (excluding bare "Closes #N" lines)
    const beforeHeading = body.split(/^##\s+/m)[0] ?? body;
    text = beforeHeading
      .split(/\r?\n/)
      .filter((line) => !/^\s*(Closes|Fixes|Resolves)\s+#\d+\s*$/i.test(line))
      .join('\n')
      .trim();
  }

  if (!text) return '_No summary section found._';
  if (text.length > 1500) {
    text = `${text.slice(0, 1497).trimEnd()}...`;
  }
  return text;
}

function getMediaExt(urlStr) {
  try {
    const u = new URL(urlStr);
    const ext = path.extname(u.pathname).toLowerCase();
    return MEDIA_EXTS.has(ext) ? ext : null;
  } catch {
    return null;
  }
}

/** Extracts unique media URLs (images, GIFs, videos, audio files) in appearance order. */
export function extractMediaUrls(rawBody) {
  const body = stripComments(rawBody || '');
  if (!body) return [];

  const urls = [];
  const seen = new Set();
  const add = (candidate) => {
    const clean = candidate.trim().replace(/[)>.,;]+$/, '');
    if (!clean.startsWith('http://') && !clean.startsWith('https://')) return;
    if (!getMediaExt(clean)) return;
    if (seen.has(clean)) return;
    seen.add(clean);
    urls.push(clean);
  };

  // 1. Markdown images & links: ![alt](url) and [label](url)
  for (const m of body.matchAll(/!?\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/g)) {
    add(m[1]);
  }
  // 2. HTML <img src="..."> or <video src="..."> / <audio src="...">
  for (const m of body.matchAll(/<(?:img|video|audio|source)\b[^>]*\bsrc=["'](https?:\/\/[^"']+)["']/gi)) {
    add(m[1]);
  }
  // 3. Bare media URLs
  for (const m of body.matchAll(/https?:\/\/[^\s<>"')]+/g)) {
    add(m[0]);
  }

  return urls;
}

function filenameFromUrl(urlStr, idx) {
  try {
    const u = new URL(urlStr);
    const base = path.basename(u.pathname) || `media_${idx + 1}`;
    return base.replace(/[^a-zA-Z0-9._-]/g, '_');
  } catch {
    return `media_${idx + 1}.bin`;
  }
}

async function downloadMedia(urlStr, idx) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(urlStr, { signal: controller.signal });
    if (!res.ok) {
      return { ok: false, url: urlStr, reason: `HTTP ${res.status}` };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0) {
      return { ok: false, url: urlStr, reason: 'empty file' };
    }
    if (buf.byteLength > MAX_FILE_BYTES) {
      return { ok: false, url: urlStr, reason: `${(buf.byteLength / (1024 * 1024)).toFixed(1)} MB > 8 MB limit` };
    }
    const contentType = res.headers.get('content-type') || 'application/octet-stream';
    return {
      ok: true,
      url: urlStr,
      name: filenameFromUrl(urlStr, idx),
      buf,
      contentType,
    };
  } catch (err) {
    return { ok: false, url: urlStr, reason: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

function chunkAttachments(files) {
  const batches = [];
  let current = [];
  let currentBytes = 0;

  for (const file of files) {
    if (
      current.length >= MAX_FILES_PER_POST ||
      (current.length > 0 && currentBytes + file.buf.byteLength > MAX_BATCH_BYTES)
    ) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(file);
    currentBytes += file.buf.byteLength;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

async function postWebhook(webhookUrl, payload, files = []) {
  const form = new FormData();
  form.append('payload_json', JSON.stringify(payload));
  files.forEach((file, idx) => {
    form.append(`files[${idx}]`, new Blob([file.buf], { type: file.contentType }), file.name);
  });

  const res = await fetch(webhookUrl, { method: 'POST', body: form });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Discord webhook failed (${res.status}): ${text}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim() ?? '';

  if (!args.pr) {
    throw new Error('Missing PR number (--pr or PR_NUMBER env var).');
  }
  if (!webhookUrl && !args.dryRun) {
    console.log('DISCORD_WEBHOOK_URL secret is not set; skipping Discord notification.');
    return;
  }

  const ghArgs = [
    'pr', 'view', String(args.pr),
    '--json', 'number,title,url,author,baseRefName,headRefName,state,mergedAt,isDraft,body,additions,deletions,changedFiles,reviewRequests,reviews,reviewDecision',
  ];
  if (args.repo) ghArgs.push('--repo', args.repo);

  const pr = JSON.parse(execFileSync('gh', ghArgs, { encoding: 'utf8' }));
  const summary = extractSummary(pr.body);
  const mediaUrls = extractMediaUrls(pr.body);
  const downloads = await Promise.all(mediaUrls.map((u, i) => downloadMedia(u, i)));

  const attached = downloads.filter((d) => d.ok);
  const skipped = downloads.filter((d) => !d.ok);

  const authorLogin = pr.author?.login ?? 'unknown';
  const requestedLogins = (pr.reviewRequests ?? []).map((r) => r.login).filter(Boolean);

  // Track each reviewer's latest decisive review (CHANGES_REQUESTED or APPROVED)
  const latestByReviewer = new Map();
  for (const rev of pr.reviews ?? []) {
    const login = rev.author?.login;
    if (!login || (rev.state !== 'CHANGES_REQUESTED' && rev.state !== 'APPROVED')) continue;
    latestByReviewer.set(login, rev.state);
  }
  const changeRequesters = [...latestByReviewer.entries()]
    .filter(([, state]) => state === 'CHANGES_REQUESTED')
    .map(([login]) => `@${login}`);

  const isMerged = Boolean(pr.mergedAt) || pr.state === 'MERGED';
  let statusLabel = 'Pending Review';
  let waitingOn = requestedLogins.length
    ? requestedLogins.map((u) => `@${u}`).join(', ')
    : `@${authorLogin} (needs reviewer)`;
  let color = 0x5865f2; // blurple: pending review

  if (isMerged) {
    statusLabel = 'Merged';
    waitingOn = 'Done (Landed)';
    color = 0x22c55e;
  } else if (pr.isDraft) {
    statusLabel = 'Draft (In Progress)';
    waitingOn = `@${authorLogin} (finish draft)`;
    color = 0x94a3b8;
  } else if (pr.reviewDecision === 'CHANGES_REQUESTED' || changeRequesters.length > 0) {
    statusLabel = changeRequesters.length
      ? `Changes Requested (by ${changeRequesters.join(', ')})`
      : 'Changes Requested';
    waitingOn = `@${authorLogin} (address feedback)`;
    color = 0xef4444; // red: action needed by author
  } else if (pr.reviewDecision === 'APPROVED') {
    statusLabel = 'Approved';
    waitingOn = `@${authorLogin} (ready to merge)`;
    color = 0x10b981; // emerald: approved
  }

  const closesMatches = [...(pr.body || '').matchAll(/\b(?:Closes|Fixes|Resolves)\s+#(\d+)/gi)].map((m) => `#${m[1]}`);
  const closesText = closesMatches.length ? [...new Set(closesMatches)].join(', ') : 'None';

  const embed = {
    title: `[${statusLabel.split(' (')[0]}] PR #${pr.number}: ${pr.title}`.slice(0, 256),
    url: pr.url,
    color,
    description: summary,
    fields: [
      { name: 'Waiting On', value: waitingOn, inline: true },
      { name: 'Status', value: statusLabel, inline: true },
      { name: 'Author', value: `@${authorLogin}`, inline: true },
      { name: 'Changes', value: `${pr.changedFiles ?? 0} files (+${pr.additions ?? 0}/-${pr.deletions ?? 0})`, inline: true },
      { name: 'Branch', value: `\`${pr.headRefName}\` -> \`${pr.baseRefName}\``, inline: true },
      { name: 'Issues', value: closesText, inline: true },
      { name: 'Media Attached', value: `${attached.length} file(s)`, inline: true },
    ],
    timestamp: new Date().toISOString(),
  };

  if (skipped.length > 0) {
    const skippedLines = skipped
      .slice(0, 5)
      .map((s) => `• [Link](${s.url}) (${s.reason})`)
      .join('\n');
    embed.fields.push({ name: 'Linked Media (not attached)', value: skippedLines, inline: false });
  }

  const batches = chunkAttachments(attached);

  if (args.dryRun) {
    console.log(JSON.stringify({
      pr: pr.number,
      statusLabel,
      embed,
      mediaFound: mediaUrls.length,
      attached: attached.map((a) => ({ name: a.name, bytes: a.buf.byteLength })),
      skipped,
      batches: batches.length,
    }, null, 2));
    return;
  }

  // Message 1: summary embed + first batch of up to 10 media files
  await postWebhook(webhookUrl, { embeds: [embed] }, batches[0] ?? []);

  // Extra batches if PR has >10 media files or >22 MB total
  for (let i = 1; i < batches.length; i++) {
    await postWebhook(
      webhookUrl,
      { content: `Additional media from [PR #${pr.number}](<${pr.url}>) (${i + 1}/${batches.length}):` },
      batches[i]
    );
  }

  console.log(`Posted PR #${pr.number} summary and ${attached.length} media file(s) to Discord.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
