/**
 * Playable 1986 CRT Town Network Terminal UI (#991 Step 2, ADR-026).
 * Talks strictly to `src/game/networld/` via `NetWorldApi` (`intrinsics.ts`).
 */

import {
  buildTownNet,
  createEmptyDelta,
  createNetWorldApi,
  createStarterTower,
  executeCliCommand,
  type BuildingNetwork,
  type NetWorldApi,
  type NetWorldDelta,
  type SessionContext,
  type SubnetNode,
  type TowerState,
  type TownNetWorld,
} from '../networld';
import { playGameSfx } from '../audio/sfxPlayer';
import './terminalUi.css';

interface OutputLine {
  text: string;
  kind: 'cmd' | 'ok' | 'err' | 'info';
}

export class TerminalUI {
  private readonly overlay: HTMLDivElement;
  private readonly bezel: HTMLDivElement;
  private readonly titleEl: HTMLSpanElement;
  private readonly statusEl: HTMLDivElement;
  private readonly logEl: HTMLDivElement;
  private readonly promptEl: HTMLSpanElement;
  private readonly inputEl: HTMLInputElement;
  private readonly mapSvg: SVGSVGElement;
  private readonly listEl: HTMLDivElement;
  private readonly searchEl: HTMLInputElement;
  private readonly dirTabBtn: HTMLButtonElement;
  private readonly noteTabBtn: HTMLButtonElement;

  private readonly world: TownNetWorld;
  private readonly delta: NetWorldDelta;
  private readonly api: NetWorldApi;
  private readonly tower: TowerState;
  private session: SessionContext;
  private lines: OutputLine[] = [];
  private history: string[] = [];
  private historyIdx = -1;
  private activeTab: 'directory' | 'notebook' = 'directory';
  private tracePct = 0;
  private openState = false;
  private readonly onCloseCb?: () => void;

  constructor(root: HTMLElement, townSeed = 1986, onClose?: () => void) {
    this.onCloseCb = onClose;
    this.world = buildTownNet(townSeed);
    this.delta = createEmptyDelta();
    this.api = createNetWorldApi(this.world, this.delta);
    this.tower = createStarterTower();

    // Starter kit: give the player the Gem Exchange edge router entry fault in their Notebook
    const gemNet = this.world.networksBySiteId['bldg_jewelry_exchange'] ?? Object.values(this.world.networksBySiteId)[0];
    const edge = gemNet.nodes.find((n) => n.id === gemNet.edgeRouterId)!;
    const starterFault = this.api
      .listFaultsForLib(edge.services[0].lib, edge.services[0].version)
      .find((f) => f.preconditions.length === 0);
    if (starterFault) this.tower.knownFaultIds.push(starterFault.id);

    this.session = {
      actorId: 'local_player',
      siteId: gemNet.directory.siteId,
      currentHostId: gemNet.edgeRouterId,
      privilege: 'guest',
      routeHops: ['127.0.0.1'],
      currentBlock: 'morning',
      physicalSiteNodeRef: null,
    };

    this.overlay = document.createElement('div');
    this.overlay.className = 'tn-overlay';
    this.overlay.innerHTML = `
      <div class="tn-bezel" role="dialog" aria-label="HarborNet Terminal">
        <div class="tn-header">
          <span class="tn-title">HARBORNET '86 // CRT-TERM v2.4</span>
          <div class="tn-status-row">
            <div class="tn-status-pills"></div>
            <button type="button" class="tn-close">[ESC] Close</button>
          </div>
        </div>
        <div class="tn-body">
          <div class="tn-console">
            <div class="tn-quickbar">
              <button type="button" class="tn-chip" data-cmd="dir gem">dir gem</button>
              <button type="button" class="tn-chip" data-cmd="scan">scan</button>
              <button type="button" class="tn-chip" data-cmd="look">look</button>
              <button type="button" class="tn-chip" data-cmd="look --xray">x-ray</button>
              <button type="button" class="tn-chip" data-cmd="ls">ls</button>
              <button type="button" class="tn-chip" data-cmd="cat /Public/notice.txt">cat notice</button>
            </div>
            <div class="tn-log"></div>
            <div class="tn-input-row">
              <span class="tn-prompt">guest@edge&gt;</span>
              <input type="text" class="tn-input" placeholder="Type command (dir, scan, look, try, go)..." autocomplete="off" spellcheck="false" />
            </div>
          </div>
          <div class="tn-side">
            <div class="tn-map-panel">
              <div class="tn-section-head">
                <span>Live Subnet Map (look)</span>
                <span class="tn-map-sub">1–3 Tier Topology</span>
              </div>
              <svg class="tn-map-svg" viewBox="0 0 400 205"></svg>
            </div>
            <div class="tn-dir-panel">
              <div class="tn-tabs">
                <button type="button" class="tn-tab active" data-tab="directory">Town Directory</button>
                <button type="button" class="tn-tab" data-tab="notebook">Notebook</button>
              </div>
              <input type="text" class="tn-search" placeholder="Search Harbor City buildings, IPs, districts..." />
              <div class="tn-list"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    root.appendChild(this.overlay);
    this.bezel = this.overlay.querySelector('.tn-bezel')!;
    this.titleEl = this.overlay.querySelector('.tn-title')!;
    this.statusEl = this.overlay.querySelector('.tn-status-pills')!;
    this.logEl = this.overlay.querySelector('.tn-log')!;
    this.promptEl = this.overlay.querySelector('.tn-prompt')!;
    this.inputEl = this.overlay.querySelector('.tn-input')!;
    this.mapSvg = this.overlay.querySelector('.tn-map-svg')!;
    this.listEl = this.overlay.querySelector('.tn-list')!;
    this.searchEl = this.overlay.querySelector('.tn-search')!;
    this.dirTabBtn = this.overlay.querySelector('[data-tab="directory"]')!;
    this.noteTabBtn = this.overlay.querySelector('[data-tab="notebook"]')!;

    this.overlay.querySelector('.tn-close')!.addEventListener('click', () => this.close());

    this.overlay.querySelectorAll<HTMLButtonElement>('.tn-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cmd = btn.dataset.cmd;
        if (cmd) this.runCommand(cmd);
      });
    });

    this.dirTabBtn.addEventListener('click', () => {
      this.activeTab = 'directory';
      this.dirTabBtn.classList.add('active');
      this.noteTabBtn.classList.remove('active');
      this.searchEl.style.display = '';
      this.renderSideList();
    });

    this.noteTabBtn.addEventListener('click', () => {
      this.activeTab = 'notebook';
      this.noteTabBtn.classList.add('active');
      this.dirTabBtn.classList.remove('active');
      this.searchEl.style.display = 'none';
      this.renderSideList();
    });

    this.searchEl.addEventListener('input', () => this.renderSideList());

    this.inputEl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const val = this.inputEl.value.trim();
        this.inputEl.value = '';
        if (val) this.runCommand(val);
        return;
      }
      if (e.key === 'ArrowUp' && this.history.length > 0) {
        e.preventDefault();
        this.historyIdx = Math.min(this.history.length - 1, this.historyIdx + 1);
        this.inputEl.value = this.history[this.history.length - 1 - this.historyIdx] ?? '';
        return;
      }
      if (e.key === 'ArrowDown' && this.historyIdx >= 0) {
        e.preventDefault();
        this.historyIdx--;
        this.inputEl.value = this.historyIdx < 0 ? '' : this.history[this.history.length - 1 - this.historyIdx] ?? '';
        return;
      }
      if (e.key.length === 1) {
        playGameSfx('term_keyclick', 0.35, 0, true);
      }
    });

    this.pushLine('HARBORNET \'86 READY. Town Directory indexed ' + this.world.directory.length + ' Harbor City buildings.', 'ok');
    this.pushLine('Tip: Search the Town Directory on the right, click [SCAN] or [CONNECT], or type "look".', 'info');
    this.refreshAll();
  }

  get isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    if (this.openState) return;
    this.openState = true;
    this.overlay.classList.add('open');
    playGameSfx('term_connect', 0.5, 0, true);
    this.refreshAll();
    this.inputEl.focus();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.overlay.classList.remove('open');
    this.onCloseCb?.();
  }

  toggle(): void {
    if (this.openState) this.close();
    else this.open();
  }

  runCommand(raw: string): void {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (trimmed.toLowerCase() === 'bye' || trimmed.toLowerCase() === 'exit') {
      this.close();
      return;
    }
    this.history.push(trimmed);
    this.historyIdx = -1;
    this.pushLine(`> ${trimmed}`, 'cmd');

    const out = executeCliCommand(this.api, this.session, trimmed, Math.floor(performance.now() / 1000));
    this.session = out.session;

    const verb = trimmed.split(/\s+/)[0].toLowerCase();
    if (out.ok) {
      if (verb === 'connect') playGameSfx('term_connect', 0.45, 0, true);
      else if (verb === 'try') {
        playGameSfx('term_exploit_ok', 0.55, 0, true);
        this.tracePct = Math.min(100, this.tracePct + 18);
      } else {
        playGameSfx('term_keyclick', 0.4, 0, true);
      }
    } else if (verb === 'try' || verb === 'go') {
      playGameSfx('term_trace_warn', 0.45, 0, true);
      this.tracePct = Math.min(100, this.tracePct + 12);
    }

    for (const line of out.lines) {
      this.pushLine(line, out.ok ? 'ok' : 'err');
    }
    this.refreshAll();
  }

  private pushLine(text: string, kind: OutputLine['kind']): void {
    this.lines.push({ text, kind });
    if (this.lines.length > 140) this.lines.shift();
  }

  private refreshAll(): void {
    const net = this.world.networksBySiteId[this.session.siteId] ?? this.world.getOrBuildPartner(this.session.siteId);
    const host = net?.nodes.find((n) => n.id === this.session.currentHostId);

    this.bezel.classList.toggle('remote', this.session.routeHops.length > 1);
    this.bezel.classList.toggle('traced', this.tracePct >= 30);
    this.titleEl.textContent = `HARBORNET '86 // ${net?.directory.displayName ?? 'LOCAL'} (${net?.directory.publicIp ?? '127.0.0.1'})`;
    const shortHost = (host?.hostname ?? 'local').replace(/^bldg_/, '').replace(/_/g, '-').slice(0, 16);
    this.promptEl.textContent = `${this.session.privilege}@${shortHost}>`;

    this.statusEl.innerHTML = `
      <span class="tn-pill">PRIV: ${this.session.privilege.toUpperCase()}</span>
      <span class="tn-pill">RAM: ${this.tower.ramCapacityGb} GB</span>
      <span class="tn-pill ${this.tracePct > 0 ? 'warn' : ''}">TRACE: ${this.tracePct}%</span>
    `;

    this.logEl.innerHTML = '';
    for (const l of this.lines) {
      const div = document.createElement('div');
      div.className = l.kind === 'cmd' ? 'tn-line-cmd' : l.kind === 'ok' ? 'tn-line-ok' : l.kind === 'err' ? 'tn-line-err' : '';
      div.textContent = l.text;
      this.logEl.appendChild(div);
    }
    this.logEl.scrollTop = this.logEl.scrollHeight;

    if (net) this.renderSubnetMap(net);
    this.renderSideList();
  }

  private renderSubnetMap(net: BuildingNetwork): void {
    const zones: ('dmz' | 'office' | 'restricted')[] = ['dmz', 'office', 'restricted'];
    const pos = new Map<string, { x: number; y: number }>();
    const zoneY: Record<string, number> = { dmz: 36, office: 104, restricted: 170 };

    for (const z of zones) {
      const zNodes = net.nodes.filter((n) => n.zone === z);
      const step = zNodes.length > 0 ? 360 / (zNodes.length + 1) : 180;
      zNodes.forEach((n, i) => {
        pos.set(n.id, { x: Math.round(20 + step * (i + 1)), y: zoneY[z] });
      });
    }

    const parts: string[] = [
      `<text x="8" y="16" fill="#6dceff" font-size="9" opacity="0.8">DMZ</text>`,
      `<text x="8" y="88" fill="#ffd164" font-size="9" opacity="0.8">OFFICE</text>`,
      `<text x="8" y="154" fill="#ff7989" font-size="9" opacity="0.8">RESTRICTED</text>`,
    ];

    // Edges
    for (const n of net.nodes) {
      if (!n.parentId) continue;
      const a = pos.get(n.parentId);
      const b = pos.get(n.id);
      if (!a || !b) continue;
      const hasFw = n.firewallRules.some((r) => r.action === 'DENY');
      parts.push(
        `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${hasFw ? '#ff5c6c' : '#35d49a'}" stroke-width="${hasFw ? 2 : 1.2}" stroke-dasharray="${hasFw ? '4 2' : ''}" opacity="0.7" />`,
      );
    }

    // Nodes (solid-filled rounded pills so labels never clip or collide with edges)
    for (const n of net.nodes) {
      const p = pos.get(n.id);
      if (!p) continue;
      const isCur = n.id === this.session.currentHostId;
      const hasFw = n.firewallRules.some((r) => r.action === 'DENY');
      const fill = isCur ? '#ffd164' : n.kind === 'router' ? '#6dceff' : n.zone === 'restricted' ? '#ff7989' : '#66efd0';
      const label =
        n.kind === 'router' ? (hasFw ? 'FW-GW' : 'GW') :
        n.kind === 'server' ? 'SERV' :
        n.kind === 'computer' ? 'PC' :
        n.kind === 'camera' ? 'CAM' :
        n.kind === 'printer' ? 'PRNT' :
        n.kind === 'phone' ? 'PHON' : 'IOT';
      const w = 44;
      const h = 18;
      parts.push(
        `<g data-host="${n.id}" style="cursor:pointer">` +
          `<rect x="${p.x - w / 2}" y="${p.y - h / 2}" width="${w}" height="${h}" rx="4" fill="#0b1116" stroke="${fill}" stroke-width="${isCur ? 2.2 : 1.3}" />` +
          `<text x="${p.x}" y="${p.y + 3}" text-anchor="middle" fill="${fill}" font-size="8" font-weight="700">${label}</text>` +
          `<text x="${p.x}" y="${p.y + 20}" text-anchor="middle" fill="#a8d5c6" font-size="7.5">${n.localIp}</text>` +
        `</g>`,
      );
    }

    this.mapSvg.innerHTML = parts.join('');
    this.mapSvg.querySelectorAll<SVGGElement>('g[data-host]').forEach((g) => {
      g.addEventListener('click', () => {
        const hostId = g.dataset.host;
        if (hostId && hostId !== this.session.currentHostId) this.runCommand(`go ${hostId}`);
      });
    });
  }

  private renderSideList(): void {
    this.listEl.innerHTML = '';
    if (this.activeTab === 'directory') {
      const hits = this.api.searchDirectory(this.searchEl.value).slice(0, 24);
      for (const entry of hits) {
        const row = document.createElement('div');
        row.className = 'tn-dir-item';
        row.innerHTML = `
          <div class="tn-dir-meta">
            <span class="tn-dir-name">${entry.displayName}${entry.isBigScore ? ' ★' : ''}</span>
            <span class="tn-dir-sub">${entry.publicIp} · ${entry.district} · ${entry.archetype}</span>
          </div>
          <div class="tn-dir-actions">
            <button type="button" class="tn-chip" data-act="scan">SCAN</button>
            <button type="button" class="tn-chip" data-act="connect">CONN</button>
          </div>
        `;
        row.querySelector('[data-act="scan"]')!.addEventListener('click', () => this.runCommand(`scan ${entry.publicIp}`));
        row.querySelector('[data-act="connect"]')!.addEventListener('click', () => this.runCommand(`connect ${entry.publicIp}`));
        this.listEl.appendChild(row);
      }
      return;
    }

    // Notebook tab: known faults (clickable to fire `try`)
    for (const faultId of this.tower.knownFaultIds) {
      const row = document.createElement('div');
      row.className = 'tn-dir-item';
      row.innerHTML = `
        <div class="tn-dir-meta">
          <span class="tn-dir-name">${faultId}</span>
          <span class="tn-dir-sub">Known Library Fault · Instant Notebook Swap</span>
        </div>
        <div class="tn-dir-actions">
          <button type="button" class="tn-chip">TRY</button>
        </div>
      `;
      row.querySelector('button')!.addEventListener('click', () => this.runCommand(`try ${faultId}`));
      this.listEl.appendChild(row);
    }
  }
}
