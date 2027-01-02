/**
 * Phase 1 CLI command interpreter & shareable Routines.
 * Strictly calls `NetWorldApi` (`intrinsics.ts`) so CLI commands, Routines,
 * and optional Step 10 scripts obey identical permissions, logs, and traces.
 */

import type { NetWorldApi } from './intrinsics';
import type { SessionContext } from './types';

export interface Routine {
  name: string;
  commands: string[]; // Max 8 commands, supports $1..$3 placeholders
}

export interface CliOutput {
  lines: string[];
  session: SessionContext;
  ok: boolean;
}

export function executeCliCommand(
  api: NetWorldApi,
  session: SessionContext,
  rawLine: string,
  nowSec = 0,
): CliOutput {
  const tokens = rawLine.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { lines: [], session, ok: true };
  const [cmd, ...args] = tokens;

  switch (cmd.toLowerCase()) {
    case 'dir':
    case 'directory': {
      const hits = api.searchDirectory(args.join(' '));
      if (hits.length === 0) return { lines: ['No matching buildings in Harbor City Directory.'], session, ok: true };
      const lines = hits.slice(0, 12).map(
        (h) => `${h.publicIp.padEnd(15)} ${h.displayName} (${h.district}) [${h.archetype}] ${h.domain}`,
      );
      if (hits.length > 12) lines.push(`... and ${hits.length - 12} more (narrow your search).`);
      return { lines, session, ok: true };
    }

    case 'connect': {
      const target = args[0];
      if (!target) return { lines: ['Usage: connect <ip|domain|siteId>'], session, ok: false };
      const net = api.resolveNetwork(target);
      if (!net) return { lines: [`Host unreachable: ${target}`], session, ok: false };
      const next: SessionContext = {
        ...session,
        siteId: net.directory.siteId,
        currentHostId: net.edgeRouterId,
        privilege: 'guest',
        routeHops: [...session.routeHops, net.directory.publicIp],
        physicalSiteNodeRef: null,
      };
      return {
        lines: [`Connected to ${net.directory.displayName} (${net.directory.publicIp}) as guest.`],
        session: next,
        ok: true,
      };
    }

    case 'scan': {
      const target = args[0] ?? session.siteId;
      const res = api.scanRouter(session, target);
      if (!res.ok) return { lines: [res.reason ?? 'Scan failed.'], session, ok: false };
      const lines = [
        `SCAN ${res.displayName} (${res.publicIp} / ${res.domain})`,
        `  Edge router: ${res.edgeRouterLib} ${res.edgeRouterVersion}`,
      ];
      if (res.portForwards && res.portForwards.length > 0) {
        for (const pf of res.portForwards) {
          lines.push(`  PORT ${pf.externalPort} -> ${pf.targetLocalIp}:${pf.internalPort} (${pf.serviceId}) [${pf.targetHostId}]`);
        }
      } else {
        lines.push('  No external port forwards.');
      }
      return { lines, session, ok: true };
    }

    case 'look': {
      const res = api.lookSubnet(session, args.includes('--xray'));
      if (!res.ok || !res.visibleNodes) return { lines: [res.reason ?? 'Look failed.'], session, ok: false };
      const lines = [`HOST: ${res.currentHost?.hostname} (${res.currentHost?.localIp}, ${session.privilege})`];
      for (const n of res.visibleNodes) {
        const mark = n.id === session.currentHostId ? '*' : ' ';
        const svcs = n.services.map((s) => `${s.lib}@${s.version}`).join(', ');
        lines.push(` ${mark} ${n.id} | ${n.kind.padEnd(9)} | ${n.localIp.padEnd(13)} | ${n.zone.padEnd(10)} | ${svcs}`);
      }
      if (res.blockedSubnets && res.blockedSubnets.length > 0) {
        lines.push(`Firewalled gateways: ${res.blockedSubnets.join(', ')}`);
      }
      return { lines, session, ok: true };
    }

    case 'try': {
      const [hostOrFault, maybeFault] = args;
      const targetHostId = maybeFault ? hostOrFault : session.currentHostId;
      const faultId = maybeFault ?? hostOrFault;
      if (!faultId) return { lines: ['Usage: try [hostId] <lib@version#index>'], session, ok: false };
      const res = api.overflow(session, targetHostId, faultId, nowSec);
      if (!res.ok || !res.newSession) return { lines: [res.reason ?? 'Exploit failed.'], session, ok: false };
      return {
        lines: [`SUCCESS: ${res.outcome} (${res.privilege}) on ${targetHostId}. Unnamed log line: ${res.logEntryId}`],
        session: res.newSession,
        ok: true,
      };
    }

    case 'go': {
      const targetHostId = args[0];
      if (!targetHostId) return { lines: ['Usage: go <hostId>'], session, ok: false };
      const res = api.pivot(session, targetHostId, nowSec);
      if (!res.ok || !res.newSession) return { lines: [res.reason ?? 'Pivot blocked.'], session, ok: false };
      return { lines: [`Moved to ${targetHostId} (guest).`], session: res.newSession, ok: true };
    }

    case 'login': {
      const [user, pass, targetHostId] = args;
      if (!user || pass === undefined) return { lines: ['Usage: login <user> <password> [hostId]'], session, ok: false };
      const res = api.login(session, targetHostId ?? session.currentHostId, user, pass);
      if (!res.ok || !res.newSession) return { lines: [res.reason ?? 'Login failed.'], session, ok: false };
      return { lines: [`Logged in as ${user} (${res.newSession.privilege}).`], session: res.newSession, ok: true };
    }

    case 'ls': {
      const res = api.ls(session);
      if (!res.ok || !res.files) return { lines: [res.reason ?? 'ls failed.'], session, ok: false };
      return { lines: res.files, session, ok: true };
    }

    case 'cat': {
      const path = args[0];
      if (!path) return { lines: ['Usage: cat <path>'], session, ok: false };
      const res = api.cat(session, path);
      if (!res.ok) return { lines: [res.reason ?? 'cat failed.'], session, ok: false };
      return { lines: (res.content ?? '').split('\n'), session, ok: true };
    }

    case 'name': {
      const [logId, ...nameParts] = args;
      const res = api.editLog(session, logId ?? '', nameParts.join(' '));
      return { lines: [res.ok ? `Updated log ${logId}.` : res.reason ?? 'Failed.'], session, ok: res.ok };
    }

    case 'erase': {
      const res = api.eraseLog(session, args[0] ?? '');
      return { lines: [res.ok ? `Erased log ${args[0]}.` : res.reason ?? 'Failed.'], session, ok: res.ok };
    }

    default:
      return { lines: [`Unknown command: ${cmd}`], session, ok: false };
  }
}

/** Runs a saved Routine (up to 8 commands), stopping at the first failed command. */
export function runRoutine(
  api: NetWorldApi,
  session: SessionContext,
  routine: Routine,
  params: string[] = [],
  nowSec = 0,
): CliOutput {
  let cur = session;
  const allLines: string[] = [];
  for (const raw of routine.commands.slice(0, 8)) {
    const expanded = raw.replace(/\$(\d)/g, (_, idx) => params[Number(idx) - 1] ?? '');
    const out = executeCliCommand(api, cur, expanded, nowSec);
    allLines.push(`> ${expanded}`, ...out.lines);
    cur = out.session;
    if (!out.ok) return { lines: allLines, session: cur, ok: false };
  }
  return { lines: allLines, session: cur, ok: true };
}
