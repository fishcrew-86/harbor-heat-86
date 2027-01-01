import type { RoomKind } from '../data/walkIns';
import type { FloorPattern, Shade } from './roomPatterns';
import type { PrintName } from './roomPrints';

/** How each kind of walk-in room is finished. Where a list has several entries, each building picks one by its id. */
export interface RoomStyle {
  /** Wall finish over the lower wall, whose colour is one of the room's own or a fixed one */
  walls: { over: Shade; under: Shade; dado: 'wood' | 'seat' | 'wall' | number; height: number; hue?: number }[];
  floors: { pattern: FloorPattern; colors?: [string, string] }[];
  ceiling: { shade: Shade; color: number };
  lamp: string;
  cornice: 'cornice' | 'trim' | null;
  beams?: 'ibeam' | 'timber';
  /** Timber beams both ways */
  coffers?: boolean;
  /** Ducts, pipes, painted lines on the floor */
  works?: boolean;
  /** Things to hang, in turn, and how far apart. 'print' is the next picture in `prints` */
  decor: string[];
  prints: PrintName[];
  framed: boolean;
  step: number;
  overhead: string[];
  windows: 'curtains' | 'blinds' | null;
  sign?: 'neon' | 'plate';
  heat?: boolean;
}

export const STYLES: Record<RoomKind, RoomStyle> = {
  house: {
    walls: [{ over: 'stripes', under: 'beadboard', dado: 0xe6ddc8, height: 0.92 }, { over: 'sprigs', under: 'plaster', dado: 'wall', height: 0.92 }, { over: 'plaster', under: 'planks', dado: 'wood', height: 0.92 }],
    floors: [{ pattern: 'boards' }, { pattern: 'parquet' }, { pattern: 'boards' }], ceiling: { shade: 'plaster', color: 0xf0e9d8 }, lamp: 'lamp_bowl', cornice: 'cornice',
    decor: ['clock_sun', 'print', 'shelf', 'hooks', 'print', 'mirror', 'gulls', 'print', 'phone', 'shelf', 'print'], prints: ['yacht', 'portrait', 'hills', 'fruit', 'calendar', 'lighthouse', 'sunset', 'certificate', 'bold'],
    framed: true, step: 2.3, overhead: ['smoke'], windows: 'curtains', heat: true,
  },
  flats: {
    walls: [{ over: 'stripes', under: 'planks', dado: 'wood', height: 1 }, { over: 'arches', under: 'plaster', dado: 'seat', height: 0.92 }],
    floors: [{ pattern: 'checker' }, { pattern: 'terrazzo' }], ceiling: { shade: 'plaster', color: 0xe9dfca }, lamp: 'lamp_bowl', cornice: 'cornice',
    decor: ['print', 'noticeboard', 'mirror', 'print', 'extinguisher', 'shelf', 'print', 'hooks', 'clock_sun', 'mailslots', 'print', 'payphone'], prints: ['lighthouse', 'hills', 'bold', 'yacht', 'festival', 'sunset', 'portrait', 'staff', 'fruit'],
    framed: true, step: 2.4, overhead: ['smoke', 'sprinkler'], windows: 'curtains', heat: true,
  },
  motel: {
    walls: [{ over: 'arches', under: 'planks', dado: 'wood', height: 1 }, { over: 'stripes', under: 'padded', dado: 'seat', height: 1 }],
    floors: [{ pattern: 'rings' }, { pattern: 'terrazzo' }], ceiling: { shade: 'plaster', color: 0xeee0ca }, lamp: 'lamp_globe', cornice: 'cornice',
    decor: ['print', 'sconce', 'print', 'sconce', 'mirror', 'payphone', 'sconce', 'print', 'clock_sun', 'extinguisher', 'sconce'], prints: ['sunset', 'yacht', 'festival', 'city', 'lighthouse', 'bold', 'hills'],
    framed: true, step: 2.4, overhead: ['vent', 'smoke', 'sprinkler'], windows: 'curtains', sign: 'neon',
  },
  shop: {
    walls: [{ over: 'plaster', under: 'planks', dado: 'wood', height: 1.05 }, { over: 'stripes', under: 'plaster', dado: 'seat', height: 1.05 }, { over: 'plaster', under: 'beadboard', dado: 0x4d7470, height: 1.05 }],
    floors: [{ pattern: 'boards' }, { pattern: 'cabochon', colors: ['#dccfb0', '#7c4634'] }, { pattern: 'checker', colors: ['#dcd2b8', '#7f9c98'] }], ceiling: { shade: 'hung', color: 0xefeadc }, lamp: 'lamp_panel', cornice: 'trim',
    decor: ['print', 'clock', 'shelf', 'print', 'extinguisher', 'noticeboard', 'print', 'phone', 'mirror', 'print', 'aircon'], prints: ['sale', 'hours', 'festival', 'face', 'days', 'pie', 'city', 'tide'],
    framed: true, step: 1.9, overhead: ['vent', 'smoke', 'sprinkler'], windows: null, sign: 'neon',
  },
  pawn: {
    walls: [{ over: 'stripes', under: 'planks', dado: 'wood', height: 1.05 }],
    floors: [{ pattern: 'boards' }], ceiling: { shade: 'hung', color: 0xe9e2d0 }, lamp: 'lamp_panel', cornice: 'trim',
    decor: ['print', 'clock', 'noticeboard', 'print', 'extinguisher', 'mirror', 'print', 'aircon'], prints: ['certificate', 'laser', 'portrait', 'invader', 'hours', 'city'],
    framed: true, step: 1.9, overhead: ['vent', 'smoke', 'fan'], windows: null, sign: 'neon',
  },
  cafe: {
    walls: [{ over: 'plaster', under: 'tiles', dado: 0xb84a3c, height: 1.15 }],
    floors: [{ pattern: 'checker' }], ceiling: { shade: 'hung', color: 0xefeadc }, lamp: 'lamp_globe', cornice: 'trim',
    decor: ['print', 'clock', 'print', 'noticeboard', 'print', 'extinguisher', 'phone', 'shelf'], prints: ['menu', 'pie', 'festival', 'yacht', 'hours'],
    framed: true, step: 2, overhead: ['vent', 'fan', 'smoke'], windows: null, sign: 'neon',
  },
  office: {
    walls: [{ over: 'plaster', under: 'planks', dado: 'wood', height: 1 }, { over: 'plaster', under: 'plaster', dado: 'seat', height: 1, hue: 0xd2c8ae }, { over: 'planks', under: 'planks', dado: 'wood', height: 1, hue: 0xc2a27a }],
    floors: [{ pattern: 'carpet' }, { pattern: 'cabochon', colors: ['#b9b59f', '#5a6a68'] }, { pattern: 'carpet', colors: ['#7b6a58', '#73624f'] }], ceiling: { shade: 'hung', color: 0xefeadc }, lamp: 'lamp_panel', cornice: 'trim',
    decor: ['clock', 'print', 'noticeboard', 'print', 'extinguisher', 'hooks', 'print', 'aircon', 'print', 'shelf', 'phone'], prints: ['planner', 'sales', 'city', 'rowers', 'certificate', 'routes', 'bold', 'staff', 'calendar'],
    framed: true, step: 2.5, overhead: ['vent', 'smoke', 'sprinkler'], windows: 'blinds', sign: 'plate', heat: true,
  },
  phone: {
    walls: [{ over: 'plaster', under: 'plaster', dado: 0x55717a, height: 1.15 }],
    floors: [{ pattern: 'checker' }], ceiling: { shade: 'hung', color: 0xe9ebe4 }, lamp: 'lamp_panel', cornice: 'trim',
    decor: ['print', 'clock', 'fusebox', 'noticeboard', 'print', 'extinguisher', 'toolboard', 'phone', 'print', 'firstaid', 'timeclock', 'aircon'], prints: ['city', 'planner', 'staff', 'rota', 'days', 'noSmoking', 'engine'],
    framed: false, step: 2.4, overhead: ['vent', 'sprinkler', 'smoke'], windows: 'blinds', sign: 'plate', works: false,
  },
  works: {
    walls: [{ over: 'blocks', under: 'blocks', dado: 0x47675f, height: 1.45 }, { over: 'bricks', under: 'bricks', dado: 0x8a4a38, height: 1.45, hue: 0xb9b09c }, { over: 'corrugated', under: 'blocks', dado: 0x3f5a6a, height: 1.45 }],
    floors: [{ pattern: 'concrete' }, { pattern: 'blocks', colors: ['#7a6550', '#6c5845'] }, { pattern: 'concrete' }], ceiling: { shade: 'deck', color: 0xa9aca4 }, lamp: 'lamp_batten', cornice: null, beams: 'ibeam', works: true,
    decor: ['toolboard', 'print', 'fusebox', 'extinguisher', 'print', 'clock', 'firstaid', 'hosereel', 'print', 'timeclock', 'noticeboard', 'print', 'phone'], prints: ['safety', 'engine', 'tyres', 'days', 'noSmoking', 'rota', 'hands', 'calendar'],
    framed: false, step: 2.2, overhead: ['sprinkler'], windows: null, sign: 'plate',
  },
  store: {
    walls: [{ over: 'corrugated', under: 'blocks', dado: 0x5a6a52, height: 1.45, hue: 0xc0b79f }, { over: 'bricks', under: 'bricks', dado: 0x6d5a48, height: 1.45, hue: 0xc2a183 }, { over: 'blocks', under: 'blocks', dado: 0x4a6478, height: 1.45 }],
    floors: [{ pattern: 'concrete' }], ceiling: { shade: 'deck', color: 0xa5a090 }, lamp: 'lamp_bay', cornice: null, beams: 'ibeam', works: true,
    decor: ['print', 'fusebox', 'extinguisher', 'print', 'hosereel', 'noticeboard', 'clock', 'print', 'timeclock', 'firstaid', 'print', 'toolboard'], prints: ['load', 'routes', 'days', 'safety', 'hands', 'rota', 'noSmoking', 'staff'],
    framed: false, step: 2.4, overhead: ['sprinkler'], windows: null, sign: 'plate',
  },
  arcade: {
    walls: [{ over: 'plaster', under: 'padded', dado: 0x2f6f86, height: 1.2 }],
    floors: [{ pattern: 'rings', colors: ['#2c2444', '#7a3f86'] }], ceiling: { shade: 'hung', color: 0x57507a }, lamp: 'lamp_panel', cornice: 'trim',
    decor: ['print', 'speaker', 'print', 'clock', 'print', 'extinguisher', 'speaker'], prints: ['invader', 'laser', 'tide', 'festival'],
    framed: true, step: 2, overhead: ['vent', 'sprinkler', 'smoke'], windows: null, sign: 'neon',
  },
  cinema: {
    walls: [{ over: 'padded', under: 'planks', dado: 'wood', height: 1 }],
    floors: [{ pattern: 'rings', colors: ['#5e222c', '#8a5a34'] }], ceiling: { shade: 'plaster', color: 0x9c7266 }, lamp: 'lamp_globe', cornice: 'cornice', coffers: true, beams: 'timber',
    decor: ['print', 'sconce', 'print', 'sconce', 'print', 'extinguisher', 'speaker', 'sconce', 'payphone'], prints: ['tide', 'laser', 'festival', 'face', 'sunset'],
    framed: true, step: 2.4, overhead: ['vent', 'smoke'], windows: null, sign: 'neon',
  },
  bath: {
    walls: [{ over: 'beadboard', under: 'tiles', dado: 0x3f8f98, height: 1.45 }],
    floors: [{ pattern: 'checker' }], ceiling: { shade: 'beadboard', color: 0xeff3ea }, lamp: 'lamp_globe', cornice: 'trim', beams: 'timber',
    decor: ['print', 'clock', 'hooks', 'print', 'mirror', 'firstaid', 'hooks', 'print', 'radiator', 'extinguisher'], prints: ['yacht', 'lighthouse', 'festival', 'hours', 'sunset'],
    framed: true, step: 2.4, overhead: ['vent', 'fan'], windows: 'blinds', sign: 'neon',
  },
  light: {
    walls: [{ over: 'plaster', under: 'beadboard', dado: 0x35566e, height: 1 }],
    floors: [{ pattern: 'boards' }], ceiling: { shade: 'beadboard', color: 0xe9e3d2 }, lamp: 'lamp_shade', cornice: 'trim', beams: 'timber',
    decor: ['print', 'clock', 'shelf', 'hooks', 'print', 'fusebox', 'print', 'phone', 'extinguisher'], prints: ['routes', 'lighthouse', 'yacht', 'calendar'],
    framed: true, step: 1.9, overhead: ['smoke'], windows: 'curtains', heat: true,
  },
  club: {
    walls: [{ over: 'planks', under: 'padded', dado: 'seat', height: 1, hue: 0x8a6448 }, { over: 'arches', under: 'planks', dado: 'wood', height: 1, hue: 0x8c6a58 }, { over: 'stripes', under: 'planks', dado: 'wood', height: 1, hue: 0x6d7a62 }],
    floors: [{ pattern: 'boards' }, { pattern: 'parquet' }, { pattern: 'rings', colors: ['#5c3038', '#8f5a34'] }], ceiling: { shade: 'plaster', color: 0xb79f84 }, lamp: 'lamp_shade', cornice: 'cornice', coffers: true, beams: 'timber',
    decor: ['print', 'sconce', 'mirror', 'sconce', 'print', 'clock_sun', 'sconce', 'print', 'speaker', 'hooks'], prints: ['yacht', 'bold', 'sunset', 'portrait', 'city'],
    framed: true, step: 2, overhead: ['fan', 'smoke'], windows: 'curtains', sign: 'neon',
  },
};

/** Which of a kind's finishes a building gets, from its id */
export const finishPick = (id: string): number => id.length + Number(id.replace(/\D/g, ''));
/** The floor drawn in a walk-in room */
export const roomFloor = (id: string, kind: RoomKind) => STYLES[kind].floors[finishPick(id) % STYLES[kind].floors.length];
