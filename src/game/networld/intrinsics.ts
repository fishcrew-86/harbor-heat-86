/**
 * The Option C Capability Seam (`intrinsics.ts`).
 *
 * Single authoritative API mirroring Grey Hack's `*Intrinsics` classes.
 * Built-in CLI commands, clickable terminal UI, Routines, the 14 Programs,
 * the AI Rival, AND the optional Step 10 scripting VM all call this exact layer.
 */

import { evaluateFault, generateLibraryFaults } from './faults';
import { hasPrivilege, listReadableFiles, readHostFile } from './osSim';
import { canStartProgram, PROGRAM_CATALOG, type TowerState } from './programs';
import { searchTownDirectory, type TownNetWorld } from './townNet';
import type {
  BuildingNetwork,
  FaultOutcome,
  LibraryFault,
  NetWorldDelta,
  PortForward,
  PrivilegeLevel,
  ProgramId,
  RunningService,
  SessionContext,
  SubnetNode,
  TownDirectoryEntry,
} from './types';

export interface ScanResult {
  ok: boolean;
  reason?: string;
  publicIp?: string;
  domain?: string;
  displayName?: string;
  edgeRouterLib?: string;
  edgeRouterVersion?: string;
  portForwards?: PortForward[];
  hostServices?: RunningService[];
}

export interface LookResult {
  ok: boolean;
  reason?: string;
  currentHost?: SubnetNode;
  visibleNodes?: SubnetNode[];
  blockedSubnets?: string[];
}

export interface OverflowResult {
  ok: boolean;
  reason?: string;
  outcome?: FaultOutcome;
  privilege?: PrivilegeLevel;
  newSession?: SessionContext;
  logEntryId?: string;
}

export interface NetWorldApi {
  searchDirectory(query: string): TownDirectoryEntry[];
  resolveNetwork(ipOrDomainOrSiteId: string): BuildingNetwork | null;
  scanRouter(ctx: SessionContext, target: string): ScanResult;
  lookSubnet(ctx: SessionContext, fullXRay?: boolean): LookResult;
  listFaultsForLib(lib: string, version: string): LibraryFault[];
  overflow(ctx: SessionContext, targetHostId: string, faultId: string, nowSec?: number): OverflowResult;
  login(ctx: SessionContext, targetHostId: string, username: string, password: string): { ok: boolean; reason?: string; newSession?: SessionContext };
  pivot(ctx: SessionContext, targetHostId: string, nowSec?: number): { ok: boolean; reason?: string; newSession?: SessionContext };
  ls(ctx: SessionContext): { ok: boolean; files?: string[]; reason?: string };
  cat(ctx: SessionContext, path: string): { ok: boolean; content?: string; reason?: string };
  editLog(ctx: SessionContext, logId: string, spoofName?: string): { ok: boolean; reason?: string };
  eraseLog(ctx: SessionContext, logId: string): { ok: boolean; reason?: string };
  plantRshell(ctx: SessionContext, nowSec: number, durationSec?: number): { ok: boolean; reason?: string };
  runProgram(ctx: SessionContext, tower: TowerState, programId: ProgramId, targetHostId: string, nowSec: number): { ok: boolean; reason?: string; note?: string };
}

function isFirewallActive(siteId: string, node: SubnetNode, delta: NetWorldDelta, nowSec: number): boolean {
  return node.firewallRules.some((r) => {
    if (r.action !== 'DENY') return false;
    const key = `${siteId}:${r.id}`;
    const disabledUntil = delta.disabledFirewalls[key];
    return !(disabledUntil !== undefined && disabledUntil > nowSec);
  });
}

export function createNetWorldApi(world: TownNetWorld, delta: NetWorldDelta): NetWorldApi {
  function resolveNetwork(query: string): BuildingNetwork | null {
    const q = query.trim().toLowerCase();
    if (world.networksBySiteId[query]) return world.networksBySiteId[query];
    if (world.siteIdByPublicIp[query]) return world.networksBySiteId[world.siteIdByPublicIp[query]];
    const dir = world.directory.find(
      (d) => d.domain.toLowerCase() === q || d.displayName.toLowerCase() === q || d.siteId.toLowerCase() === q,
    );
    if (dir) return world.networksBySiteId[dir.siteId];
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(q)) {
      return world.getOrBuildPartner(q);
    }
    return null;
  }

  function getHost(net: BuildingNetwork, hostId: string): SubnetNode | null {
    return net.nodes.find((n) => n.id === hostId) ?? null;
  }

  return {
    searchDirectory(query: string): TownDirectoryEntry[] {
      return searchTownDirectory(world.directory, query);
    },

    resolveNetwork,

    scanRouter(_ctx: SessionContext, target: string): ScanResult {
      const net = resolveNetwork(target);
      if (!net) return { ok: false, reason: `Unknown host or domain: ${target}` };
      const router = getHost(net, net.edgeRouterId)!;
      const rSvc = router.services[0];
      return {
        ok: true,
        publicIp: net.directory.publicIp,
        domain: net.directory.domain,
        displayName: net.directory.displayName,
        edgeRouterLib: rSvc?.lib,
        edgeRouterVersion: rSvc?.version,
        portForwards: router.portForwards.slice(),
        hostServices: router.services.slice(),
      };
    },

    lookSubnet(ctx: SessionContext, fullXRay = false): LookResult {
      const net = resolveNetwork(ctx.siteId);
      if (!net) return { ok: false, reason: `Not connected to a valid network (${ctx.siteId}).` };
      const cur = getHost(net, ctx.currentHostId);
      if (!cur) return { ok: false, reason: `Current host ${ctx.currentHostId} not found.` };

      if (fullXRay) {
        return { ok: true, currentHost: cur, visibleNodes: net.nodes.slice(), blockedSubnets: [] };
      }

      // Show nodes in current subnet + direct parent/child gateways
      const visible = net.nodes.filter(
        (n) =>
          n.subnetCidr === cur.subnetCidr ||
          n.id === cur.parentId ||
          n.parentId === cur.id ||
          (cur.parentId !== null && n.parentId === cur.parentId),
      );
      const blockedSubnets = net.nodes
        .filter((n) => n.kind === 'router' && n.id !== cur.id && n.firewallRules.some((r) => r.action === 'DENY'))
        .map((n) => `${n.hostname} (${n.subnetCidr})`);
      return { ok: true, currentHost: cur, visibleNodes: visible, blockedSubnets };
    },

    listFaultsForLib(lib: string, version: string): LibraryFault[] {
      return generateLibraryFaults(world.townSeed, lib, version);
    },

    overflow(ctx: SessionContext, targetHostId: string, faultId: string, nowSec = 0): OverflowResult {
      const net = resolveNetwork(ctx.siteId);
      if (!net) return { ok: false, reason: `Network not found: ${ctx.siteId}` };
      const target = getHost(net, targetHostId);
      if (!target) return { ok: false, reason: `Host not found: ${targetHostId}` };

      const [libVer] = faultId.split('#');
      const [lib, version] = libVer.split('@');
      if (!lib || !version) return { ok: false, reason: `Invalid fault id: ${faultId}` };

      const faults = generateLibraryFaults(world.townSeed, lib, version);
      const fault = faults.find((f) => f.id === faultId);
      if (!fault) return { ok: false, reason: `Unknown fault: ${faultId}` };

      const evalRes = evaluateFault(net, target, fault, ctx, delta);
      if (!evalRes.ok || !evalRes.outcome || !evalRes.privilege) {
        return { ok: false, reason: evalRes.reason ?? 'Exploit failed.' };
      }

      // Record an unnamed fault log line on the target host
      const logEntryId = `${target.id}_log_${target.logs.length}`;
      target.logs.push({
        id: logEntryId,
        block: ctx.currentBlock,
        actorName: '<unknown>',
        sourceIp: ctx.routeHops[ctx.routeHops.length - 1] ?? '0.0.0.0',
        action: `overflow:${fault.id}`,
      });

      if (evalRes.outcome === 'firewall_disable') {
        for (const r of target.firewallRules) {
          delta.disabledFirewalls[`${net.directory.siteId}:${r.id}`] = nowSec + 600;
        }
      }

      const newSession: SessionContext = {
        ...ctx,
        currentHostId: target.id,
        privilege: evalRes.privilege,
      };
      return {
        ok: true,
        outcome: evalRes.outcome,
        privilege: evalRes.privilege,
        newSession,
        logEntryId,
      };
    },

    login(ctx: SessionContext, targetHostId: string, username: string, password: string) {
      const net = resolveNetwork(ctx.siteId);
      if (!net) return { ok: false, reason: `Network not found: ${ctx.siteId}` };
      const target = getHost(net, targetHostId);
      if (!target) return { ok: false, reason: `Host not found: ${targetHostId}` };
      const user = target.users.find((u) => u.username.toLowerCase() === username.toLowerCase());
      if (!user) return { ok: false, reason: `Unknown user: ${username}` };
      const expected = delta.changedPasswords[target.id]?.[user.username] ?? user.password;
      if (expected !== password) return { ok: false, reason: 'Incorrect password.' };

      const actorLabel = net.npcs.find((n) => n.id === user.npcId)?.name ?? user.username;
      target.logs.push({
        id: `${target.id}_log_${target.logs.length}`,
        block: ctx.currentBlock,
        actorName: actorLabel,
        sourceIp: ctx.routeHops[ctx.routeHops.length - 1] ?? target.localIp,
        action: 'login',
      });

      return {
        ok: true,
        newSession: {
          ...ctx,
          currentHostId: target.id,
          privilege: user.privilege,
        },
      };
    },

    pivot(ctx: SessionContext, targetHostId: string, nowSec = 0) {
      const net = resolveNetwork(ctx.siteId);
      if (!net) return { ok: false, reason: `Network not found: ${ctx.siteId}` };
      const cur = getHost(net, ctx.currentHostId);
      const target = getHost(net, targetHostId);
      if (!cur || !target) return { ok: false, reason: 'Host not found.' };

      // Check if crossing into a firewalled router/subnet
      const gate = target.kind === 'router' ? target : target.parentId ? getHost(net, target.parentId) : null;
      if (gate && gate.subnetCidr !== cur.subnetCidr && isFirewallActive(net.directory.siteId, gate, delta, nowSec)) {
        if (ctx.physicalSiteNodeRef === null && !hasPrivilege(ctx.privilege, 'keeper')) {
          return {
            ok: false,
            reason: `Blocked by hardware firewall on ${gate.hostname} (${gate.subnetCidr}). Drop firewall, climb to keeper, or connect inside.`,
          };
        }
      }

      return {
        ok: true,
        newSession: {
          ...ctx,
          currentHostId: target.id,
          privilege: 'guest',
        },
      };
    },

    ls(ctx: SessionContext) {
      const net = resolveNetwork(ctx.siteId);
      const host = net ? getHost(net, ctx.currentHostId) : null;
      if (!host) return { ok: false, reason: 'Not connected to a host.' };
      return { ok: true, files: listReadableFiles(host, ctx.privilege).map((f) => f.path) };
    },

    cat(ctx: SessionContext, path: string) {
      const net = resolveNetwork(ctx.siteId);
      const host = net ? getHost(net, ctx.currentHostId) : null;
      if (!host) return { ok: false, reason: 'Not connected to a host.' };
      return readHostFile(host, path, ctx.privilege);
    },

    editLog(ctx: SessionContext, logId: string, spoofName?: string) {
      const net = resolveNetwork(ctx.siteId);
      const host = net ? getHost(net, ctx.currentHostId) : null;
      if (!host) return { ok: false, reason: 'Not connected to a host.' };
      const entry = host.logs.find((l) => l.id === logId);
      if (!entry) return { ok: false, reason: `Log line not found: ${logId}` };
      if (!spoofName) return { ok: false, reason: 'Provide a name to put on the log line.' };
      entry.actorName = spoofName;
      entry.spoofedByPeer = ctx.actorId;
      (delta.spoofedLogs[host.id] ??= []).push({ logId, actorName: spoofName });
      return { ok: true };
    },

    eraseLog(ctx: SessionContext, logId: string) {
      const net = resolveNetwork(ctx.siteId);
      const host = net ? getHost(net, ctx.currentHostId) : null;
      if (!host) return { ok: false, reason: 'Not connected to a host.' };
      if (!hasPrivilege(ctx.privilege, 'keeper')) {
        return { ok: false, reason: 'Permission denied: erasing log lines requires keeper privilege.' };
      }
      const idx = host.logs.findIndex((l) => l.id === logId);
      if (idx === -1) return { ok: false, reason: `Log line not found: ${logId}` };
      host.logs.splice(idx, 1);
      (delta.erasedLogs[host.id] ??= []).push(logId);
      return { ok: true };
    },

    plantRshell(ctx: SessionContext, nowSec: number, durationSec = 1800) {
      const net = resolveNetwork(ctx.siteId);
      const host = net ? getHost(net, ctx.currentHostId) : null;
      if (!host) return { ok: false, reason: 'Not connected to a host.' };
      delta.plantedRshells[net!.directory.siteId] = {
        hostId: host.id,
        ownerPeerId: ctx.actorId,
        expiresAtSec: nowSec + durationSec,
      };
      return { ok: true };
    },

    runProgram(ctx: SessionContext, tower: TowerState, programId: ProgramId, targetHostId: string, nowSec: number) {
      const check = canStartProgram(tower, programId);
      if (!check.ok) return check;
      const spec = PROGRAM_CATALOG[programId];
      tower.runningPrograms.push({ programId, targetHostId, startedAtSec: nowSec });
      return { ok: true, note: `${spec.name} started (${spec.ramGb} GB RAM) on ${targetHostId}.` };
    },
  };
}
