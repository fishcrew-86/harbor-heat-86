/**
 * POSIX-lite virtual OS & FileSystem for Harbor Heat '86 hosts.
 * Mirrors Grey Hack's `Computer` + `FileSystem` (`/etc/passwd`, `/var/system.log`,
 * `/lib/*.so`, `/home/<user>`, `/Public/htdocs`) with `guest | owner | keeper` permissions.
 */

import { deriveInt, derivePick } from './worldSeed';
import type {
  FsFile,
  HostUser,
  LogEntry,
  NpcPersona,
  PrivilegeLevel,
  RunningService,
  SubnetNode,
  TownBlock,
} from './types';

const PRIV_RANK: Record<PrivilegeLevel, number> = {
  guest: 0,
  owner: 1,
  keeper: 2,
};

export function hasPrivilege(actual: PrivilegeLevel, required: PrivilegeLevel): boolean {
  return PRIV_RANK[actual] >= PRIV_RANK[required];
}

const HABITS = [
  { rule: 'pet name + street number', make: (n: number) => ({ fact: `dog "Buster", unit ${n}`, pass: `buster${n}` }) },
  { rule: 'boat name + slip number', make: (n: number) => ({ fact: `skiff "Marlin", slip ${n}`, pass: `marlin${n}` }) },
  { rule: 'favorite diner + birth year', make: (n: number) => ({ fact: `Sunrise Diner, born 19${50 + (n % 20)}`, pass: `sunrise${50 + (n % 20)}` }) },
  { rule: 'car model + garage bay', make: (n: number) => ({ fact: `Regal coupe, bay ${n}`, pass: `regal${n}` }) },
  { rule: 'coffee mug initials + shift hour', make: (n: number) => ({ fact: `mug "H.C.P.", shift 0${(n % 8) + 1}`, pass: `hcp0${(n % 8) + 1}` }) },
] as const;

export function deriveNpcPassword(townSeed: number, siteId: string, epoch: number, npcIdx: number): {
  habit: string;
  fact: string;
  password: string;
} {
  const h = derivePick(townSeed, HABITS, siteId, 'habit', npcIdx);
  const num = deriveInt(townSeed, 12, 89, siteId, epoch, 'factnum', npcIdx);
  const { fact, pass } = h.make(num);
  return { habit: h.rule, fact, password: pass };
}

/** Populates a host's baseline POSIX filesystem, users, and initial logs. */
export function buildHostOs(
  townSeed: number,
  siteId: string,
  displayName: string,
  domain: string,
  node: SubnetNode,
  ownerNpc: NpcPersona | null,
  keeperNpc: NpcPersona,
  services: RunningService[],
): { users: HostUser[]; files: FsFile[]; logs: LogEntry[] } {
  const users: HostUser[] = [
    {
      username: 'guest',
      password: '',
      privilege: 'guest',
      npcId: null,
      passwordHint: 'Public notice board access',
    },
    {
      username: 'keeper',
      password: keeperNpc.emailPass,
      privilege: 'keeper',
      npcId: keeperNpc.id,
      passwordHint: `${keeperNpc.name} (${keeperNpc.passwordHabit})`,
    },
  ];

  if (ownerNpc && ownerNpc.id !== keeperNpc.id) {
    const uname = ownerNpc.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
    users.push({
      username: uname,
      password: ownerNpc.emailPass,
      privilege: 'owner',
      npcId: ownerNpc.id,
      passwordHint: `${ownerNpc.name} (${ownerNpc.passwordHabit})`,
    });
  }

  const files: FsFile[] = [
    {
      path: '/etc/passwd',
      owner: 'keeper',
      minPrivilege: 'keeper',
      content: users.map((u) => `${u.username}:${u.privilege}:#hash_${u.password.length}_${u.username}`).join('\n'),
    },
    {
      path: '/var/system.log',
      owner: 'keeper',
      minPrivilege: 'guest',
      content: `[morning] ${keeperNpc.name} routine check on ${node.hostname} (${node.localIp})`,
    },
    {
      path: '/Public/notice.txt',
      owner: 'keeper',
      minPrivilege: 'guest',
      content: `${displayName} (${domain}) — ${node.hostname} (${node.zone.toUpperCase()} subnet ${node.subnetCidr}).\nSysadmin on call: ${keeperNpc.name}.`,
    },
  ];

  if (node.kind === 'router') {
    files.push({
      path: '/etc/router.conf',
      owner: 'keeper',
      minPrivilege: 'guest',
      content: `hostname=${node.hostname}\nsubnet=${node.subnetCidr}\nforwards=${node.portForwards.length}\nfirewalls=${node.firewallRules.length}`,
    });
  }

  for (const svc of services) {
    files.push({
      path: `/lib/${svc.lib}`,
      owner: 'keeper',
      minPrivilege: 'guest',
      content: `ELF-LIB ${svc.lib} v${svc.version} port=${svc.port}`,
    });
    if (svc.id === 'http') {
      files.push({
        path: '/Public/htdocs/website.html',
        owner: 'keeper',
        minPrivilege: 'guest',
        content: `<h1>${displayName}</h1><p>Domain: www.${domain}</p><p>Admin: ${keeperNpc.email}</p>`,
      });
    }
    if (svc.dbFile) {
      files.push({
        path: `/server/conf/${svc.dbFile}`,
        owner: 'keeper',
        minPrivilege: 'owner',
        content: `DB:${svc.dbFile}\nORG:${displayName}\nKEEPER:${keeperNpc.name}`,
      });
    }
  }

  if (ownerNpc) {
    const uname = ownerNpc.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
    files.push({
      path: `/home/${uname}/notes.txt`,
      owner: uname,
      minPrivilege: 'owner',
      content: `Shift: ${ownerNpc.workBlocks.join(', ')} (break: ${ownerNpc.breakBlock})\nReminder: ${ownerNpc.passwordFact}\nBank: ${ownerNpc.bankDomain} (${ownerNpc.bankAccountId})`,
    });
    if (ownerNpc.zeroDayRumorLib) {
      files.push({
        path: `/home/${uname}/mail_rumor.txt`,
        owner: uname,
        minPrivilege: 'owner',
        content: `Heard from a tech buddy: ${ownerNpc.zeroDayRumorLib} has an unpatched memory hole if you hit it from the right subnet.`,
      });
    }
  }

  const blocks: TownBlock[] = ['morning', 'midday', 'afternoon'];
  const logs: LogEntry[] = [
    {
      id: `${node.id}_log_0`,
      block: derivePick(townSeed, blocks, siteId, node.id, 'log0'),
      actorName: ownerNpc ? ownerNpc.name : keeperNpc.name,
      sourceIp: node.localIp,
      action: 'login',
    },
  ];

  return { users, files, logs };
}

export function listReadableFiles(node: SubnetNode, privilege: PrivilegeLevel): FsFile[] {
  return node.files.filter((f) => hasPrivilege(privilege, f.minPrivilege));
}

export function readHostFile(node: SubnetNode, path: string, privilege: PrivilegeLevel): { ok: boolean; content?: string; reason?: string } {
  const file = node.files.find((f) => f.path === path);
  if (!file) return { ok: false, reason: `No such file: ${path}` };
  if (!hasPrivilege(privilege, file.minPrivilege)) {
    return { ok: false, reason: `Permission denied: ${path} requires ${file.minPrivilege} (you have ${privilege}).` };
  }
  return { ok: true, content: file.content };
}
