/**
 * Deterministic keyed PRNG & bijective IP<->domain permutation for Harbor City's
 * procedural networks (modeled on Grey Hack's WorldSeed & IpGenerator).
 *
 * Every random choice is keyed by `(townSeed, ...labels)`, so rotating one building's
 * epoch or changing one subsystem never reshuffles any other building in town.
 */

const FNV_OFFSET_32 = 0x811c9dc5;
const FNV_PRIME_32 = 0x01000193;

/** Deterministic 32-bit unsigned hash of a seed + arbitrary string/number labels. */
export function deriveUInt32(townSeed: number, ...labels: (string | number)[]): number {
  let h = (FNV_OFFSET_32 ^ (townSeed >>> 0)) >>> 0;
  for (const part of labels) {
    const s = String(part);
    // Separator byte so ("ab", "c") !== ("a", "bc")
    h = Math.imul(h ^ 0x1f, FNV_PRIME_32) >>> 0;
    for (let i = 0; i < s.length; i++) {
      h = Math.imul(h ^ (s.charCodeAt(i) & 0xff), FNV_PRIME_32) >>> 0;
    }
  }
  // Final avalanche (Murmur3 fmix32)
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Deterministic integer in [min, max] inclusive. */
export function deriveInt(townSeed: number, min: number, max: number, ...labels: (string | number)[]): number {
  if (max <= min) return min;
  const span = max - min + 1;
  return min + (deriveUInt32(townSeed, ...labels) % span);
}

/** Deterministic float in [0, 1). */
export function deriveFloat(townSeed: number, ...labels: (string | number)[]): number {
  return deriveUInt32(townSeed, ...labels) / 0x100000000;
}

/** Deterministic element pick from a non-empty array. */
export function derivePick<T>(townSeed: number, items: readonly T[], ...labels: (string | number)[]): T {
  return items[deriveUInt32(townSeed, ...labels) % items.length];
}

/** Deterministic Fisher-Yates shuffle returning a new array. */
export function deriveShuffle<T>(townSeed: number, items: readonly T[], ...labels: (string | number)[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = deriveUInt32(townSeed, ...labels, i) % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/**
 * 4-round balanced Feistel bijective permutation on 32-bit unsigned integers,
 * keyed by `(townSeed, label)`. Mirrors Grey Hack's `WorldSeed.PermuteUInt32`.
 */
export function permuteUInt32(value: number, townSeed: number, label: string): number {
  let left = (value >>> 16) & 0xffff;
  let right = value & 0xffff;
  for (let r = 0; r < 4; r++) {
    const roundKey = deriveUInt32(townSeed, label, 'round', r);
    const f = Math.imul((right ^ (roundKey & 0xffff)) >>> 0, 0x9e37) ^ (roundKey >>> 16);
    const nextRight = (left ^ (f & 0xffff)) & 0xffff;
    left = right;
    right = nextRight;
  }
  return (((left & 0xffff) << 16) | (right & 0xffff)) >>> 0;
}

/** Exact inverse of `permuteUInt32`. */
export function depermuteUInt32(value: number, townSeed: number, label: string): number {
  let left = (value >>> 16) & 0xffff;
  let right = value & 0xffff;
  for (let r = 3; r >= 0; r--) {
    const roundKey = deriveUInt32(townSeed, label, 'round', r);
    const prevRight = left;
    const f = Math.imul((prevRight ^ (roundKey & 0xffff)) >>> 0, 0x9e37) ^ (roundKey >>> 16);
    const prevLeft = (right ^ (f & 0xffff)) & 0xffff;
    left = prevLeft;
    right = prevRight;
  }
  return (((left & 0xffff) << 16) | (right & 0xffff)) >>> 0;
}

export function ipToUint32(ip: string): number {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return 0;
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

export function uint32ToIp(n: number): string {
  return `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
}

/** Avoids RFC-1918, loopback, multicast, and reserved blocks for public IPs. */
export function isPublicIpv4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 169 && b === 254) return false;
  return true;
}

/** Derives a clean, non-reserved public IPv4 address from a seed + key. */
export function derivePublicIp(townSeed: number, ...labels: (string | number)[]): string {
  for (let attempt = 0; attempt < 32; attempt++) {
    const h = deriveUInt32(townSeed, 'pubip', ...labels, attempt);
    const a = 11 + (h & 0x7f); // 11..138, skipping 127 below
    const b = 1 + ((h >>> 8) % 250);
    const c = 1 + ((h >>> 16) % 250);
    const d = 2 + ((h >>> 24) % 250);
    const ip = `${a === 127 ? 139 : a}.${b}.${c}.${d}`;
    if (isPublicIpv4(ip)) return ip;
  }
  return '45.86.10.2';
}

const CONSONANTS = ['b', 'c', 'd', 'f', 'g', 'h', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'w', 'z'];
const VOWELS = ['a', 'e', 'i', 'o', 'u'];
const PARTNER_SUFFIXES = ['net', 'corp', 'io', 'org', 'sys', 'com'];

/**
 * Bijective-style deterministic domain name for any off-map public IP,
 * using per-world shuffled syllables (mirrors Grey Hack's `IpGenerator.IPToUniqueName`).
 */
export function publicIpToPartnerDomain(townSeed: number, publicIp: string): string {
  const n = permuteUInt32(ipToUint32(publicIp), townSeed, 'partner-domain-v1');
  const cons = deriveShuffle(townSeed, CONSONANTS, 'cons');
  const vow = deriveShuffle(townSeed, VOWELS, 'vow');
  let v = n;
  let name = '';
  for (let i = 0; i < 6; i++) {
    const pool = i % 2 === 0 ? cons : vow;
    name += pool[v % pool.length];
    v = Math.floor(v / pool.length);
  }
  const tld = PARTNER_SUFFIXES[n % PARTNER_SUFFIXES.length];
  return `${name}.${tld}`;
}

/**
 * Constrained weighted table (mirrors Grey Hack's `rds.RDSTable`).
 * Supports `always`, `unique`, and weighted probability selection.
 */
export interface RdsEntry<T> {
  value: T;
  weight: number;
  always?: boolean;
  unique?: boolean;
}

export function rollRdsTable<T>(
  townSeed: number,
  entries: readonly RdsEntry<T>[],
  count: number,
  ...labels: (string | number)[]
): T[] {
  const result: T[] = [];
  const used = new Set<number>();

  for (let i = 0; i < entries.length && result.length < count; i++) {
    if (entries[i].always) {
      result.push(entries[i].value);
      if (entries[i].unique) used.add(i);
    }
  }

  let guard = 0;
  while (result.length < count && guard < count * 8 + 16) {
    guard++;
    const avail = entries
      .map((e, idx) => ({ e, idx }))
      .filter(({ e, idx }) => e.weight > 0 && !(e.unique && used.has(idx)));
    if (avail.length === 0) break;
    const totalW = avail.reduce((s, x) => s + x.e.weight, 0);
    let roll = deriveFloat(townSeed, ...labels, 'rds', guard) * totalW;
    let picked = avail[avail.length - 1];
    for (const item of avail) {
      roll -= item.e.weight;
      if (roll <= 0) {
        picked = item;
        break;
      }
    }
    result.push(picked.e.value);
    if (picked.e.unique) used.add(picked.idx);
  }

  return result;
}
