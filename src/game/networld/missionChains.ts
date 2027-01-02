/**
 * Truth-First Multi-Hop Mission Chain Injector.
 * Mirrors Grey Hack's `MissionGen` + `NetworkLan.ConfigureChainMission`:
 * - 8 procedural contract archetypes (4 Crooked, 4 Police)
 * - Injects `PreGenNpc` roles & `CompanionFileSpec` evidence files across 2–4 networks
 * - Resolves 100% of runtime tags ({STAGE_N_IP}, {STAGE_N_LOCAL}, {CULPRIT_MAIL}, {EVIDENCE_FILE})
 */

import { derivePick, deriveShuffle } from './worldSeed';
import type { TownNetWorld } from './townNet';
import type {
  BuildingNetwork,
  CompanionFileSpec,
  MissionArchetype,
  MissionChain,
  MissionStage,
  PreGenNpc,
} from './types';

export const CROOK_ARCHETYPES: readonly MissionArchetype[] = [
  'SABOTAGE',
  'FRAUD',
  'RANSOM',
  'CORPORATE_ESPIONAGE',
];

export const POLICE_ARCHETYPES: readonly MissionArchetype[] = [
  'EXTORTION',
  'IDENTITY_THEFT',
  'EVIDENCE_FABRICATION',
  'ACCESS_SALES',
];

function pickWorkHost(net: BuildingNetwork): string {
  const office = net.nodes.find((n) => n.zone === 'office' && (n.kind === 'computer' || n.kind === 'server'));
  if (office) return office.id;
  const dmz = net.nodes.find((n) => n.zone === 'dmz' && (n.kind === 'computer' || n.kind === 'server'));
  return dmz?.id ?? net.edgeRouterId;
}

/**
 * Generates and injects a deterministic 2–3 stage truth-first mission chain into `world`.
 * Optionally threads an off-map partner network as an intermediate hop for 40th-session depth.
 */
export function generateMissionChain(
  world: TownNetWorld,
  missionIndex: number,
  clientKind: 'crook' | 'police',
  includeOffMapHop = true,
): MissionChain {
  const seed = world.townSeed;
  const missionId = `m_${clientKind}_${missionIndex}`;
  const archetype = derivePick(
    seed,
    clientKind === 'crook' ? CROOK_ARCHETYPES : POLICE_ARCHETYPES,
    'mission-arch',
    missionId,
  );

  // Pick 2 distinct real Harbor City buildings (plus optional off-map partner of building 1)
  const candidates = deriveShuffle(
    seed,
    world.directory.filter((d) => !d.isOffMap),
    'mission-sites',
    missionId,
  );
  const netA = world.networksBySiteId[candidates[0].siteId];
  const netB = world.networksBySiteId[candidates[1].siteId];
  const chainNets: BuildingNetwork[] = [netA];
  if (includeOffMapHop && netA.partnerLinks.length > 0) {
    chainNets.push(world.getOrBuildPartner(netA.partnerLinks[0]));
  }
  chainNets.push(netB);

  const stages: MissionStage[] = chainNets.map((net, idx) => ({
    stageIndex: idx,
    siteId: net.directory.siteId,
    publicIp: net.directory.publicIp,
    targetHostId: pickWorkHost(net),
    objective:
      idx === 0
        ? `Find initial lead at ${net.directory.displayName}`
        : idx === chainNets.length - 1
          ? `Confirm culprit & collect proof at ${net.directory.displayName}`
          : `Trace partner relay at ${net.directory.domain}`,
  }));

  const guiltyNpc = netB.npcs[0];
  const victimNpc = netA.npcs[0];
  const preGenNpcs: PreGenNpc[] = [
    { npcId: victimNpc.id, siteId: netA.directory.siteId, role: 'victim' },
    { npcId: guiltyNpc.id, siteId: netB.directory.siteId, role: 'guilty' },
  ];

  const resolvedTags: Record<string, string> = {
    '{MISSION_ID}': missionId,
    '{ARCHETYPE}': archetype,
    '{VICTIM_NAME}': victimNpc.name,
    '{VICTIM_MAIL}': victimNpc.email,
    '{CULPRIT_NAME}': guiltyNpc.name,
    '{CULPRIT_MAIL}': guiltyNpc.email,
  };

  stages.forEach((st, idx) => {
    const net = chainNets[idx];
    const host = net.nodes.find((n) => n.id === st.targetHostId)!;
    resolvedTags[`{STAGE_${idx}_IP}`] = st.publicIp;
    resolvedTags[`{STAGE_${idx}_DOMAIN}`] = net.directory.domain;
    resolvedTags[`{STAGE_${idx}_LOCAL}`] = host.localIp;
  });

  const evidenceName = `case_${missionIndex}_${archetype.toLowerCase()}.txt`;
  resolvedTags['{EVIDENCE_FILE}'] = evidenceName;

  const companionFiles: CompanionFileSpec[] = stages.map((st, idx) => {
    const isLast = idx === stages.length - 1;
    const nextIp = !isLast ? resolvedTags[`{STAGE_${idx + 1}_IP}`] : resolvedTags['{STAGE_0_IP}'];
    const nextLocal = !isLast ? resolvedTags[`{STAGE_${idx + 1}_LOCAL}`] : resolvedTags['{STAGE_0_LOCAL}'];
    const content = isLast
      ? `PROOF [${archetype}]: ${guiltyNpc.name} (${guiltyNpc.email}) routed transfer from ${resolvedTags['{STAGE_0_IP}']} (${resolvedTags['{STAGE_0_LOCAL}']}) against ${victimNpc.name}.`
      : `LEAD [${archetype}]: Check relay ${nextIp} internal host ${nextLocal} regarding ${victimNpc.name} (${victimNpc.email}).`;

    const fileSpec: CompanionFileSpec = {
      siteId: st.siteId,
      hostId: st.targetHostId,
      fileName: isLast ? evidenceName : `lead_${missionIndex}_${idx}.txt`,
      path: `/Public/${isLast ? evidenceName : `lead_${missionIndex}_${idx}.txt`}`,
      minPrivilege: idx === 0 ? 'guest' : 'owner',
      content,
    };

    // Inject directly into the target host's filesystem
    const net = chainNets[idx];
    const host = net.nodes.find((n) => n.id === st.targetHostId);
    if (host && !host.files.some((f) => f.path === fileSpec.path)) {
      host.files.push({
        path: fileSpec.path,
        owner: 'keeper',
        minPrivilege: fileSpec.minPrivilege,
        content: fileSpec.content,
      });
    }
    return fileSpec;
  });

  return {
    missionId,
    clientKind,
    archetype,
    stages,
    preGenNpcs,
    companionFiles,
    resolvedTags,
  };
}
