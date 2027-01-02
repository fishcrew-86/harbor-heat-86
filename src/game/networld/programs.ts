/**
 * All 14 Hacker Programs + shared Tower RAM & Exploit-Slot runtime model.
 * Instant swap from your Notebook once you know a fault (zero recompile busywork).
 */

import type { ProgramId, ProgramSpec } from './types';

export const PROGRAM_CATALOG: Record<ProgramId, ProgramSpec> = {
  keylogger: {
    id: 'keylogger',
    name: 'Keylogger',
    ramGb: 1,
    mode: 'payload',
    acquire: 'buy',
    buildStep: 3,
    needsExploitSlot: true,
    summary: 'Quiet background process on an NPC PC; captures plaintext creds on their next shift login.',
  },
  mirror: {
    id: 'mirror',
    name: 'Mirror',
    ramGb: 2,
    mode: 'hybrid',
    acquire: 'buy',
    buildStep: 3,
    needsExploitSlot: true,
    summary: 'Streams a live low-res view of the target PC screen while the NPC works.',
  },
  trojan: {
    id: 'trojan',
    name: 'Trojan',
    ramGb: 2,
    mode: 'payload',
    acquire: 'buy',
    buildStep: 3,
    needsExploitSlot: false,
    summary: 'Bundles another payload inside a spoofed mail attachment; executes with the victim OWNER privilege.',
  },
  decoy: {
    id: 'decoy',
    name: 'Decoy',
    ramGb: 3,
    mode: 'tower',
    acquire: 'buy',
    buildStep: 5,
    needsExploitSlot: false,
    summary: 'Injects a forged hop pointing an active or passive trace at another opened building or the rival.',
  },
  puppet: {
    id: 'puppet',
    name: 'Puppet',
    ramGb: 4,
    mode: 'payload',
    acquire: 'buy',
    buildStep: 5,
    needsExploitSlot: true,
    summary: '3D-world actuator: toggle maglocks, shutters, lights, sprinklers, and PA speakers.',
  },
  sleeper: {
    id: 'sleeper',
    name: 'Sleeper',
    ramGb: 3,
    mode: 'payload',
    acquire: 'buy',
    buildStep: 5,
    needsExploitSlot: true,
    summary: 'Conditional one-shot trigger (IF event THEN action) so solo players can be in two places at once.',
  },
  hot_mic: {
    id: 'hot_mic',
    name: 'Hot Mic',
    ramGb: 2,
    mode: 'hybrid',
    acquire: 'buy',
    buildStep: 6,
    needsExploitSlot: true,
    summary: 'Taps room audio/subtitles via desk phone or PC mic and records NPC voice samples for Mimic.',
  },
  x_ray: {
    id: 'x_ray',
    name: 'X-Ray',
    ramGb: 3,
    mode: 'tower',
    acquire: 'buy',
    buildStep: 6,
    needsExploitSlot: false,
    summary: 'Deep-topology mapper revealing a building entire 1-3 tier subnet tree, firewalls, and IoT devices.',
  },
  badge_printer: {
    id: 'badge_printer',
    name: 'Badge Printer',
    ramGb: 2,
    mode: 'tower',
    acquire: 'buy',
    buildStep: 6,
    needsExploitSlot: false,
    summary: 'Turns a stolen employee badge record into a working physical 3D keycard at your Hideout Bay.',
  },
  time_slip: {
    id: 'time_slip',
    name: 'Time Slip',
    ramGb: 3,
    mode: 'payload',
    acquire: 'buy',
    buildStep: 6,
    needsExploitSlot: true,
    summary: 'Shifts a host system clock by 1-2 town blocks so log entries stamp under a different shift.',
  },
  burn: {
    id: 'burn',
    name: 'Burn',
    ramGb: 2,
    mode: 'payload',
    acquire: 'buy',
    buildStep: 6,
    needsExploitSlot: false,
    summary: 'Panic button: scrubs every file, process, shell link, and log line you touched and disconnects.',
  },
  mimic: {
    id: 'mimic',
    name: 'Mimic',
    ramGb: 6,
    mode: 'tower',
    acquire: 'steal',
    buildStep: 8,
    needsExploitSlot: false,
    summary: 'Synthesizes a live phone call to any 3D NPC in a colleague voice (requires Hot Mic sample).',
  },
  worm: {
    id: 'worm',
    name: 'Worm',
    ramGb: 8,
    mode: 'payload',
    acquire: 'steal',
    buildStep: 8,
    needsExploitSlot: true,
    summary: 'Self-propagates across internal subnets every 60s using its slotted exploit. Loud blitz tool.',
  },
  swarm: {
    id: 'swarm',
    name: 'Swarm',
    ramGb: 8,
    mode: 'tower',
    acquire: 'steal',
    buildStep: 9,
    needsExploitSlot: false,
    summary: 'Coordinates all held machines to DDoS a building off the net or veil traces during The Wire.',
  },
};

export const ALL_PROGRAM_IDS = Object.keys(PROGRAM_CATALOG) as ProgramId[];

export interface TowerState {
  ramCapacityGb: number; // 4 starter -> 32 maxed
  ownedPrograms: ProgramId[];
  knownFaultIds: string[];
  exploitSlots: Partial<Record<ProgramId, string>>;
  runningPrograms: { programId: ProgramId; targetHostId: string; startedAtSec: number }[];
}

export function createStarterTower(): TowerState {
  return {
    ramCapacityGb: 4,
    ownedPrograms: [],
    knownFaultIds: [],
    exploitSlots: {},
    runningPrograms: [],
  };
}

export function usedRamGb(tower: TowerState): number {
  return tower.runningPrograms.reduce((sum, r) => sum + PROGRAM_CATALOG[r.programId].ramGb, 0);
}

/** Instant exploit swap from your Notebook once you know the fault. */
export function swapProgramExploit(tower: TowerState, programId: ProgramId, faultId: string): { ok: boolean; reason?: string } {
  const spec = PROGRAM_CATALOG[programId];
  if (!spec.needsExploitSlot) {
    return { ok: false, reason: `${spec.name} does not use an exploit slot.` };
  }
  if (!tower.ownedPrograms.includes(programId)) {
    return { ok: false, reason: `You do not own ${spec.name}.` };
  }
  if (!tower.knownFaultIds.includes(faultId)) {
    return { ok: false, reason: `Fault ${faultId} is not in your Notebook yet.` };
  }
  tower.exploitSlots[programId] = faultId;
  return { ok: true };
}

export function canStartProgram(tower: TowerState, programId: ProgramId): { ok: boolean; reason?: string } {
  const spec = PROGRAM_CATALOG[programId];
  if (!tower.ownedPrograms.includes(programId)) {
    return { ok: false, reason: `Program not owned: ${spec.name}.` };
  }
  const free = tower.ramCapacityGb - usedRamGb(tower);
  if (spec.ramGb > free) {
    return { ok: false, reason: `Not enough RAM: ${spec.name} needs ${spec.ramGb} GB (${free} GB free of ${tower.ramCapacityGb} GB).` };
  }
  if (spec.needsExploitSlot && !tower.exploitSlots[programId]) {
    return { ok: false, reason: `${spec.name} needs an exploit slotted from your Notebook first.` };
  }
  return { ok: true };
}
