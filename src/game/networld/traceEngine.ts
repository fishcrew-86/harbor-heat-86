/**
 * Dual-speed trace engine & log-believability auditor.
 * Mirrors Grey Hack's `AdminMonitor` (live countdown) + `PassiveTrace` (hop-by-hop log crawler).
 */

import type { BuildingNetwork, LogEntry, NetWorldDelta, TownBlock } from './types';

export interface ActiveTraceState {
  siteId: string;
  progress: number; // 0..100
  secPerHop: number; // 45s normal, 30s sharp Keeper
  hopsRemaining: number;
  paused: boolean;
}

export function createActiveTrace(network: BuildingNetwork, hopCount: number, existingProgress = 0): ActiveTraceState {
  const sharp = network.directory.sizeTier === 'BIG' || network.directory.isBigScore;
  return {
    siteId: network.directory.siteId,
    progress: Math.max(0, Math.min(100, existingProgress)),
    secPerHop: sharp ? 30 : 45,
    hopsRemaining: Math.max(1, hopCount),
    paused: false,
  };
}

/** Advances an active trace by `dtSec`. Returns true if the trace reached 100% (busted!). */
export function tickActiveTrace(trace: ActiveTraceState, dtSec: number): boolean {
  if (trace.paused || trace.progress >= 100) return trace.progress >= 100;
  const totalSec = trace.secPerHop * trace.hopsRemaining;
  trace.progress = Math.min(100, trace.progress + (dtSec / totalSec) * 100);
  return trace.progress >= 100;
}

export interface LogAuditResult {
  believable: boolean;
  reason?: string;
}

/**
 * Checks whether a log entry passes the Keeper's shift-end audit:
 * - Named person must exist in the building
 * - Must be on shift in that block
 * - Must NOT be on their break in that block (unless nobody else is listed)
 * - An unnamed fault line ("<unknown>") is NEVER believable
 */
export function auditLogEntry(network: BuildingNetwork, entry: LogEntry): LogAuditResult {
  if (!entry.actorName || entry.actorName === '<unknown>') {
    return { believable: false, reason: 'Log line has no believable name on it.' };
  }
  const npc = network.npcs.find((n) => n.name.toLowerCase() === entry.actorName.toLowerCase());
  if (!npc) {
    return { believable: false, reason: `${entry.actorName} does not work at ${network.directory.displayName}.` };
  }
  if (!npc.workBlocks.includes(entry.block)) {
    return { believable: false, reason: `${npc.name} was not in the building during ${entry.block}.` };
  }
  if (npc.breakBlock === entry.block) {
    return { believable: false, reason: `${npc.name} was on break during ${entry.block}.` };
  }
  return { believable: true };
}

/** Returns all NPCs who form a believable alibi for a given town block. */
export function findBelievableActors(network: BuildingNetwork, block: TownBlock): string[] {
  return network.npcs
    .filter((n) => n.workBlocks.includes(block) && n.breakBlock !== block)
    .map((n) => n.name);
}

/** Commits current trace progress into the compact `NetWorldDelta`. */
export function saveTraceToDelta(trace: ActiveTraceState, delta: NetWorldDelta): void {
  delta.traceProgressBySite[trace.siteId] = Math.round(trace.progress * 10) / 10;
}
