import { createHash } from 'node:crypto';

/**
 * The part of WebSocket (RFC 6455) a browser needs, so the server runs on plain Node with nothing to install: text
 * messages both ways, ping and close. Bytes in, bytes out: index.ts owns the network connection.
 */

/** Well above the largest message a game may send */
export const MAX_MESSAGE_BYTES = 512 * 1024;
const TEXT = 1;
const BINARY = 2;
const CLOSE = 8;
const PING = 9;
const PONG = 10;

export const acceptKey = (key: string): string =>
  createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');

export function frame(opcode: number, body: Buffer): Buffer {
  const { length } = body;
  let head: Buffer;
  if (length < 126) head = Buffer.from([0x80 | opcode, length]);
  else if (length < 65536) {
    head = Buffer.from([0x80 | opcode, 126, 0, 0]);
    head.writeUInt16BE(length, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(length), 2);
  }
  return Buffer.concat([head, body]);
}

export const textFrame = (text: string): Buffer => frame(TEXT, Buffer.from(text));
export const pingFrame = (): Buffer => frame(PING, Buffer.alloc(0));
export const closeFrame = (code = 1000): Buffer => {
  const body = Buffer.alloc(2);
  body.writeUInt16BE(code);
  return frame(CLOSE, body);
};

export interface FrameEvents {
  text(message: string): void;
  /** Answer this at once */
  reply(bytes: Buffer): void;
  pong(): void;
  /** They closed, or broke the rules: hang up after sending `bytes` */
  end(bytes: Buffer): void;
}

/** Turns what a browser sends, in whatever pieces it arrives, into messages */
export class FrameReader {
  private waiting: Buffer = Buffer.alloc(0);
  private parts: Buffer[] = [];
  private partBytes = 0;
  private kind = 0;
  private ended = false;

  constructor(private readonly on: FrameEvents) {}

  push(chunk: Buffer): void {
    if (this.ended) return;
    this.waiting = this.waiting.length ? Buffer.concat([this.waiting, chunk]) : chunk;
    while (!this.ended && this.next());
  }

  private end(code: number): false {
    this.ended = true;
    this.waiting = Buffer.alloc(0);
    this.parts = [];
    this.on.end(closeFrame(code));
    return false;
  }

  /** Reads one frame; false when it isn't all here yet */
  private next(): boolean {
    const b = this.waiting;
    if (b.length < 2) return false;
    const last = (b[0] & 0x80) !== 0;
    const opcode = b[0] & 0x0f;
    const control = opcode >= CLOSE;
    let size = b[1] & 0x7f;
    // browsers always mask; nothing here uses extensions; control frames are short and whole
    if (!(b[1] & 0x80) || b[0] & 0x70 || (control && (!last || size > 125))) return this.end(1002);
    let at = 2;
    if (size === 126) {
      if (b.length < 4) return false;
      size = b.readUInt16BE(2);
      at = 4;
    } else if (size === 127) {
      if (b.length < 10) return false;
      const long = b.readBigUInt64BE(2);
      if (long > BigInt(MAX_MESSAGE_BYTES)) return this.end(1009);
      size = Number(long);
      at = 10;
    }
    if (size + this.partBytes > MAX_MESSAGE_BYTES) return this.end(1009);
    if (b.length < at + 4 + size) return false;
    const mask = b.subarray(at, at + 4);
    const body = Buffer.from(b.subarray(at + 4, at + 4 + size));
    for (let i = 0; i < size; i++) body[i] ^= mask[i & 3];
    this.waiting = b.subarray(at + 4 + size);

    if (opcode === CLOSE) return this.end(1000);
    if (opcode === PING) this.on.reply(frame(PONG, body));
    else if (opcode === PONG) this.on.pong();
    else if (opcode === TEXT || opcode === BINARY || opcode === 0) {
      if ((opcode === 0) !== this.kind > 0) return this.end(1002);
      if (opcode) this.kind = opcode;
      this.parts.push(body);
      this.partBytes += size;
      if (last) {
        const whole = Buffer.concat(this.parts).toString('utf8');
        const { kind } = this;
        this.parts = [];
        this.partBytes = 0;
        this.kind = 0;
        if (kind !== TEXT) return this.end(1003);
        this.on.text(whole);
      }
    } else return this.end(1002);
    return true;
  }
}
