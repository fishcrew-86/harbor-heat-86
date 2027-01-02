/**
 * Versioned Library Fault generator & deterministic evaluator.
 * Mirrors Grey Hack's `Library` + `Vulnerabilidad` (`Required` x `HackResult`),
 * including `ForceRouterVulns` solvability floor and zero-day generation.
 */

import { deriveFloat, deriveInt, derivePick, deriveUInt32 } from './worldSeed';
import type {
  BuildingNetwork,
  FaultOutcome,
  FaultPrecondition,
  LibraryFault,
  NetWorldDelta,
  PrivilegeLevel,
  ServiceId,
  SessionContext,
  SubnetNode,
} from './types';

export const SERVICE_LIB_MAP: Record<ServiceId, string> = {
  routeros: 'kernel_router.so',
  ssh: 'libssh.so',
  ftp: 'libftp.so',
  http: 'libhttp.so',
  smtp: 'libsmtp.so',
  employees_db: 'libempdb.so',
  criminals_db: 'libcrimdb.so',
  bank_db: 'libbank.so',
  cam: 'libcam.so',
  rshell: 'librshell.so',
  smartappliance: 'libiot.so',
  adb: 'libadb.so',
};

export const LIB_VERSIONS = ['1.0.2', '1.2.4', '2.0.1', '2.3.0', '3.1.0', '3.4.2'] as const;

const NORMAL_OUTCOMES: readonly FaultOutcome[] = [
  'shell',
  'computer',
  'single_folder',
  'change_pass',
  'firewall_disable',
  'override_settings',
  'device_control',
];

const ROUTER_OUTCOMES: readonly FaultOutcome[] = [
  'shell',
  'firewall_disable',
  'override_settings',
  'single_folder',
];

function rollPrivilege(townSeed: number, hiddenZone: boolean, ...labels: (string | number)[]): PrivilegeLevel {
  const r = deriveFloat(townSeed, ...labels, 'priv');
  if (hiddenZone) {
    if (r < 0.35) return 'keeper';
    if (r < 0.8) return 'owner';
    return 'guest';
  }
  if (r < 0.12) return 'keeper';
  if (r < 0.52) return 'owner';
  return 'guest';
}

function rollPrecondition(
  townSeed: number,
  isRouter: boolean,
  lib: string,
  idx: number,
  ...labels: (string | number)[]
): FaultPrecondition {
  const r = deriveInt(townSeed, 0, 6, ...labels, 'req', idx);
  if (isRouter) {
    if (r === 0) return { kind: 'port_forward', minCount: 1 };
    if (r === 1) return { kind: 'conn_gateway', minDevices: 2 };
    if (r === 2) return { kind: 'active_user', role: 'any' };
    if (r === 3) return { kind: 'local_network' };
    return { kind: 'path_exist', path: '/etc/router.conf' };
  }
  switch (r) {
    case 0:
      return { kind: 'local_network' };
    case 1:
      return { kind: 'active_user', role: derivePick(townSeed, ['any', 'owner', 'guest'] as const, ...labels, 'role', idx) };
    case 2:
      return { kind: 'min_accounts', count: deriveInt(townSeed, 1, 2, ...labels, 'acct', idx) };
    case 3:
      return {
        kind: 'library_dep',
        lib: lib === 'libssh.so' ? 'libhttp.so' : 'libssh.so',
        minVersion: '1.0.2',
      };
    case 4:
      return { kind: 'path_exist', path: '/var/system.log' };
    case 5:
      return { kind: 'port_forward', minCount: 1 };
    default:
      return { kind: 'conn_gateway', minDevices: 1 };
  }
}

/**
 * Generates deterministic faults for a `(lib, version)` pair across the entire town.
 * Enforces `ForceRouterVulns` so `kernel_router.so` always has at least one externally
 * usable entry fault with 0 preconditions (guaranteeing no dead-end RNG).
 */
export function generateLibraryFaults(townSeed: number, lib: string, version: string): LibraryFault[] {
  const isRouter = lib === 'kernel_router.so';
  const count = deriveInt(townSeed, 2, 4, 'lib-fault-count', lib, version);
  const faults: LibraryFault[] = [];

  for (let i = 0; i < count; i++) {
    const hiddenZone = i === count - 1;
    const memAddr = '0x' + deriveUInt32(townSeed, 'memzone', lib, version, i).toString(16).padStart(8, '0');
    const reqCount = deriveInt(townSeed, 0, hiddenZone ? 2 : 1, 'req-count', lib, version, i);
    const preconditions: FaultPrecondition[] = [];
    for (let r = 0; r < reqCount; r++) {
      const cond = rollPrecondition(townSeed, isRouter, lib, r, 'fault', lib, version, i);
      if (!preconditions.some((p) => p.kind === cond.kind)) {
        preconditions.push(cond);
      }
    }
    const outcome = isRouter
      ? derivePick(townSeed, ROUTER_OUTCOMES, 'outcome', lib, version, i)
      : derivePick(townSeed, NORMAL_OUTCOMES, 'outcome', lib, version, i);
    const privilege = rollPrivilege(townSeed, hiddenZone, 'fault', lib, version, i);
    faults.push({
      id: `${lib}@${version}#${i}`,
      lib,
      version,
      memZone: memAddr,
      hiddenZone,
      preconditions,
      outcome,
      privilege,
      zeroDay: hiddenZone,
    });
  }

  // ForceRouterVulns invariant: router library always has >=1 entry fault usable without local_network
  if (isRouter) {
    const hasEntry = faults.some(
      (f) => !f.preconditions.some((p) => p.kind === 'local_network') && (f.outcome === 'shell' || f.outcome === 'firewall_disable' || f.outcome === 'single_folder'),
    );
    if (!hasEntry && faults.length > 0) {
      faults[0] = {
        ...faults[0],
        preconditions: [],
        outcome: 'shell',
        privilege: 'guest',
        zeroDay: false,
      };
    }
  }

  return faults;
}

export interface FaultEvalResult {
  ok: boolean;
  reason?: string;
  outcome?: FaultOutcome;
  privilege?: PrivilegeLevel;
}

export function isFaultPatched(siteId: string, faultId: string, delta?: NetWorldDelta): boolean {
  if (!delta) return false;
  if (delta.townWidePatchedFaults.includes(faultId)) return true;
  return (delta.patchedFaultsBySite[siteId] ?? []).includes(faultId);
}

/**
 * Deterministically evaluates whether a fault fires against `target` in `network`
 * given the caller's `SessionContext` and live `NetWorldDelta`.
 * Never fails by luck; always reports the exact precondition that failed.
 */
export function evaluateFault(
  network: BuildingNetwork,
  target: SubnetNode,
  fault: LibraryFault,
  ctx: SessionContext,
  delta?: NetWorldDelta,
): FaultEvalResult {
  const hasLib = target.services.some((s) => s.lib === fault.lib && s.version === fault.version && !s.closed);
  if (!hasLib) {
    return { ok: false, reason: `Target does not run open ${fault.lib} ${fault.version}.` };
  }
  if (isFaultPatched(network.directory.siteId, fault.id, delta)) {
    return { ok: false, reason: `Patched: ${fault.id} is fixed on this host.` };
  }

  const callerHost = network.nodes.find((n) => n.id === ctx.currentHostId) ?? null;
  const edgeRouter = network.nodes.find((n) => n.id === network.edgeRouterId);

  for (const cond of fault.preconditions) {
    switch (cond.kind) {
      case 'local_network': {
        const insideSameLan =
          ctx.physicalSiteNodeRef !== null ||
          (callerHost !== null && callerHost.subnetCidr === target.subnetCidr);
        if (!insideSameLan) {
          return { ok: false, reason: 'Requires LOCAL_NETWORK: pivot into this subnet or plant a shell stick first.' };
        }
        break;
      }
      case 'port_forward': {
        const fwdCount = (target.kind === 'router' ? target.portForwards : edgeRouter?.portForwards ?? []).length;
        if (fwdCount < cond.minCount) {
          return { ok: false, reason: `Requires at least ${cond.minCount} port forward(s) on router.` };
        }
        break;
      }
      case 'conn_gateway': {
        const children = network.nodes.filter((n) => n.parentId === target.id || n.parentId === target.parentId).length;
        if (children < cond.minDevices) {
          return { ok: false, reason: `Requires at least ${cond.minDevices} device(s) connected to gateway.` };
        }
        break;
      }
      case 'library_dep': {
        const depOk = target.services.some((s) => s.lib === cond.lib && s.version >= cond.minVersion);
        if (!depOk) {
          return { ok: false, reason: `Requires ${cond.lib} >= ${cond.minVersion} installed on target.` };
        }
        break;
      }
      case 'active_user': {
        const activeNpcs = network.npcs.filter(
          (npc) => npc.workBlocks.includes(ctx.currentBlock) && npc.breakBlock !== ctx.currentBlock,
        );
        const targetOwnerActive = target.ownerNpcId
          ? activeNpcs.some((n) => n.id === target.ownerNpcId)
          : activeNpcs.length > 0;
        if (cond.role === 'owner' && !targetOwnerActive) {
          return { ok: false, reason: 'Requires OWNER_ACTIVE: owner is not at their desk in this block.' };
        }
        if (cond.role === 'keeper' && !activeNpcs.some((n) => n.id === network.keeperNpcId)) {
          return { ok: false, reason: 'Requires KEEPER_ACTIVE: sysadmin is off shift in this block.' };
        }
        if ((cond.role === 'any' || cond.role === 'guest') && activeNpcs.length === 0) {
          return { ok: false, reason: 'Requires an active user logged on in this block.' };
        }
        break;
      }
      case 'min_accounts': {
        if (target.users.length < cond.count) {
          return { ok: false, reason: `Requires at least ${cond.count} registered user account(s).` };
        }
        break;
      }
      case 'path_exist': {
        if (!target.files.some((f) => f.path === cond.path)) {
          return { ok: false, reason: `Requires path ${cond.path} to exist on target.` };
        }
        break;
      }
    }
  }

  return { ok: true, outcome: fault.outcome, privilege: fault.privilege };
}
