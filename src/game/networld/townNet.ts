/**
 * Procedural Harbor City Town Network generator (`townNet.ts`).
 *
 * - Auto-discovers every real, non-player-ownable building Site ID from `HARBOR_CITY`
 *   into a searchable **Harbor City Town Directory**, excluding player Fronts & Hideouts.
 * - Applies hand-authored archetype/override profiles for Big Scores & key buildings.
 * - Builds recursive 1–3 tier subnet trees (Edge Router -> DMZ -> Office -> Restricted)
 *   using RDS-style constrained weighted tables (`rollRdsTable`), hardware firewalls,
 *   NAT port forwards, and IoT footholds.
 * - Materializes off-map partner networks lazily from `(townSeed, publicIp)`.
 */

import type { BuildingDef, CityConfig } from '../data/types';
import { HARBOR_CITY } from '../data/harborCity';
import { LIB_VERSIONS, SERVICE_LIB_MAP } from './faults';
import { buildHostOs, deriveNpcPassword } from './osSim';
import {
  deriveInt,
  derivePick,
  derivePublicIp,
  deriveShuffle,
  publicIpToPartnerDomain,
  rollRdsTable,
  type RdsEntry,
} from './worldSeed';
import type {
  AccessTier,
  BuildingArchetype,
  BuildingNetwork,
  DeviceKind,
  FirewallRule,
  JobRole,
  NetWorldDelta,
  NpcPersona,
  PortForward,
  RunningService,
  ServiceId,
  SizeTier,
  SubnetNode,
  SubnetZone,
  TownBlock,
  TownDirectoryEntry,
} from './types';

const SUB_FLOOR_RE = /(_top|_first|_second|_mezzanine)$/;

interface BuildingOverride {
  archetype: BuildingArchetype;
  sizeTier: SizeTier;
  accessTier: AccessTier;
  isBigScore?: boolean;
  namedStaff?: readonly { name: string; role: JobRole }[];
}

const BIG_SCORE_AND_KEY_OVERRIDES: Record<string, BuildingOverride> = {
  bldg_jewelry_exchange: {
    archetype: 'gem_exchange',
    sizeTier: 'BIG',
    accessTier: 'NORMAL',
    isBigScore: true,
    namedStaff: [
      { name: 'Mr. Pruitt', role: 'Manager' },
      { name: 'Denise Vance', role: 'Clerk' },
      { name: 'Arthur Moss', role: 'Analyst' },
      { name: 'Ray Tully', role: 'Security' },
      { name: 'Nora Keel', role: 'Admin' },
    ],
  },
  bldg_clearing_bank: {
    archetype: 'bank',
    sizeTier: 'BIG',
    accessTier: 'NORMAL',
    isBigScore: true,
    namedStaff: [
      { name: 'Evelyn Crowe', role: 'Manager' },
      { name: 'Martin Halvorsen', role: 'Admin' },
      { name: 'Gina Delgado', role: 'Analyst' },
      { name: 'Vince Okafor', role: 'Security' },
    ],
  },
  bldg_credit_tower: {
    archetype: 'bank',
    sizeTier: 'BIG',
    accessTier: 'NORMAL',
    isBigScore: true,
  },
  bldg_synchem_lab: {
    archetype: 'lab',
    sizeTier: 'BIG',
    accessTier: 'NORMAL',
    isBigScore: true,
  },
  bldg_pierlight_casino: {
    archetype: 'casino',
    sizeTier: 'BIG',
    accessTier: 'NORMAL',
    isBigScore: true,
  },
  bldg_art_gallery: {
    archetype: 'gallery',
    sizeTier: 'BIG',
    accessTier: 'NORMAL',
    isBigScore: true,
  },
  bldg_armored_depot: {
    archetype: 'freight',
    sizeTier: 'BIG',
    accessTier: 'NORMAL',
    isBigScore: true,
  },
  bldg_evidence_lockup: {
    archetype: 'precinct',
    sizeTier: 'BIG',
    accessTier: 'NORMAL',
    isBigScore: true,
  },
  bldg_police_hq: {
    archetype: 'precinct',
    sizeTier: 'BIG',
    accessTier: 'NORMAL',
    namedStaff: [
      { name: 'Sgt. Callahan', role: 'Sergeant' },
      { name: 'Insp. Alvarez', role: 'Inspector' },
      { name: 'Officer Briggs', role: 'Security' },
      { name: 'Dana Kowalski', role: 'Admin' },
    ],
  },
  bldg_outskirts_freight: {
    archetype: 'freight',
    sizeTier: 'MED',
    accessTier: 'EASY',
    namedStaff: [
      { name: 'Sal', role: 'Dispatcher' },
      { name: 'Marco Bell', role: 'Technician' },
      { name: 'Tessa Ward', role: 'Admin' },
    ],
  },
};

const FIRST_NAMES = [
  'Sam', 'Carla', 'Derek', 'Mona', 'Victor', 'Helen', 'Omar', 'Lydia',
  'Frank', 'Irene', 'Burt', 'Nadia', 'Greg', 'Paula', 'Walt', 'Rosa',
] as const;

const LAST_NAMES = [
  'Bauer', 'Kowalski', 'Chen', 'Morales', 'Keller', 'Vance', 'Doyle', 'Sato',
  'Mercer', 'Ramos', 'Novak', 'Shaw', 'Gomez', 'Finch', 'Boyd', 'Quinn',
] as const;

const ALL_BLOCKS: readonly TownBlock[] = ['morning', 'midday', 'afternoon', 'evening', 'late', 'night'];

/** Classifies a real Harbor City building into a procedural network archetype. */
export function classifyBuilding(b: BuildingDef): BuildingOverride {
  const override = BIG_SCORE_AND_KEY_OVERRIDES[b.id];
  if (override) return override;

  const id = b.id.toLowerCase();
  const name = b.name.toLowerCase();
  const role = b.interior?.role;

  if (id.includes('police') || id.includes('prison') || id.includes('city_hall') || id.includes('lockup')) {
    return { archetype: 'precinct', sizeTier: 'BIG', accessTier: 'NORMAL' };
  }
  if (id.includes('bank') || id.includes('credit') || name.includes('reserve') || name.includes('exchange')) {
    return { archetype: 'bank', sizeTier: 'MED', accessTier: 'NORMAL' };
  }
  if (id.includes('lab') || name.includes('spire')) {
    return { archetype: 'lab', sizeTier: 'MED', accessTier: 'NORMAL' };
  }
  if (id.includes('freight') || id.includes('depot') || id.includes('rail') || id.includes('dispatch') || id.includes('recycling') || id.includes('wrecker') || id.includes('chop') || id.includes('foundry')) {
    return { archetype: 'freight', sizeTier: 'MED', accessTier: 'EASY' };
  }
  if (id.includes('telephone') || id.includes('telegraph') || id.includes('press') || id.includes('news')) {
    return { archetype: 'telecom', sizeTier: 'MED', accessTier: 'NORMAL' };
  }
  if (id.includes('alder_house') || id.includes('flats') || name.includes('apartments')) {
    return { archetype: 'home', sizeTier: 'SMALL', accessTier: 'EASY' };
  }
  if (role === 'quick_stop' || role === 'fence') {
    return { archetype: 'shop', sizeTier: 'SMALL', accessTier: 'EASY' };
  }
  return { archetype: 'shop', sizeTier: 'MED', accessTier: 'EASY' };
}

/** Returns true if a building is a player-ownable Front, Hideout, Hangar, or upper-floor sub-mesh. */
export function isExcludedBuilding(b: BuildingDef, city: CityConfig): boolean {
  const role = b.interior?.role;
  if (role === 'hideout' || role === 'hangar') return true;
  if (b.id.startsWith('bldg_hideout_') || b.id.startsWith('bldg_front_')) return true;
  if (SUB_FLOOR_RE.test(b.id)) return true;

  // Exclude any building matching a player-ownable Front Business in `city.frontBusinesses`
  const frontNames = new Set(city.frontBusinesses.map((f) => f.name.toLowerCase()));
  const frontSlugs = new Set(city.frontBusinesses.map((f) => f.id.replace(/^front_/, '').toLowerCase()));
  if (frontNames.has(b.name.toLowerCase())) return true;
  for (const slug of frontSlugs) {
    if (b.id.toLowerCase().includes(`front_${slug}`)) return true;
  }
  return false;
}

function slugifyDomain(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 22);
  return `${base || 'harbor-node'}.hc86.net`;
}

/** Builds the searchable Harbor City Town Directory from all real non-Front buildings. */
export function buildTownDirectory(townSeed: number, city: CityConfig = HARBOR_CITY): TownDirectoryEntry[] {
  const entries: TownDirectoryEntry[] = [];
  const usedIps = new Set<string>();

  for (const b of city.buildings) {
    if (isExcludedBuilding(b, city)) continue;
    const cls = classifyBuilding(b);
    let ip = derivePublicIp(townSeed, 'dir', b.id);
    let bump = 0;
    while (usedIps.has(ip)) {
      bump++;
      ip = derivePublicIp(townSeed, 'dir', b.id, 'dedup', bump);
    }
    usedIps.add(ip);

    entries.push({
      siteId: b.id,
      displayName: b.name,
      district: b.district,
      archetype: cls.archetype,
      publicIp: ip,
      domain: slugifyDomain(b.name),
      sizeTier: cls.sizeTier,
      accessTier: cls.accessTier,
      isBigScore: Boolean(cls.isBigScore || b.interior?.role === 'big_score'),
      isOffMap: false,
    });
  }

  return entries;
}

/** Case-insensitive search across name, district, IP, domain, siteId, and archetype. */
export function searchTownDirectory(directory: readonly TownDirectoryEntry[], query: string): TownDirectoryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return directory.slice();
  return directory.filter(
    (e) =>
      e.displayName.toLowerCase().includes(q) ||
      e.district.toLowerCase().includes(q) ||
      e.publicIp.includes(q) ||
      e.domain.toLowerCase().includes(q) ||
      e.siteId.toLowerCase().includes(q) ||
      e.archetype.toLowerCase().includes(q),
  );
}

const ARCHETYPE_PUBLIC_SERVICES: Record<BuildingArchetype, ServiceId[]> = {
  precinct: ['http', 'ssh', 'criminals_db'],
  bank: ['http', 'ssh', 'bank_db'],
  gem_exchange: ['http', 'smtp', 'ssh'],
  casino: ['http', 'ssh', 'cam'],
  lab: ['http', 'ssh', 'ftp'],
  gallery: ['http', 'cam', 'ssh'],
  freight: ['http', 'ftp', 'employees_db'],
  telecom: ['http', 'smtp', 'ssh'],
  shop: ['http', 'smtp'],
  home: ['http'],
  offmap_partner: ['http', 'ssh', 'ftp'],
};

const ARCHETYPE_PRIVATE_SERVICES: Record<BuildingArchetype, ServiceId[]> = {
  precinct: ['criminals_db', 'employees_db', 'cam', 'ssh'],
  bank: ['bank_db', 'employees_db', 'cam', 'ssh'],
  gem_exchange: ['employees_db', 'cam', 'ssh', 'ftp'],
  casino: ['cam', 'employees_db', 'bank_db', 'ssh'],
  lab: ['employees_db', 'cam', 'ssh', 'ftp'],
  gallery: ['cam', 'employees_db', 'ssh'],
  freight: ['employees_db', 'ftp', 'ssh', 'cam'],
  telecom: ['smtp', 'ssh', 'employees_db'],
  shop: ['employees_db', 'ssh', 'smartappliance'],
  home: ['smartappliance', 'adb'],
  offmap_partner: ['employees_db', 'ftp', 'ssh'],
};

const SERVICE_DEFAULT_PORT: Record<ServiceId, number> = {
  routeros: 0,
  ssh: 22,
  ftp: 21,
  http: 80,
  smtp: 25,
  employees_db: 3306,
  criminals_db: 3307,
  bank_db: 3308,
  cam: 554,
  rshell: 1222,
  smartappliance: 8080,
  adb: 5555,
};

function makeService(townSeed: number, siteId: string, epoch: number, nodeId: string, id: ServiceId, closed = false): RunningService {
  const lib = SERVICE_LIB_MAP[id];
  const version = derivePick(townSeed, LIB_VERSIONS, siteId, epoch, nodeId, 'libver', id);
  const dbFile =
    id === 'employees_db' ? 'employees.db' :
    id === 'criminals_db' ? 'criminals.db' :
    id === 'bank_db' ? 'accounts.db' : undefined;
  return {
    id,
    lib,
    version,
    port: SERVICE_DEFAULT_PORT[id],
    closed,
    dbFile,
  };
}

function getDeviceTable(archetype: BuildingArchetype, zone: SubnetZone): RdsEntry<DeviceKind>[] {
  if (zone === 'restricted') {
    return [
      { value: 'server', weight: 5, always: true },
      { value: 'camera', weight: 4, always: true },
      { value: 'computer', weight: 3 },
    ];
  }
  if (zone === 'dmz') {
    if (archetype === 'home') {
      return [
        { value: 'computer', weight: 5, always: true },
        { value: 'phone', weight: 3, unique: true },
        { value: 'appliance', weight: 2, unique: true },
      ];
    }
    return [
      { value: 'server', weight: 4, always: true, unique: true },
      { value: 'computer', weight: 5, always: true },
      { value: 'printer', weight: 2, unique: true },
      { value: 'appliance', weight: 2, unique: true },
      { value: 'phone', weight: 2, unique: true },
    ];
  }
  // Office subnet
  return [
    { value: 'computer', weight: 6, always: true },
    { value: 'server', weight: 3, unique: true },
    { value: 'camera', weight: 2, unique: true },
    { value: 'printer', weight: 2, unique: true },
  ];
}

function buildMac(townSeed: number, siteId: string, epoch: number): string {
  const bytes: string[] = [];
  for (let i = 0; i < 6; i++) {
    bytes.push(deriveInt(townSeed, 0x10, 0xef, siteId, epoch, 'bssid', i).toString(16).toUpperCase());
  }
  return bytes.join(':');
}

function generateNpcsForBuilding(
  townSeed: number,
  entry: TownDirectoryEntry,
  epoch: number,
  hostIds: string[],
): { npcs: NpcPersona[]; keeperNpcId: string } {
  const override = BIG_SCORE_AND_KEY_OVERRIDES[entry.siteId];
  const count = Math.max(2, Math.min(6, hostIds.length));
  const npcs: NpcPersona[] = [];
  const rolesPool: JobRole[] =
    entry.archetype === 'precinct'
      ? ['Admin', 'Sergeant', 'Inspector', 'Security', 'Clerk']
      : entry.archetype === 'home'
        ? ['Admin', 'Resident']
        : ['Admin', 'Manager', 'Clerk', 'Analyst', 'Technician', 'Security'];

  const trafficIdx = deriveInt(townSeed, 0, count - 1, entry.siteId, epoch, 'traffic-npc');
  const rumorIdx = deriveInt(townSeed, 0, count - 1, entry.siteId, epoch, 'rumor-npc');
  const rumorLib = `${derivePick(townSeed, Object.values(SERVICE_LIB_MAP), entry.siteId, epoch, 'rumor-lib')} ${derivePick(townSeed, LIB_VERSIONS, entry.siteId, epoch, 'rumor-ver')}`;

  for (let i = 0; i < count; i++) {
    const preset = override?.namedStaff?.[i];
    const name = preset
      ? preset.name
      : `${derivePick(townSeed, FIRST_NAMES, entry.siteId, 'fn', i)} ${derivePick(townSeed, LAST_NAMES, entry.siteId, 'ln', i)}`;
    const role: JobRole = preset ? preset.role : rolesPool[i % rolesPool.length];
    const { habit, fact, password } = deriveNpcPassword(townSeed, entry.siteId, epoch, i);
    const shiftStart = deriveInt(townSeed, 0, 2, entry.siteId, 'shift', i);
    const workBlocks: TownBlock[] = [
      ALL_BLOCKS[shiftStart],
      ALL_BLOCKS[(shiftStart + 1) % 6],
      ALL_BLOCKS[(shiftStart + 2) % 6],
      ALL_BLOCKS[(shiftStart + 3) % 6],
    ];
    const breakBlock = workBlocks[deriveInt(townSeed, 1, 2, entry.siteId, 'break', i)];
    const emailSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '.');

    npcs.push({
      id: `${entry.siteId}_npc_${i}`,
      name,
      role,
      workSiteId: entry.siteId,
      hostId: hostIds[i % hostIds.length],
      email: `${emailSlug}@${entry.domain}`,
      emailPass: password,
      bankDomain: 'harbor-credit.hc86.net',
      bankAccountId: `HC-${deriveInt(townSeed, 100000, 999999, entry.siteId, 'bankacct', i)}`,
      phoneNumber: `555-${deriveInt(townSeed, 1000, 9999, entry.siteId, 'phone', i)}`,
      workBlocks,
      breakBlock,
      passwordHabit: habit,
      passwordFact: fact,
      leaksTrafficCreds: i === trafficIdx,
      zeroDayRumorLib: i === rumorIdx ? rumorLib : undefined,
    });
  }

  const keeper = npcs.find((n) => n.role === 'Admin') ?? npcs[0];
  return { npcs, keeperNpcId: keeper.id };
}

/**
 * Builds a complete deterministic `BuildingNetwork` for any `TownDirectoryEntry`
 * (real Harbor City building OR lazy off-map partner) at the given `epoch`.
 */
export function buildBuildingNetwork(
  townSeed: number,
  entry: TownDirectoryEntry,
  epoch = 0,
): BuildingNetwork {
  const siteId = entry.siteId;
  const nodes: SubnetNode[] = [];

  // 1. Edge Router (DMZ root, public-facing)
  const edgeRouterId = `${siteId}_r0`;
  const dmzPrefix = '192.168.1';
  const officePrefix = derivePick(townSeed, ['10.0.1', '172.16.1'] as const, siteId, epoch, 'office-cidr');
  const restrictedPrefix = '10.0.99';

  const edgeRouter: SubnetNode = {
    id: edgeRouterId,
    hostname: `${entry.siteId}-edge-gw`,
    kind: 'router',
    zone: 'dmz',
    localIp: `${dmzPrefix}.1`,
    subnetCidr: `${dmzPrefix}.0/24`,
    parentId: null,
    wifi: {
      bssid: buildMac(townSeed, siteId, epoch),
      essid: `${entry.displayName.replace(/[^A-Za-z0-9]/g, '').slice(0, 12)}_WiFi`,
      password: `wf${deriveInt(townSeed, 10000, 99999, siteId, epoch, 'wifipass')}`,
    },
    firewallRules: [],
    portForwards: [],
    services: [makeService(townSeed, siteId, epoch, edgeRouterId, 'routeros', false)],
    users: [],
    files: [],
    logs: [],
    ownerNpcId: null,
    siteNodeRef: entry.isOffMap ? null : `${siteId}:edge_router`,
  };
  nodes.push(edgeRouter);

  // 2. Roll DMZ devices via RDS table
  const dmzCount = entry.sizeTier === 'SMALL' ? 2 : entry.sizeTier === 'MED' ? 3 : 4;
  const dmzKinds = rollRdsTable(townSeed, getDeviceTable(entry.archetype, 'dmz'), dmzCount, siteId, epoch, 'dmz-devs');
  const pubPool = ARCHETYPE_PUBLIC_SERVICES[entry.archetype];
  const privPool = ARCHETYPE_PRIVATE_SERVICES[entry.archetype];

  const dmzHosts: SubnetNode[] = [];
  dmzKinds.forEach((kind, idx) => {
    const id = `${siteId}_dmz_${idx}`;
    const localIp = `${dmzPrefix}.${10 + idx}`;
    const services: RunningService[] = [];
    if (kind === 'server') {
      const svcId = pubPool[idx % pubPool.length];
      services.push(makeService(townSeed, siteId, epoch, id, svcId, false));
      if (svcId !== 'ssh') services.push(makeService(townSeed, siteId, epoch, id, 'ssh', false));
    } else if (kind === 'computer') {
      services.push(makeService(townSeed, siteId, epoch, id, 'ssh', false));
    } else if (kind === 'appliance' || kind === 'printer') {
      services.push(makeService(townSeed, siteId, epoch, id, 'smartappliance', false));
    } else if (kind === 'phone') {
      services.push(makeService(townSeed, siteId, epoch, id, 'adb', false));
    }

    const host: SubnetNode = {
      id,
      hostname: `${kind}-dmz-${idx + 1}`,
      kind,
      zone: 'dmz',
      localIp,
      subnetCidr: `${dmzPrefix}.0/24`,
      parentId: edgeRouterId,
      firewallRules: [],
      portForwards: [],
      services,
      users: [],
      files: [],
      logs: [],
      ownerNpcId: null,
      siteNodeRef: entry.isOffMap ? null : `${siteId}:dmz_${idx}`,
    };
    nodes.push(host);
    dmzHosts.push(host);
  });

  // 3. Office Subnet (for MED & BIG buildings, behind an internal sub-router/switch)
  if (entry.sizeTier === 'MED' || entry.sizeTier === 'BIG') {
    const officeRouterId = `${siteId}_r1`;
    const officeRouter: SubnetNode = {
      id: officeRouterId,
      hostname: `${entry.siteId}-office-sw`,
      kind: 'router',
      zone: 'office',
      localIp: `${officePrefix}.1`,
      subnetCidr: `${officePrefix}.0/24`,
      parentId: edgeRouterId,
      firewallRules: [
        {
          id: `${siteId}_fw_office`,
          action: 'DENY',
          direction: 'IN',
          port: '*',
          targetSubnet: 'office',
        },
      ],
      portForwards: [],
      services: [makeService(townSeed, siteId, epoch, officeRouterId, 'routeros', false)],
      users: [],
      files: [],
      logs: [],
      ownerNpcId: null,
      siteNodeRef: entry.isOffMap ? null : `${siteId}:office_router`,
    };
    nodes.push(officeRouter);

    const officeCount = entry.sizeTier === 'BIG' ? 4 : 3;
    const officeKinds = rollRdsTable(townSeed, getDeviceTable(entry.archetype, 'office'), officeCount, siteId, epoch, 'office-devs');
    officeKinds.forEach((kind, idx) => {
      const id = `${siteId}_off_${idx}`;
      const localIp = `${officePrefix}.${10 + idx}`;
      const svcId = kind === 'camera' ? 'cam' : kind === 'server' ? privPool[0] : privPool[idx % privPool.length];
      const host: SubnetNode = {
        id,
        hostname: `${kind}-office-${idx + 1}`,
        kind,
        zone: 'office',
        localIp,
        subnetCidr: `${officePrefix}.0/24`,
        parentId: officeRouterId,
        firewallRules: [],
        portForwards: [],
        services: [makeService(townSeed, siteId, epoch, id, svcId, false)],
        users: [],
        files: [],
        logs: [],
        ownerNpcId: null,
        siteNodeRef: entry.isOffMap ? null : `${siteId}:office_${idx}`,
      };
      nodes.push(host);
    });

    // 4. Restricted / Security Subnet (BIG buildings & Big Scores — NEVER externally port-forwarded!)
    if (entry.sizeTier === 'BIG' || entry.isBigScore) {
      const secRouterId = `${siteId}_r2`;
      const secRouter: SubnetNode = {
        id: secRouterId,
        hostname: `${entry.siteId}-sec-gw`,
        kind: 'router',
        zone: 'restricted',
        localIp: `${restrictedPrefix}.1`,
        subnetCidr: `${restrictedPrefix}.0/24`,
        parentId: officeRouterId,
        firewallRules: [
          {
            id: `${siteId}_fw_restricted`,
            action: 'DENY',
            direction: 'IN',
            port: '*',
            targetSubnet: 'restricted',
          },
        ],
        portForwards: [],
        services: [makeService(townSeed, siteId, epoch, secRouterId, 'routeros', false)],
        users: [],
        files: [],
        logs: [],
        ownerNpcId: null,
        siteNodeRef: entry.isOffMap ? null : `${siteId}:sec_router`,
      };
      nodes.push(secRouter);

      const secKinds = rollRdsTable(townSeed, getDeviceTable(entry.archetype, 'restricted'), 3, siteId, epoch, 'sec-devs');
      secKinds.forEach((kind, idx) => {
        const id = `${siteId}_sec_${idx}`;
        const localIp = `${restrictedPrefix}.${10 + idx}`;
        const svcId: ServiceId = kind === 'camera' ? 'cam' : kind === 'server' ? privPool[0] : 'ssh';
        const host: SubnetNode = {
          id,
          hostname: `${kind}-sec-${idx + 1}`,
          kind,
          zone: 'restricted',
          localIp,
          subnetCidr: `${restrictedPrefix}.0/24`,
          parentId: secRouterId,
          firewallRules: [],
          portForwards: [],
          services: [makeService(townSeed, siteId, epoch, id, svcId, false)],
          users: [],
          files: [],
          logs: [],
          ownerNpcId: null,
          siteNodeRef: entry.isOffMap ? null : `${siteId}:sec_${idx}`,
        };
        nodes.push(host);
      });
    }
  }

  // 5. NAT Port Forwards on Edge Router — ONLY targeting DMZ hosts (never Restricted!)
  const dmzForwardCandidates = dmzHosts.filter((h) => h.services.some((s) => !s.closed && s.port > 0));
  const wantForwards = entry.accessTier === 'EASY' ? Math.max(1, Math.min(2, dmzForwardCandidates.length)) : Math.min(2, dmzForwardCandidates.length);
  for (let i = 0; i < wantForwards; i++) {
    const target = dmzForwardCandidates[i];
    const svc = target.services.find((s) => !s.closed && s.port > 0);
    if (!svc) continue;
    edgeRouter.portForwards.push({
      externalPort: svc.port === 80 ? 80 : 8000 + i * 100 + svc.port,
      targetHostId: target.id,
      targetLocalIp: target.localIp,
      internalPort: svc.port,
      serviceId: svc.id,
    });
  }

  // EnsureEasyNetworkHasPortForward invariant
  if (entry.accessTier === 'EASY' && edgeRouter.portForwards.length === 0 && dmzHosts.length > 0) {
    const fallback = dmzHosts[0];
    const svc = makeService(townSeed, siteId, epoch, fallback.id, 'http', false);
    fallback.services.push(svc);
    edgeRouter.portForwards.push({
      externalPort: 80,
      targetHostId: fallback.id,
      targetLocalIp: fallback.localIp,
      internalPort: 80,
      serviceId: 'http',
    });
  }

  // 6. Generate NPCs & populate each node's POSIX OS + logs
  const pcHostIds = nodes.filter((n) => n.kind === 'computer' || n.kind === 'server').map((n) => n.id);
  const { npcs, keeperNpcId } = generateNpcsForBuilding(townSeed, entry, epoch, pcHostIds.length ? pcHostIds : [edgeRouterId]);
  const keeperNpc = npcs.find((n) => n.id === keeperNpcId) ?? npcs[0];

  for (const node of nodes) {
    const owner = npcs.find((n) => n.hostId === node.id) ?? null;
    node.ownerNpcId = owner?.id ?? null;
    const os = buildHostOs(townSeed, siteId, entry.displayName, entry.domain, node, owner, keeperNpc, node.services);
    node.users = os.users;
    node.files = os.files;
    node.logs = os.logs;
  }

  // 7. Partner links (1-2 lazy off-map external IPs referenced by this building)
  const partnerLinks = [
    derivePublicIp(townSeed, 'offmap', siteId, 0),
    derivePublicIp(townSeed, 'offmap', siteId, 1),
  ];

  return {
    directory: entry,
    epoch,
    seed: deriveInt(townSeed, 1, 0x7fffffff, siteId, epoch, 'netseed'),
    edgeRouterId,
    nodes,
    npcs,
    keeperNpcId,
    partnerLinks,
  };
}

/** Lazily materializes an off-map external partner network from `(townSeed, publicIp)`. */
export function buildOffMapPartnerNetwork(townSeed: number, publicIp: string, epoch = 0): BuildingNetwork {
  const domain = publicIpToPartnerDomain(townSeed, publicIp);
  const siteId = `offmap_${publicIp.replace(/\./g, '_')}`;
  const entry: TownDirectoryEntry = {
    siteId,
    displayName: domain.split('.')[0].toUpperCase() + ' Partner Systems',
    district: 'Off-Map External',
    archetype: 'offmap_partner',
    publicIp,
    domain,
    sizeTier: derivePick(townSeed, ['SMALL', 'MED'] as const, siteId, 'size'),
    accessTier: 'EASY',
    isBigScore: false,
    isOffMap: true,
  };
  return buildBuildingNetwork(townSeed, entry, epoch);
}

export interface TownNetWorld {
  townSeed: number;
  directory: TownDirectoryEntry[];
  networksBySiteId: Record<string, BuildingNetwork>;
  siteIdByPublicIp: Record<string, string>;
  getOrBuildPartner: (publicIp: string) => BuildingNetwork;
}

/** Builds the complete Harbor City town network world for a seed + optional live delta. */
export function buildTownNet(
  townSeed: number,
  delta?: NetWorldDelta,
  city: CityConfig = HARBOR_CITY,
): TownNetWorld {
  const directory = buildTownDirectory(townSeed, city);
  const networksBySiteId: Record<string, BuildingNetwork> = {};
  const siteIdByPublicIp: Record<string, string> = {};
  const partnerCache: Record<string, BuildingNetwork> = {};

  for (const entry of directory) {
    const epoch = delta?.epochs[entry.siteId] ?? 0;
    const net = buildBuildingNetwork(townSeed, entry, epoch);
    networksBySiteId[entry.siteId] = net;
    siteIdByPublicIp[entry.publicIp] = entry.siteId;
  }

  return {
    townSeed,
    directory,
    networksBySiteId,
    siteIdByPublicIp,
    getOrBuildPartner(publicIp: string): BuildingNetwork {
      const existingSiteId = siteIdByPublicIp[publicIp];
      if (existingSiteId && networksBySiteId[existingSiteId]) {
        return networksBySiteId[existingSiteId];
      }
      if (!partnerCache[publicIp]) {
        const siteId = `offmap_${publicIp.replace(/\./g, '_')}`;
        partnerCache[publicIp] = buildOffMapPartnerNetwork(townSeed, publicIp, delta?.epochs[siteId] ?? 0);
      }
      return partnerCache[publicIp];
    },
  };
}

/** Helper used by tests and UI to list all non-repeating neighbor networks for Wi-Fi scouting. */
export function getNearbyWifiNetworks(world: TownNetWorld, count = 3): BuildingNetwork[] {
  const easy = world.directory.filter((d) => d.accessTier === 'EASY' && !d.isBigScore);
  return deriveShuffle(world.townSeed, easy, 'nearby-wifi')
    .slice(0, count)
    .map((d) => world.networksBySiteId[d.siteId]);
}
