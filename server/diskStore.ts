import * as fs from 'node:fs';
import * as path from 'node:path';
import { SAVE_SCHEMA_VERSION, type CrewRoomSave } from './types';
import { normalizeCrewCode } from './validators';

export interface SaveStore {
  load(crewCode: string): CrewRoomSave | null;
  save(record: CrewRoomSave): void;
  listCrewCodes(): string[];
}

export function createEmptyCrewSave(crewCode: string, nowMs = Date.now()): CrewRoomSave {
  return {
    version: SAVE_SCHEMA_VERSION,
    crewCode,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    townClockSec: 12 * 3600,
    dayNumber: 1,
    blockedBridgeIds: [],
    brokenGlassIds: [],
    bayOwners: {},
    hideoutReservations: {},
    players: {},
  };
}

/** Fast in-memory store for unit tests and headless scenarios. */
export class MemorySaveStore implements SaveStore {
  private readonly records = new Map<string, string>();

  public load(crewCode: string): CrewRoomSave | null {
    const code = normalizeCrewCode(crewCode);
    if (!code) return null;
    const raw = this.records.get(code);
    if (!raw) return null;
    return JSON.parse(raw) as CrewRoomSave;
  }

  public save(record: CrewRoomSave): void {
    const code = normalizeCrewCode(record.crewCode);
    if (!code) throw new Error(`Invalid crewCode: ${record.crewCode}`);
    this.records.set(code, JSON.stringify(record));
  }

  public listCrewCodes(): string[] {
    return Array.from(this.records.keys()).sort();
  }
}

/**
 * Persistent JSON disk store with atomic temp-file write + rename.
 * Stores one save file per crew code: `<saveDir>/<CREW-CODE>.json`.
 */
export class DiskSaveStore implements SaveStore {
  private readonly saveDir: string;

  constructor(saveDir: string) {
    this.saveDir = saveDir;
  }

  private filePath(crewCode: string): string {
    const code = normalizeCrewCode(crewCode);
    if (!code) throw new Error(`Invalid crewCode: ${crewCode}`);
    return path.join(this.saveDir, `${code}.json`);
  }

  public load(crewCode: string): CrewRoomSave | null {
    const fp = this.filePath(crewCode);
    if (!fs.existsSync(fp)) return null;
    const parsed = JSON.parse(fs.readFileSync(fp, 'utf8')) as Partial<CrewRoomSave>;
    if (!parsed || parsed.version !== SAVE_SCHEMA_VERSION || typeof parsed.crewCode !== 'string') {
      return null;
    }
    return {
      ...createEmptyCrewSave(parsed.crewCode),
      ...parsed,
      bayOwners: parsed.bayOwners ?? {},
      hideoutReservations: parsed.hideoutReservations ?? {},
      players: parsed.players ?? {},
      blockedBridgeIds: Array.isArray(parsed.blockedBridgeIds) ? parsed.blockedBridgeIds : [],
      brokenGlassIds: Array.isArray(parsed.brokenGlassIds) ? parsed.brokenGlassIds : [],
    };
  }

  public save(record: CrewRoomSave): void {
    fs.mkdirSync(this.saveDir, { recursive: true });
    const fp = this.filePath(record.crewCode);
    const tmp = `${fp}.tmp-${process.pid}-${Date.now()}`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(record, null, 2), 'utf8');
      fs.renameSync(tmp, fp);
    } catch (error) {
      try {
        fs.rmSync(tmp, { force: true }); // half a file is no use, and they would pile up on a full disk
      } catch {
        // the folder itself is locked
      }
      throw error;
    }
  }

  public listCrewCodes(): string[] {
    if (!fs.existsSync(this.saveDir)) return [];
    return fs
      .readdirSync(this.saveDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.slice(0, -5))
      .sort();
  }
}
