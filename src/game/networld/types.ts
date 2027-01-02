/**
 * Core data types for Harbor Heat '86 procedural town networks (Option C).
 * Headless-safe: zero Three.js or DOM imports.
 */

export type BuildingArchetype =
  | 'precinct'
  | 'bank'
  | 'gem_exchange'
  | 'casino'
  | 'lab'
  | 'gallery'
  | 'freight'
  | 'telecom'
  | 'shop'
  | 'home'
  | 'offmap_partner';

export type SizeTier = 'SMALL' | 'MED' | 'BIG';
export type AccessTier = 'EASY' | 'NORMAL';
export type PrivilegeLevel = 'guest' | 'owner' | 'keeper';

export type DeviceKind =
  | 'router'
  | 'switch'
  | 'computer'
  | 'server'
  | 'camera'
  | 'printer'
  | 'appliance'
  | 'phone';

export type SubnetZone = 'dmz' | 'office' | 'restricted';

export type ServiceId =
  | 'routeros'
  | 'ssh'
  | 'ftp'
  | 'http'
  | 'smtp'
  | 'employees_db'
  | 'criminals_db'
  | 'bank_db'
  | 'cam'
  | 'rshell'
  | 'smartappliance'
  | 'adb';

export type TownBlock = 'morning' | 'midday' | 'afternoon' | 'evening' | 'late' | 'night';

export type FaultPrecondition =
  | { kind: 'local_network' }
  | { kind: 'port_forward'; minCount: number }
  | { kind: 'conn_gateway'; minDevices: number }
  | { kind: 'library_dep'; lib: string; minVersion: string }
  | { kind: 'active_user'; role: 'any' | 'owner' | 'keeper' | 'guest' }
  | { kind: 'min_accounts'; count: number }
  | { kind: 'path_exist'; path: string };

export type FaultOutcome =
  | 'shell'
  | 'computer'
  | 'single_folder'
  | 'change_pass'
  | 'firewall_disable'
  | 'override_settings'
  | 'device_control';

export interface LibraryFault {
  id: string;
  lib: string;
  version: string;
  memZone: string;
  hiddenZone: boolean;
  preconditions: FaultPrecondition[];
  outcome: FaultOutcome;
  privilege: PrivilegeLevel;
  zeroDay?: boolean;
}

export interface RunningService {
  id: ServiceId;
  lib: string;
  version: string;
  port: number;
  closed: boolean;
  dbFile?: string;
}

export interface FirewallRule {
  id: string;
  action: 'DENY' | 'ALLOW';
  direction: 'IN' | 'OUT';
  port: number | '*';
  targetSubnet?: SubnetZone;
  disabledUntilSec?: number;
}

export interface PortForward {
  externalPort: number;
  targetHostId: string;
  targetLocalIp: string;
  internalPort: number;
  serviceId: ServiceId;
}

export interface HostUser {
  username: string;
  password: string;
  privilege: PrivilegeLevel;
  npcId: string | null;
  passwordHint: string;
}

export interface FsFile {
  path: string;
  owner: string;
  minPrivilege: PrivilegeLevel;
  content: string;
  encrypted?: boolean;
  encryptionKey?: string;
}

export interface LogEntry {
  id: string;
  block: TownBlock;
  actorName: string;
  sourceIp: string;
  action: string;
  spoofedByPeer?: string;
}

export interface SubnetNode {
  id: string;
  hostname: string;
  kind: DeviceKind;
  zone: SubnetZone;
  localIp: string;
  subnetCidr: string;
  parentId: string | null;
  wifi?: { bssid: string; essid: string; password: string };
  firewallRules: FirewallRule[];
  portForwards: PortForward[];
  services: RunningService[];
  users: HostUser[];
  files: FsFile[];
  logs: LogEntry[];
  ownerNpcId: string | null;
  /** Links directly to a 3D Site node in Harbor City (Hard Rule 5). Null for off-map partners. */
  siteNodeRef: string | null;
}

export type JobRole =
  | 'Admin'
  | 'Manager'
  | 'Clerk'
  | 'Security'
  | 'Technician'
  | 'Analyst'
  | 'Sergeant'
  | 'Inspector'
  | 'Dispatcher'
  | 'Resident';

export interface NpcPersona {
  id: string;
  name: string;
  role: JobRole;
  workSiteId: string;
  hostId: string;
  email: string;
  emailPass: string;
  bankDomain: string;
  bankAccountId: string;
  phoneNumber: string;
  workBlocks: TownBlock[];
  breakBlock: TownBlock;
  passwordHabit: string;
  passwordFact: string;
  leaksTrafficCreds?: boolean;
  zeroDayRumorLib?: string;
}

export interface TownDirectoryEntry {
  siteId: string;
  displayName: string;
  district: string;
  archetype: BuildingArchetype;
  publicIp: string;
  domain: string;
  sizeTier: SizeTier;
  accessTier: AccessTier;
  isBigScore: boolean;
  isOffMap: boolean;
}

export interface BuildingNetwork {
  directory: TownDirectoryEntry;
  epoch: number;
  seed: number;
  edgeRouterId: string;
  nodes: SubnetNode[];
  npcs: NpcPersona[];
  keeperNpcId: string;
  partnerLinks: string[]; // public IPs of off-map partners referenced by this building
}

export type MissionArchetype =
  | 'SABOTAGE'
  | 'FRAUD'
  | 'RANSOM'
  | 'CORPORATE_ESPIONAGE'
  | 'EXTORTION'
  | 'IDENTITY_THEFT'
  | 'EVIDENCE_FABRICATION'
  | 'ACCESS_SALES';

export interface PreGenNpc {
  npcId: string;
  siteId: string;
  role: 'victim' | 'guilty' | 'blackmailed' | 'witness';
  forcedPass?: string;
}

export interface CompanionFileSpec {
  siteId: string;
  hostId: string;
  fileName: string;
  path: string;
  minPrivilege: PrivilegeLevel;
  content: string;
  encryptionKey?: string;
}

export interface MissionStage {
  stageIndex: number;
  siteId: string;
  publicIp: string;
  targetHostId: string;
  objective: string;
}

export interface MissionChain {
  missionId: string;
  clientKind: 'crook' | 'police';
  archetype: MissionArchetype;
  stages: MissionStage[];
  preGenNpcs: PreGenNpc[];
  companionFiles: CompanionFileSpec[];
  resolvedTags: Record<string, string>;
}

export type ProgramId =
  | 'keylogger'
  | 'mirror'
  | 'trojan'
  | 'decoy'
  | 'puppet'
  | 'sleeper'
  | 'hot_mic'
  | 'x_ray'
  | 'badge_printer'
  | 'time_slip'
  | 'burn'
  | 'mimic'
  | 'worm'
  | 'swarm';

export interface ProgramSpec {
  id: ProgramId;
  name: string;
  ramGb: number;
  mode: 'tower' | 'payload' | 'hybrid';
  acquire: 'buy' | 'steal';
  buildStep: number;
  needsExploitSlot: boolean;
  summary: string;
}

export interface SessionContext {
  actorId: string;
  siteId: string;
  currentHostId: string;
  privilege: PrivilegeLevel;
  routeHops: string[];
  currentBlock: TownBlock;
  /** Non-null when the player is sitting at a real 3D computer inside the building. */
  physicalSiteNodeRef: string | null;
}

export interface NetWorldDelta {
  epochs: Record<string, number>;
  patchedFaultsBySite: Record<string, string[]>;
  townWidePatchedFaults: string[];
  disabledFirewalls: Record<string, number>; // `${siteId}:${ruleId}` -> expiresAtSec
  spoofedLogs: Record<string, { logId: string; actorName: string }[]>;
  erasedLogs: Record<string, string[]>;
  plantedRshells: Record<string, { hostId: string; ownerPeerId: string; expiresAtSec: number }>;
  changedPasswords: Record<string, Record<string, string>>; // hostId -> username -> newPass
  traceProgressBySite: Record<string, number>; // 0..100
  warySites: Record<string, number>; // siteId -> expiresAtSec
}

export function createEmptyDelta(): NetWorldDelta {
  return {
    epochs: {},
    patchedFaultsBySite: {},
    townWidePatchedFaults: [],
    disabledFirewalls: {},
    spoofedLogs: {},
    erasedLogs: {},
    plantedRshells: {},
    changedPasswords: {},
    traceProgressBySite: {},
    warySites: {},
  };
}
