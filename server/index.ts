import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { Duplex } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIn } from './buildId';
import { takesBrotli } from './compressed';
import { CrewHost, type Caller } from './crewHost';
import { DiskSaveStore } from './diskStore';
import { answerNote, garagesCommand } from './garages';
import { PROTOCOL } from './types';
import { normalizeCrewCode } from './validators';
import { acceptKey, closeFrame, FrameReader, pingFrame, textFrame } from './webSocket';

/**
 * `npm run crew`: one address that serves the built game and the town friends share (ADR-013). See server/README.md.
 * CREW_CODE, PORT and DATA_DIR can be set; `--lan` also lets in computers on the same network. `garages` lists the garages
 * of a town that may be running, and `garages free 3` frees one (garages.ts).
 */
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const PORT = Number(process.env.PORT ?? 4186);
const LAN = process.argv.includes('--lan');
/** Proxies hang up on quiet connections, and a computer that lost its network never says so */
const PING_MS = 20_000;
const NOTE_MS = 1000;
/** A friend whose network can't keep up misses positions, and is dropped when even that doesn't help */
const SLOW_BYTES = 256 * 1024;
const STUCK_BYTES = 4 * 1024 * 1024;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
};

/** The crew's code: yours, or one made up on the first run and kept */
function crewCode(): string {
  if (process.env.CREW_CODE) {
    const code = normalizeCrewCode(process.env.CREW_CODE);
    if (!code) throw new Error('CREW_CODE needs 4 to 12 letters, digits or dashes.');
    return code;
  }
  const file = path.join(DATA, 'crew-code.txt');
  const kept = fs.existsSync(file) ? normalizeCrewCode(fs.readFileSync(file, 'utf8')) : null;
  if (kept) return kept;
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // none that look alike
  const four = () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join('');
  const code = `${four()}-${four()}`;
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(file, `${code}\n`, { mode: 0o600 });
  return code;
}

function serve(req: http.IncomingMessage, res: http.ServerResponse): void {
  const send = (status: number, type: string, body: string) => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Not allowed');
  let rel: string;
  try {
    rel = decodeURIComponent((req.url ?? '/').split('?')[0]);
  } catch {
    return send(400, 'text/plain', 'Bad address');
  }
  if (rel === '/crew') return send(200, MIME['.json'], JSON.stringify({ crew: PROTOCOL }));
  const file = path.join(DIST, rel === '/' ? 'index.html' : rel);
  if (!file.startsWith(DIST + path.sep) || rel.includes('\0')) return send(404, 'text/plain', 'Not found');
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return send(404, 'text/plain', 'Not found');
    // the smaller copy the build made, unless only a part is asked for: parts are counted in the full file's bytes
    if (!req.headers.range && takesBrotli(req.headers['accept-encoding'])) {
      return fs.stat(`${file}.br`, (none, small) => (none ? whole(stat) : packed(small)));
    }
    whole(stat);
  });
  const about = () => ({
    'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', Vary: 'Accept-Encoding',
    // built files have their contents' hash in their name; anything else may change with the next build
    'Cache-Control': rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', 'X-Content-Type-Options': 'nosniff',
  });
  const packed = (stat: fs.Stats) => {
    res.writeHead(200, { ...about(), 'Content-Encoding': 'br', 'Content-Length': stat.size });
    if (req.method === 'HEAD') return void res.end();
    fs.createReadStream(`${file}.br`).on('error', () => res.destroy()).pipe(res);
  };
  const whole = (stat: fs.Stats) => {
    // browsers ask for a part of a file to start a song midway
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
    if (range && start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      return void res.end();
    }
    res.writeHead(range ? 206 : 200, {
      ...(range && { 'Content-Range': `bytes ${start}-${end}/${stat.size}` }), 'Accept-Ranges': 'bytes',
      ...about(), 'Content-Length': end - start + 1,
    });
    if (req.method === 'HEAD' || !stat.size) return void res.end();
    fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
  };
}

function upgrade(host: CrewHost, req: http.IncomingMessage, socket: Duplex, early: Buffer): void {
  const { origin, host: address, 'sec-websocket-key': key } = req.headers;
  let sameSite = false;
  try {
    // other websites can't use a friend's browser to get in
    sameSite = origin === undefined || new URL(origin).host === address;
  } catch {
    // not an address at all
  }
  socket.on('error', () => socket.destroy());
  if (req.url !== '/crew' || !sameSite || !key || req.headers['sec-websocket-version'] !== '13') {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return;
  }
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`);
  const hangUp = (bytes: Buffer) => {
    if (socket.writable) socket.end(bytes);
    setTimeout(() => socket.destroy(), 2000).unref();
  };
  let answered = true;
  const caller: Caller = host.connect({
    send: (msg) => {
      if (!socket.writable || (msg.type === 'peer_state' && socket.writableLength > SLOW_BYTES)) return;
      if (socket.writableLength > STUCK_BYTES) return void socket.destroy();
      socket.write(textFrame(JSON.stringify(msg)));
    },
    close: () => hangUp(closeFrame()),
  });
  const reader = new FrameReader({
    text: (text) => caller.receive(text),
    reply: (bytes) => void (socket.writable && socket.writableLength < STUCK_BYTES && socket.write(bytes)),
    pong: () => { answered = true; },
    end: hangUp,
  });
  const heart = setInterval(() => {
    if (!answered) return void socket.destroy();
    answered = false;
    if (socket.writable) socket.write(pingFrame());
  }, PING_MS);
  socket.on('data', (chunk: Buffer) => reader.push(chunk));
  socket.on('end', () => socket.end());
  socket.on('close', () => {
    clearInterval(heart);
    caller.gone();
  });
  if (early.length) reader.push(early);
}

const store = new DiskSaveStore(path.join(DATA, 'crews'));
if (process.argv[2] === 'garages') {
  console.log((await garagesCommand(process.argv.slice(3), DATA, store, crewCode())).join('\n'));
  process.exit(0);
}
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('The game is not built yet. Run "npm run crew", which builds it first.');
  process.exit(1);
}
const code = crewCode();
// read for each player who joins: a new build may be put in place while the server runs
const build = () => {
  try {
    return buildIn(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'));
  } catch {
    return undefined;
  }
};
const host = new CrewHost(code, store, undefined, undefined, undefined, build);
const server = http.createServer(serve);
server.on('upgrade', (req, socket, early) => {
  (socket as import('node:net').Socket).setNoDelay?.(true);
  upgrade(host, req, socket, early);
});
server.on('error', (err: NodeJS.ErrnoException) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is taken. Is the crew server already running? Or pick another: PORT=4187 npm run crew` : err);
  process.exit(1);
});
server.listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  const lan = LAN ? Object.values(os.networkInterfaces()).flat().find((n) => n?.family === 'IPv4' && !n.internal)?.address : undefined;
  console.log(`Harbor City is open. Crew code: ${code}`);
  console.log(`  You:      http://localhost:${PORT}/#code=${code}`);
  if (lan) console.log(`  Friends on your network: http://${lan}:${PORT}/#code=${code}`);
  else console.log('  Friends elsewhere: see server/README.md');
  console.log('Press Ctrl+C to stop.');
  setInterval(() => {
    try {
      answerNote(DATA, host.room);
    } catch (error) {
      console.error('Could not free a garage', error);
    }
  }, NOTE_MS).unref();
});
const stop = () => {
  host.close();
  server.close();
  setTimeout(() => process.exit(0), 200);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
