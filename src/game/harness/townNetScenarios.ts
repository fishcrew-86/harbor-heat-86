/**
 * Step 1 automated verification scenarios for `src/game/networld/`.
 * Checks 500 seeds for determinism, keyed epoch isolation, Town Directory completeness
 * & Front exclusion, subnet isolation, ForceRouterVulns, EnsureEasyNetworkHasPortForward,
 * solvability with/without faults, 100% chain tag resolution, 14-program RAM/exploit slots,
 * trace/log auditing, and CLI + Routines.
 */

import { HARBOR_CITY } from '../data/harborCity';
import {
  ALL_PROGRAM_IDS,
  auditLogEntry,
  buildTownNet,
  createActiveTrace,
  createEmptyDelta,
  createNetWorldApi,
  createStarterTower,
  depermuteUInt32,
  executeCliCommand,
  findBelievableActors,
  generateLibraryFaults,
  generateMissionChain,
  permuteUInt32,
  PROGRAM_CATALOG,
  runRoutine,
  swapProgramExploit,
  tickActiveTrace,
  type SessionContext,
} from '../networld';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const townNetScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'townNet: 500-seed determinism, epoch isolation, Town Directory & Front exclusion',
    run: () => {
      const frontNames = new Set(HARBOR_CITY.frontBusinesses.map((f) => f.name.toLowerCase()));

      // Bijective permutation roundtrip check
      for (let v = 0; v < 50; v++) {
        const x = (v * 2654435761) >>> 0;
        const p = permuteUInt32(x, 1986, 'partner-domain-v1');
        expect(depermuteUInt32(p, 1986, 'partner-domain-v1') === x, `Feistel roundtrip failed for ${x}`);
      }

      // 500 seeds: directory completeness, Front exclusion, subnet isolation, entry floor, chain tags
      for (let seed = 1; seed <= 500; seed++) {
        const world = buildTownNet(seed);
        expect(world.directory.length >= 40, `seed ${seed}: expected >=40 real buildings in directory, got ${world.directory.length}`);

        const seenIps = new Set<string>();
        for (const entry of world.directory) {
          expect(!seenIps.has(entry.publicIp), `seed ${seed}: duplicate public IP ${entry.publicIp}`);
          seenIps.add(entry.publicIp);
          expect(!frontNames.has(entry.displayName.toLowerCase()), `seed ${seed}: Front business leaked into directory: ${entry.displayName}`);
          expect(!entry.siteId.startsWith('bldg_front_'), `seed ${seed}: Front siteId leaked: ${entry.siteId}`);
          expect(!entry.siteId.startsWith('bldg_hideout_'), `seed ${seed}: Hideout leaked: ${entry.siteId}`);

          const net = world.networksBySiteId[entry.siteId];
          const edge = net.nodes.find((n) => n.id === net.edgeRouterId)!;

          // Subnet isolation invariant: NO restricted host directly port-forwarded on edge router
          for (const pf of edge.portForwards) {
            const target = net.nodes.find((n) => n.id === pf.targetHostId)!;
            expect(target.zone !== 'restricted', `seed ${seed}: restricted host ${target.id} externally port-forwarded on ${entry.siteId}`);
          }

          // EnsureEasyNetworkHasPortForward invariant
          if (entry.accessTier === 'EASY') {
            expect(edge.portForwards.length >= 1, `seed ${seed}: EASY building ${entry.siteId} missing external port forward`);
          }

          // ForceRouterVulns invariant
          const rSvc = edge.services[0];
          const rFaults = generateLibraryFaults(seed, rSvc.lib, rSvc.version);
          const hasEntryFault = rFaults.some(
            (f) => !f.preconditions.some((p) => p.kind === 'local_network') && (f.outcome === 'shell' || f.outcome === 'firewall_disable' || f.outcome === 'single_folder'),
          );
          expect(hasEntryFault, `seed ${seed}: router lib ${rSvc.lib}@${rSvc.version} missing entry fault`);
        }

        // Truth-first chain injection on every 5th seed (100 chains total)
        if (seed % 5 === 0) {
          const chain = generateMissionChain(world, seed, seed % 10 === 0 ? 'police' : 'crook', true);
          expect(chain.stages.length === 3, `seed ${seed}: expected 3-stage chain with off-map hop`);
          for (const [k, v] of Object.entries(chain.resolvedTags)) {
            expect(Boolean(v) && !v.includes('{'), `seed ${seed}: unresolved tag ${k}=${v}`);
          }
          for (const file of chain.companionFiles) {
            const net = world.networksBySiteId[file.siteId] ?? world.getOrBuildPartner(chain.stages.find((s) => s.siteId === file.siteId)!.publicIp);
            const host = net.nodes.find((n) => n.id === file.hostId);
            expect(Boolean(host?.files.some((f) => f.path === file.path)), `seed ${seed}: companion file missing on ${file.hostId}`);
          }
        }
      }

      // Determinism & keyed epoch isolation check
      const baseA = buildTownNet(8601);
      const baseB = buildTownNet(8601);
      expect(JSON.stringify(baseA.directory) === JSON.stringify(baseB.directory), 'same seed must produce identical directory');

      const delta = createEmptyDelta();
      delta.epochs['bldg_jewelry_exchange'] = 1;
      const rotated = buildTownNet(8601, delta);
      expect(rotated.networksBySiteId['bldg_jewelry_exchange'].seed !== baseA.networksBySiteId['bldg_jewelry_exchange'].seed, 'epoch bump must rotate target building');
      expect(
        JSON.stringify(rotated.networksBySiteId['bldg_police_hq']) === JSON.stringify(baseA.networksBySiteId['bldg_police_hq']),
        'rotating Gem Exchange epoch must NOT reshuffle Police HQ',
      );
    },
  },
  {
    name: 'townNet: intrinsics seam, CLI, Routines, 14 programs, trace & log audit',
    run: () => {
      const world = buildTownNet(1986);
      const delta = createEmptyDelta();
      const api = createNetWorldApi(world, delta);

      // Search Town Directory for Gem Exchange
      const gemHits = api.searchDirectory('Gem Exchange');
      expect(gemHits.length === 1 && gemHits[0].siteId === 'bldg_jewelry_exchange', 'Town Directory must find Harbor Gem Exchange');

      // CLI + Routine flow
      let session: SessionContext = {
        actorId: 'peer_noah',
        siteId: 'bldg_jewelry_exchange',
        currentHostId: 'bldg_jewelry_exchange_r0',
        privilege: 'guest',
        routeHops: ['home_tower'],
        currentBlock: 'morning',
        physicalSiteNodeRef: null,
      };

      const scanOut = executeCliCommand(api, session, `scan ${gemHits[0].publicIp}`);
      expect(scanOut.ok && scanOut.lines.some((l) => l.includes('kernel_router.so')), 'scan should list edge router library');

      const routineOut = runRoutine(api, session, {
        name: 'recon',
        commands: ['connect $1', 'look', 'ls'],
      }, [gemHits[0].publicIp]);
      expect(routineOut.ok && routineOut.lines.some((l) => l.includes('/Public/notice.txt')), 'routine should connect, look, and ls');
      session = routineOut.session;

      // Solvability with ALL faults patched (via NPC password) + with faults active
      const gemNet = world.networksBySiteId['bldg_jewelry_exchange'];
      const keeperNpc = gemNet.npcs.find((n) => n.id === gemNet.keeperNpcId)!;
      const loginRes = api.login(session, gemNet.edgeRouterId, 'keeper', keeperNpc.emailPass);
      expect(loginRes.ok && loginRes.newSession?.privilege === 'keeper', 'keeper password must work even if all faults are patched');

      // Fault execution writes an unnamed log line that fails audit until spoofed with a believable NPC
      const edge = gemNet.nodes.find((n) => n.id === gemNet.edgeRouterId)!;
      const entryFault = api.listFaultsForLib(edge.services[0].lib, edge.services[0].version).find(
        (f) => f.preconditions.length === 0,
      )!;
      expect(Boolean(entryFault), 'Gem Exchange edge router must have a 0-precondition entry fault');
      const ov = api.overflow(session, edge.id, entryFault.id, 100);
      expect(ov.ok && Boolean(ov.logEntryId), 'overflow should succeed and record unnamed log line');

      const rawLog = edge.logs.find((l) => l.id === ov.logEntryId)!;
      expect(!auditLogEntry(gemNet, rawLog).believable, 'unnamed fault log line must fail Keeper audit');

      const believable = findBelievableActors(gemNet, session.currentBlock);
      expect(believable.length >= 1, 'morning block should have >=1 believable staff member');
      expect(api.editLog(session, rawLog.id, believable[0]).ok, 'editLog should spoof actor name');
      expect(auditLogEntry(gemNet, rawLog).believable, 'spoofed log with on-shift non-break NPC must pass audit');

      // Active trace countdown & pause
      const trace = createActiveTrace(gemNet, 2);
      expect(!tickActiveTrace(trace, 20), '20s should not finish 2-hop sharp trace (60s total)');
      trace.paused = true;
      const pBefore = trace.progress;
      tickActiveTrace(trace, 30);
      expect(trace.progress === pBefore, 'paused trace must not advance');

      // All 14 Programs catalog, RAM budget & instant Notebook exploit swap
      expect(ALL_PROGRAM_IDS.length === 14, 'must define all 14 programs');
      const stealOnly = ALL_PROGRAM_IDS.filter((id) => PROGRAM_CATALOG[id].acquire === 'steal');
      expect(stealOnly.length === 3, 'exactly 3 endgame programs must be steal-only (Mimic, Worm, Swarm)');

      const tower = createStarterTower();
      tower.ownedPrograms.push('keylogger', 'puppet');
      tower.knownFaultIds.push(entryFault.id);
      expect(swapProgramExploit(tower, 'keylogger', entryFault.id).ok, 'instant Notebook exploit swap should succeed');
      expect(api.runProgram(session, tower, 'keylogger', edge.id, 100).ok, 'Keylogger (1 GB) fits in 4 GB starter tower');
      expect(swapProgramExploit(tower, 'puppet', entryFault.id).ok, 'slot Puppet');
      expect(!api.runProgram(session, tower, 'puppet', edge.id, 100).ok, 'Puppet (4 GB) must be rejected when only 3 GB RAM free');
    },
  },
];
