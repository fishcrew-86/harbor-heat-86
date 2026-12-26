import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  ackCheckpoint,
  buildReportPayload,
  compareSnowflakes,
  createDiscordClient,
  encodeReactionEmoji,
  evaluatePollDecision,
  fetchBatch,
  loadEnvConfig,
  maxSnowflake,
  minSnowflake,
  parseChannelId,
  parseDotEnv,
  pollAndWake,
  reactMessages,
  resolveEmoji,
  sanitizeFilename,
} from './discord-playtest.mjs';

function makeTempDir(prefix = 'hh-discord-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function bytesResponse(data, { status = 200, contentType = 'image/png' } = {}) {
  return new Response(Buffer.from(data), {
    status,
    headers: { 'content-type': contentType },
  });
}

test('parseDotEnv handles comments, blank lines, CRLF, quotes, export prefix, and equals in values', () => {
  const input = [
    '# Leading comment',
    '',
    'DISCORD_BOT_TOKEN="abc.def=ghi==123"',
    "export DISCORD_PLAYTEST_CHANNEL_ID='123456789012345678'",
    'PLAIN_VALUE=hello=world',
    'SPACED_KEY =   quoted value  ',
    'INLINE_COMMENT=val # trailing comment',
    'EMPTY_KEY=',
    'INVALID_LINE_NO_EQUALS',
  ].join('\r\n');

  const parsed = parseDotEnv(input);
  assert.deepEqual(parsed, {
    DISCORD_BOT_TOKEN: 'abc.def=ghi==123',
    DISCORD_PLAYTEST_CHANNEL_ID: '123456789012345678',
    PLAIN_VALUE: 'hello=world',
    SPACED_KEY: 'quoted value',
    INLINE_COMMENT: 'val',
    EMPTY_KEY: '',
  });
});

test('loadEnvConfig respects precedence (env > cwd/.env > repoRoot/.env) and explicit envFile', (t) => {
  const repoRoot = makeTempDir('hh-env-repo-');
  const cwd = makeTempDir('hh-env-cwd-');
  const customEnv = path.join(repoRoot, 'custom.env');
  t.after(() => {
    fs.rmSync(repoRoot, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  fs.writeFileSync(
    path.join(repoRoot, '.env'),
    [
      'DISCORD_BOT_TOKEN=from-repo',
      'DISCORD_PLAYTEST_CHANNEL_ID=111111111111111111',
      'DISCORD_PLAYTEST_STATE_DIR=repo-state',
    ].join('\n')
  );
  fs.writeFileSync(
    path.join(cwd, '.env'),
    [
      'DISCORD_BOT_TOKEN=from-cwd',
      'DISCORD_PLAYTEST_CHANNEL_ID=222222222222222222',
    ].join('\n')
  );
  fs.writeFileSync(
    customEnv,
    [
      'DISCORD_BOT_TOKEN=from-custom',
      'DISCORD_PLAYTEST_CHANNEL_ID=333333333333333333',
    ].join('\n')
  );

  const merged = loadEnvConfig({
    cwd,
    repoRoot,
    env: { DISCORD_BOT_TOKEN: 'from-process-env' },
  });
  assert.equal(merged.token, 'from-process-env');
  assert.equal(merged.channelInput, '222222222222222222');
  assert.equal(merged.stateDir, path.resolve(repoRoot, 'repo-state'));

  const fromExplicit = loadEnvConfig({
    cwd,
    repoRoot,
    env: {},
    envFile: customEnv,
  });
  assert.equal(fromExplicit.token, 'from-custom');
  assert.equal(fromExplicit.channelInput, '333333333333333333');
  assert.equal(fromExplicit.stateDir, path.join(repoRoot, 'agent-captures', 'discord-playtest'));

  const fromExplicitWithEnvOverride = loadEnvConfig({
    cwd,
    repoRoot,
    env: { DISCORD_PLAYTEST_CHANNEL_ID: '444444444444444444' },
    envFile: customEnv,
  });
  assert.equal(fromExplicitWithEnvOverride.token, 'from-custom');
  assert.equal(fromExplicitWithEnvOverride.channelInput, '444444444444444444');
});

test('parseChannelId parses raw snowflakes and Discord URL variants and rejects invalid inputs', () => {
  assert.equal(parseChannelId('123456789012345678'), '123456789012345678');
  assert.equal(parseChannelId('  1234567890123456789012  '), '1234567890123456789012');
  assert.equal(parseChannelId('https://discord.com/channels/100000000000000001/200000000000000002'), '200000000000000002');
  assert.equal(parseChannelId('https://discord.com/channels/100000000000000001/200000000000000002/300000000000000003'), '200000000000000002');
  assert.equal(parseChannelId('https://canary.discord.com/channels/100000000000000001/200000000000000004'), '200000000000000004');
  assert.equal(parseChannelId('https://ptb.discord.com/channels/100000000000000001/200000000000000005/300000000000000009'), '200000000000000005');
  assert.equal(parseChannelId('https://discordapp.com/channels/100000000000000001/200000000000000006'), '200000000000000006');
  assert.equal(parseChannelId('https://canary.discordapp.com/channels/@me/200000000000000007'), '200000000000000007');
  assert.equal(parseChannelId('https://ptb.discordapp.com/channels/100000000000000001/200000000000000008?foo=bar'), '200000000000000008');

  assert.throws(() => parseChannelId(''), /channel id/i);
  assert.throws(() => parseChannelId('12345'), /channel id/i);
  assert.throws(() => parseChannelId('https://example.com/channels/111111111111111111/222222222222222222'), /channel url/i);
  assert.throws(() => parseChannelId('not-a-channel'), /channel id/i);
});

test('resolveEmoji maps aliases and passes through Unicode and custom emojis', () => {
  assert.equal(resolveEmoji('filed'), '✅');
  assert.equal(resolveEmoji(' FILED '), '✅');
  assert.equal(resolveEmoji('fixed'), '⏭️');
  assert.equal(resolveEmoji('dup'), '⏭️');
  assert.equal(resolveEmoji('duplicate'), '⏭️');
  assert.equal(resolveEmoji('skipped'), '⏭️');
  assert.equal(resolveEmoji('unrepro'), '❓');
  assert.equal(resolveEmoji('needs-info'), '❓');
  assert.equal(resolveEmoji('unknown'), '❓');
  assert.equal(resolveEmoji('feedback'), '💡');
  assert.equal(resolveEmoji('idea'), '💡');
  assert.equal(resolveEmoji('🔥'), '🔥');
  assert.equal(resolveEmoji('bug_icon:123456789012345678'), 'bug_icon:123456789012345678');
  assert.throws(() => resolveEmoji('   '), /emoji/i);

  assert.equal(encodeReactionEmoji('✅'), encodeURIComponent('✅'));
  assert.equal(encodeReactionEmoji('bug_icon:123456789012345678'), 'bug_icon:123456789012345678');
});

test('snowflake helpers compare using BigInt ordering across digit lengths and > MAX_SAFE_INTEGER', () => {
  const shortId = '99999999999999999';
  const longId = '100000000000000000';
  const hiA = '1321000000000000001';
  const hiB = '1321000000000000002';

  assert.equal(compareSnowflakes(shortId, longId), -1);
  assert.equal(compareSnowflakes(longId, shortId), 1);
  assert.equal(compareSnowflakes(hiA, hiB), -1);
  assert.equal(compareSnowflakes(hiB, hiB), 0);
  assert.equal(maxSnowflake(null, shortId, hiB, hiA, longId), hiB);
  assert.equal(minSnowflake(null, hiB, hiA, longId, shortId), shortId);
  assert.equal(maxSnowflake(null, undefined), null);
  assert.equal(minSnowflake(null, undefined), null);
});

test('sanitizeFilename strips traversal and special chars while preserving extension', () => {
  assert.equal(sanitizeFilename('../../evil dir/my shot (1).png'), 'my_shot_1_.png');
  assert.equal(sanitizeFilename('..\\..\\secret\\clip.mp4'), 'clip.mp4');
  assert.equal(sanitizeFilename('normal-file_02.WEBP'), 'normal-file_02.WEBP');
  assert.equal(sanitizeFilename('///'), 'file');
  assert.equal(sanitizeFilename(''), 'file');
});

test('createDiscordClient sets auth headers, retries 429, surfaces 401/403 without token, and strips auth on downloads', async (t) => {
  const tempDir = makeTempDir('hh-client-');
  t.after(() => fs.rmSync(tempDir, { recursive: true, force: true }));

  const token = 'SUPER_SECRET_BOT_TOKEN_DO_NOT_LEAK';
  const calls = [];
  const sleeps = [];
  let attempt = 0;

  const fetchImpl = async (url, init = {}) => {
    const headers = new Headers(init.headers);
    calls.push({ url: String(url), method: init.method ?? 'GET', auth: headers.get('authorization'), ua: headers.get('user-agent') });

    if (String(url).includes('/rate-limited')) {
      attempt += 1;
      if (attempt === 1) {
        return jsonResponse({ message: 'You are being rate limited.', retry_after: 0.25 }, { status: 429 });
      }
      return jsonResponse({ ok: true });
    }
    if (String(url).includes('/unauth')) {
      return jsonResponse({ message: '401: Unauthorized' }, { status: 401 });
    }
    if (String(url).includes('/forbidden')) {
      return jsonResponse({ message: 'Missing Access', code: 50001 }, { status: 403 });
    }
    if (String(url).startsWith('https://cdn.discordapp.com/')) {
      return bytesResponse('fake-png-bytes');
    }
    return jsonResponse({});
  };

  const client = createDiscordClient({
    token,
    fetchImpl,
    sleepImpl: async (ms) => { sleeps.push(ms); },
  });

  const ok = await client.request('GET', '/rate-limited');
  assert.deepEqual(ok, { ok: true });
  assert.equal(sleeps.length, 1);
  assert.equal(sleeps[0], 250);
  assert.equal(calls[0].auth, `Bot ${token}`);
  assert.match(calls[0].ua ?? '', /^DiscordBot /);

  await assert.rejects(
    () => client.request('GET', '/unauth'),
    (err) => {
      assert.match(err.message, /401|token/i);
      assert.ok(!err.message.includes(token));
      return true;
    }
  );

  await assert.rejects(
    () => client.request('GET', '/forbidden'),
    (err) => {
      assert.match(err.message, /403|permission|view channels/i);
      assert.ok(!err.message.includes(token));
      return true;
    }
  );

  const dest = path.join(tempDir, 'shot.png');
  const dl = await client.downloadFile('https://cdn.discordapp.com/attachments/1/2/shot.png', dest);
  assert.equal(dl.skipped, false);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'fake-png-bytes');
  const cdnCall = calls.find((c) => c.url.startsWith('https://cdn.discordapp.com/'));
  assert.equal(cdnCall.auth, null);
});

test('fetchBatch initial fetch paginates before, sorts oldest-first, skips bots, downloads media idempotently, and does not write state.json', async (t) => {
  const stateDir = makeTempDir('hh-fetch-init-');
  t.after(() => fs.rmSync(stateDir, { recursive: true, force: true }));

  const downloadCalls = [];
  const page1Padding = Array.from({ length: 98 }, (_, i) => ({
    id: String(500000000000000100n + BigInt(i)),
    channel_id: '200000000000000002',
    author: { id: '9', username: 'BotHelper', bot: true },
    timestamp: '2026-12-25T10:05:00Z',
    content: 'bot filler',
    attachments: [],
    embeds: [],
  }));
  const fetchImpl = async (urlStr) => {
    const url = new URL(urlStr);
    if (url.hostname === 'cdn.discordapp.com') {
      downloadCalls.push(urlStr);
      return bytesResponse(`data-for-${path.basename(url.pathname)}`);
    }
    if (url.pathname === '/api/v10/channels/200000000000000002') {
      return jsonResponse({ id: '200000000000000002', guild_id: '100000000000000001', name: 'playtest-notes', type: 0 });
    }
    if (url.pathname === '/api/v10/guilds/100000000000000001/threads/active') {
      return jsonResponse({ threads: [] });
    }
    if (url.pathname === '/api/v10/channels/200000000000000002/messages') {
      const before = url.searchParams.get('before');
      if (!before) {
        return jsonResponse([
          ...page1Padding,
          {
            id: '500000000000000004',
            channel_id: '200000000000000002',
            author: { id: '9', username: 'BotHelper', bot: true },
            timestamp: '2026-12-25T10:04:00Z',
            content: 'bot status',
            attachments: [],
            embeds: [],
          },
          {
            id: '500000000000000003',
            channel_id: '200000000000000002',
            author: { id: '1', username: 'alex' },
            timestamp: '2026-12-25T10:03:00Z',
            content: 'HUD clips at 720p',
            attachments: [
              { id: 'a1', filename: '../hud bug.png', url: 'https://cdn.discordapp.com/attachments/1/2/hud.png', content_type: 'image/png', size: 120 },
            ],
            embeds: [
              { image: { url: 'https://cdn.discordapp.com/attachments/1/2/embed.jpg' } },
            ],
          },
        ]);
      }
      if (before === '500000000000000003') {
        return jsonResponse([
          {
            id: '500000000000000001',
            channel_id: '200000000000000002',
            author: { id: '2', username: 'noah' },
            timestamp: '2026-12-25T10:01:00Z',
            content: 'van flips on canal bridge',
            attachments: [],
            embeds: [],
          },
        ]);
      }
      return jsonResponse([]);
    }
    throw new Error(`Unexpected URL: ${urlStr}`);
  };

  const client = createDiscordClient({ token: 'tok', fetchImpl, sleepImpl: async () => {} });
  const manifest = await fetchBatch({
    client,
    channelId: '200000000000000002',
    stateDir,
    limit: 200,
    now: () => '2026-12-25T12:00:00Z',
  });

  assert.equal(manifest.mode, 'initial');
  assert.equal(manifest.channelName, 'playtest-notes');
  assert.equal(manifest.messages.length, 2);
  assert.equal(manifest.messages[0].id, '500000000000000001');
  assert.equal(manifest.messages[1].id, '500000000000000003');
  assert.equal(manifest.messages[1].jumpUrl, 'https://discord.com/channels/100000000000000001/200000000000000002/500000000000000003');
  assert.equal(manifest.nextCheckpoint.lastMessageId, '500000000000000197');
  assert.equal(fs.existsSync(path.join(stateDir, 'state.json')), false);

  const savedAttachment = manifest.messages[1].media[0];
  assert.equal(path.basename(savedAttachment.localPath), '0_hud_bug.png');
  assert.ok(fs.existsSync(savedAttachment.localPath));
  const savedEmbed = manifest.messages[1].media[1];
  assert.equal(path.basename(savedEmbed.localPath), 'embed_0_embed.jpg');
  assert.ok(fs.existsSync(savedEmbed.localPath));
  assert.equal(downloadCalls.length, 2);

  // Second run skips re-downloading existing non-empty media files.
  const manifestSecond = await fetchBatch({
    client,
    channelId: '200000000000000002',
    stateDir,
    limit: 200,
    now: () => '2026-12-25T12:01:00Z',
  });
  assert.equal(manifestSecond.messages.length, 2);
  assert.equal(downloadCalls.length, 2);
});

test('fetchBatch incremental fetch paginates after with maxSnowflake, handles threads, and updates threadCursors', async (t) => {
  const stateDir = makeTempDir('hh-fetch-inc-');
  t.after(() => fs.rmSync(stateDir, { recursive: true, force: true }));

  fs.writeFileSync(
    path.join(stateDir, 'state.json'),
    JSON.stringify({
      lastMessageId: '500000000000000010',
      threadCursors: { '600000000000000002': '700000000000000001' },
      runs: [],
    })
  );

  const fetchImpl = async (urlStr) => {
    const url = new URL(urlStr);
    if (url.pathname === '/api/v10/channels/200000000000000002') {
      return jsonResponse({ id: '200000000000000002', guild_id: '100000000000000001', name: 'playtest-notes', type: 0 });
    }
    if (url.pathname === '/api/v10/channels/200000000000000002/messages') {
      const after = url.searchParams.get('after');
      if (after === '500000000000000010') {
        // Discord returns `after` pages newest-first!
        return jsonResponse([
          {
            id: '600000000000000001',
            channel_id: '200000000000000002',
            author: { id: '2', username: 'noah' },
            timestamp: '2026-12-25T11:02:00Z',
            content: 'starter with thread in batch',
            attachments: [],
            embeds: [],
          },
          {
            id: '500000000000000011',
            channel_id: '200000000000000002',
            author: { id: '1', username: 'alex' },
            timestamp: '2026-12-25T11:01:00Z',
            content: 'older new msg',
            attachments: [],
            embeds: [],
          },
        ]);
      }
      if (after === '600000000000000001') {
        return jsonResponse([]);
      }
    }
    if (url.pathname === '/api/v10/guilds/100000000000000001/threads/active') {
      return jsonResponse({
        threads: [
          { id: '600000000000000001', parent_id: '200000000000000002', name: 'in-batch-thread', thread_metadata: { archived: false } },
          { id: '600000000000000002', parent_id: '200000000000000002', name: 'older-thread', thread_metadata: { archived: false } },
          { id: '600000000000000099', parent_id: '999999999999999999', name: 'other-channel-thread', thread_metadata: { archived: false } },
        ],
      });
    }
    if (url.pathname === '/api/v10/channels/600000000000000001/messages') {
      return jsonResponse([
        {
          id: '600000000000000010',
          channel_id: '600000000000000001',
          author: { id: '3', username: 'sam' },
          timestamp: '2026-12-25T11:03:00Z',
          content: 'reply attached to starter',
          attachments: [],
          embeds: [],
        },
      ]);
    }
    if (url.pathname === '/api/v10/channels/600000000000000002/messages') {
      assert.equal(url.searchParams.get('after'), '700000000000000001');
      return jsonResponse([
        {
          id: '700000000000000005',
          channel_id: '600000000000000002',
          author: { id: '3', username: 'sam' },
          timestamp: '2026-12-25T11:04:00Z',
          content: 'new reply on older thread',
          attachments: [],
          embeds: [],
        },
      ]);
    }
    throw new Error(`Unexpected URL: ${urlStr}`);
  };

  const client = createDiscordClient({ token: 'tok', fetchImpl, sleepImpl: async () => {} });
  const manifest = await fetchBatch({
    client,
    channelId: '200000000000000002',
    stateDir,
    download: false,
    now: () => '2026-12-25T12:05:00Z',
  });

  assert.equal(manifest.mode, 'incremental');
  assert.equal(manifest.messages.length, 2);
  assert.equal(manifest.messages[0].id, '500000000000000011');
  assert.equal(manifest.messages[1].id, '600000000000000001');
  assert.equal(manifest.messages[1].replies.length, 1);
  assert.equal(manifest.messages[1].replies[0].content, 'reply attached to starter');

  assert.equal(manifest.threadUpdates.length, 1);
  assert.equal(manifest.threadUpdates[0].threadId, '600000000000000002');
  assert.equal(manifest.threadUpdates[0].messages[0].content, 'new reply on older thread');

  assert.equal(manifest.nextCheckpoint.lastMessageId, '600000000000000001');
  assert.deepEqual(manifest.nextCheckpoint.threadCursors, {
    '600000000000000001': '600000000000000010',
    '600000000000000002': '700000000000000005',
  });
});

test('fetchBatch warns when non-bot messages all lack content, attachments, embeds, and stickers', async (t) => {
  const stateDir = makeTempDir('hh-intent-warn-');
  t.after(() => fs.rmSync(stateDir, { recursive: true, force: true }));

  const fetchImpl = async (urlStr) => {
    const url = new URL(urlStr);
    if (url.pathname === '/api/v10/channels/200000000000000002') {
      return jsonResponse({ id: '200000000000000002', guild_id: '100000000000000001', name: 'playtest', type: 0 });
    }
    if (url.pathname === '/api/v10/guilds/100000000000000001/threads/active') {
      return jsonResponse({ threads: [] });
    }
    return jsonResponse([
      { id: '500000000000000001', author: { id: '1', username: 'alex' }, content: '', attachments: [], embeds: [], sticker_items: [] },
      { id: '500000000000000002', author: { id: '2', username: 'noah' }, content: '   ', attachments: [], embeds: [], sticker_items: [] },
    ]);
  };

  const client = createDiscordClient({ token: 'tok', fetchImpl, sleepImpl: async () => {} });
  const manifest = await fetchBatch({ client, channelId: '200000000000000002', stateDir, download: false });
  assert.ok(manifest.warnings.some((w) => /message content intent/i.test(w)));
});

test('ackCheckpoint advances state atomically and never moves cursors backwards', (t) => {
  const stateDir = makeTempDir('hh-ack-');
  t.after(() => fs.rmSync(stateDir, { recursive: true, force: true }));

  const manifestPath = path.join(stateDir, 'latest-batch.json');
  fs.writeFileSync(
    path.join(stateDir, 'state.json'),
    JSON.stringify({
      lastMessageId: '900000000000000010',
      threadCursors: { '600000000000000001': '800000000000000050' },
      runs: [],
    })
  );
  fs.writeFileSync(
    manifestPath,
    JSON.stringify({
      nextCheckpoint: {
        lastMessageId: '900000000000000005',
        threadCursors: {
          '600000000000000001': '800000000000000020',
          '600000000000000002': '800000000000000099',
        },
      },
    })
  );

  const updated = ackCheckpoint({ stateDir, manifestPath, now: () => '2026-12-25T13:00:00Z' });
  assert.equal(updated.lastMessageId, '900000000000000010');
  assert.deepEqual(updated.threadCursors, {
    '600000000000000001': '800000000000000050',
    '600000000000000002': '800000000000000099',
  });
  assert.equal(updated.runs.length, 1);

  const persisted = JSON.parse(fs.readFileSync(path.join(stateDir, 'state.json'), 'utf8'));
  assert.deepEqual(persisted, updated);
});

test('reactMessages maps aliases, deduplicates tuples, respects dryRun, and spaces calls', async () => {
  const calls = [];
  const sleeps = [];
  const client = createDiscordClient({
    token: 'tok',
    fetchImpl: async (url, init = {}) => {
      calls.push({ url: String(url), method: init.method });
      return new Response(null, { status: 204 });
    },
    sleepImpl: async (ms) => { sleeps.push(ms); },
  });

  const items = [
    { messageId: '100', emoji: 'filed' },
    { messageId: '100', emoji: '✅' },
    { messageId: '101', emoji: 'dup' },
    { channelId: '100000000000000999', messageId: '102', emoji: 'idea' },
  ];

  const dry = await reactMessages({
    client,
    defaultChannelId: '100000000000000200',
    items,
    dryRun: true,
    spacingMs: 350,
    sleepImpl: async (ms) => { sleeps.push(ms); },
  });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.planned.length, 3);
  assert.equal(calls.length, 0);

  const live = await reactMessages({
    client,
    defaultChannelId: '100000000000000200',
    items,
    dryRun: false,
    spacingMs: 350,
    sleepImpl: async (ms) => { sleeps.push(ms); },
  });
  assert.equal(live.added.length, 3);
  assert.equal(calls.length, 3);
  assert.deepEqual(sleeps, [350, 350]);
  assert.ok(calls[0].url.includes(`/channels/100000000000000200/messages/100/reactions/${encodeURIComponent('✅')}/@me`));
  assert.ok(calls[1].url.includes(`/channels/100000000000000200/messages/101/reactions/${encodeURIComponent('⏭️')}/@me`));
  assert.ok(calls[2].url.includes(`/channels/100000000000000999/messages/102/reactions/${encodeURIComponent('💡')}/@me`));
});

test('buildReportPayload builds compact Discord embed and truncates safely within limits', () => {
  const longTitle = 'T'.repeat(400);
  const longIssues = Array.from({ length: 80 }, (_, i) => ({
    number: i + 1,
    title: `Bug batch item ${i + 1} with lots of detail about physics and HUD layout`,
    url: `https://github.com/fishcrew-86/harbor-heat-86/issues/${i + 1}`,
    count: 2,
  }));
  const longNotes = 'N'.repeat(1500);

  const payload = buildReportPayload({
    title: longTitle,
    mainSha: 'df3d24b1abcdef123456',
    filedIssues: longIssues,
    skippedItems: {
      fixedOrDuplicate: 3,
      unreproducible: 2,
      feedback: 1,
    },
    notes: longNotes,
  });

  assert.equal(payload.embeds.length, 1);
  const embed = payload.embeds[0];
  assert.ok(embed.title.length <= 256);
  assert.ok(embed.description.length <= 4096);
  assert.match(embed.description, /df3d24b1/);
  assert.match(embed.description, /\[#1 /);
  for (const field of embed.fields) {
    assert.ok(field.value.length <= 1024);
  }
  assert.ok(embed.fields.some((f) => f.name.includes('Skipped') || f.name.includes('Triage')));

  const textPayload = buildReportPayload({ text: 'X'.repeat(2500) });
  assert.ok(textPayload.content.length <= 2000);
});

test('evaluatePollDecision handles idle, quiet settle window, max-wait override, and immediate wake', () => {
  const nowMs = Date.parse('2026-12-26T10:00:00Z');

  assert.equal(
    evaluatePollDecision({ messages: [], threadUpdates: [] }, { nowMs, settleMinutes: 10, maxWaitMinutes: 45 }).action,
    'idle'
  );

  // Newest message 3 minutes old, oldest 8 minutes old -> wait for quiet window
  const settling = evaluatePollDecision(
    {
      messages: [
        { id: '1', timestamp: '2026-12-26T09:52:00Z', replies: [] },
        { id: '2', timestamp: '2026-12-26T09:57:00Z', replies: [] },
      ],
      threadUpdates: [],
    },
    { nowMs, settleMinutes: 10, maxWaitMinutes: 45 }
  );
  assert.equal(settling.action, 'settling');
  assert.equal(settling.itemCount, 2);

  // Newest message 12 minutes old -> channel went quiet -> wake
  const quietWake = evaluatePollDecision(
    {
      messages: [{ id: '1', timestamp: '2026-12-26T09:48:00Z', replies: [] }],
      threadUpdates: [],
    },
    { nowMs, settleMinutes: 10, maxWaitMinutes: 45 }
  );
  assert.equal(quietWake.action, 'wake');

  // Continuous playtest stream: newest is 2m old, but oldest has waited 50m >= 45m -> wake
  const maxWaitWake = evaluatePollDecision(
    {
      messages: [
        { id: '1', timestamp: '2026-12-26T09:10:00Z', replies: [] },
        { id: '2', timestamp: '2026-12-26T09:58:00Z', replies: [] },
      ],
      threadUpdates: [],
    },
    { nowMs, settleMinutes: 10, maxWaitMinutes: 45 }
  );
  assert.equal(maxWaitWake.action, 'wake');

  // settleMinutes = 0 -> wake immediately even on threadUpdates alone
  const immediate = evaluatePollDecision(
    {
      messages: [],
      threadUpdates: [{ threadId: 't1', messages: [{ id: '3', timestamp: '2026-12-26T09:59:55Z' }] }],
    },
    { nowMs, settleMinutes: 0, maxWaitMinutes: 45 }
  );
  assert.equal(immediate.action, 'wake');
  assert.equal(immediate.itemCount, 1);
});

test('pollAndWake skips on idle or active lock, clears stale lock, supports dryRun, and always releases lock', async (t) => {
  const stateDir = makeTempDir('hh-poll-');
  t.after(() => fs.rmSync(stateDir, { recursive: true, force: true }));

  let rawMessages = [];
  const fetchImpl = async (urlStr) => {
    const url = new URL(urlStr);
    if (url.pathname === '/api/v10/channels/200000000000000002') {
      return jsonResponse({ id: '200000000000000002', guild_id: '100000000000000001', name: 'playtest-bs', type: 0 });
    }
    if (url.pathname === '/api/v10/guilds/100000000000000001/threads/active') {
      return jsonResponse({ threads: [] });
    }
    return jsonResponse(rawMessages);
  };
  const client = createDiscordClient({ token: 'tok', fetchImpl, sleepImpl: async () => {} });
  const wakeCalls = [];
  const wakeImpl = async (ctx) => {
    wakeCalls.push(ctx);
    return { exitCode: 0 };
  };

  // 1. Idle: 0 messages -> zero wake calls
  const idleRes = await pollAndWake({
    client,
    channelId: '200000000000000002',
    stateDir,
    download: false,
    settleMinutes: 10,
    nowMs: Date.parse('2026-12-26T10:00:00Z'),
    wakeImpl,
  });
  assert.equal(idleRes.status, 'idle');
  assert.equal(wakeCalls.length, 0);

  // 2. Active live lock -> skipped without even fetching
  const lockPath = path.join(stateDir, 'triage.lock');
  fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, startedAt: '2026-12-26T09:55:00Z' }));
  const lockedRes = await pollAndWake({
    client,
    channelId: '200000000000000002',
    stateDir,
    download: false,
    nowMs: Date.parse('2026-12-26T10:00:00Z'),
    wakeImpl,
    isPidAlive: () => true,
  });
  assert.equal(lockedRes.status, 'locked');
  assert.equal(wakeCalls.length, 0);

  // 3. Stale lock (or dead PID) -> cleared; dryRun reports would_wake without calling wakeImpl
  rawMessages = [
    { id: '500000000000000001', author: { id: '1', username: 'doodle' }, timestamp: '2026-12-26T09:40:00Z', content: 'bug note', attachments: [], embeds: [] },
  ];
  const dryRes = await pollAndWake({
    client,
    channelId: '200000000000000002',
    stateDir,
    download: false,
    settleMinutes: 10,
    dryRun: true,
    nowMs: Date.parse('2026-12-26T10:00:00Z'),
    wakeImpl,
    isPidAlive: () => false,
  });
  assert.equal(dryRes.status, 'would_wake');
  assert.equal(wakeCalls.length, 0);
  assert.equal(fs.existsSync(lockPath), false);

  // 4. Live wake runs wakeImpl and releases lock even if wakeImpl throws
  await assert.rejects(
    () =>
      pollAndWake({
        client,
        channelId: '200000000000000002',
        stateDir,
        download: false,
        settleMinutes: 10,
        nowMs: Date.parse('2026-12-26T10:00:00Z'),
        wakeImpl: async () => {
          assert.equal(fs.existsSync(lockPath), true);
          throw new Error('simulated agy failure');
        },
      }),
    /simulated agy failure/
  );
  assert.equal(fs.existsSync(lockPath), false);

  // 5. Normal live wake succeeds and cleans up lock
  const okRes = await pollAndWake({
    client,
    channelId: '200000000000000002',
    stateDir,
    download: false,
    settleMinutes: 10,
    nowMs: Date.parse('2026-12-26T10:00:00Z'),
    wakeImpl,
  });
  assert.equal(okRes.status, 'woke');
  assert.equal(wakeCalls.length, 1);
  assert.equal(fs.existsSync(lockPath), false);
});
