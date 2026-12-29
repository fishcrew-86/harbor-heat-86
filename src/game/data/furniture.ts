import type { PropDef } from './types';

/**
 * The shared furniture catalogue (#241): one line of map data gives a piece its collision here, its look in
 * render/furnitureMeshes.ts and, for seats, machines and papers, what [E] does with it.
 */
export type PieceKind =
  | 'sofa' | 'armchair' | 'chair' | 'stool' | 'lounger'
  | 'table' | 'cafe' | 'desk' | 'terminal' | 'counter' | 'bar' | 'coffee' | 'drafting' | 'bench'
  | 'bookcase' | 'files' | 'safe' | 'mainframe' | 'screens' | 'plant' | 'planter' | 'directory' | 'statue' | 'globe'
  | 'flag' | 'engine' | 'clay' | 'show_car' | 'turnstile' | 'rail' | 'booth' | 'vault' | 'piano' | 'jukebox'
  | 'bed' | 'nightstand' | 'wardrobe' | 'kitchen' | 'fridge' | 'tv' | 'bath' | 'toilet' | 'basin'
  | 'lockers' | 'shelf' | 'rack' | 'cabinet' | 'screen' | 'seats' | 'workbench' | 'lathe' | 'crates' | 'press' | 'plane' | 'lens' | 'pool_table' | 'flowers'
  | 'floor_lamp' | 'sculpture' | 'ac' | 'pool' | 'dish' | 'tank' | 'scope' | 'loan_desk' | 'lift_post'
  | 'showcase' | 'pawn_till' | 'electronics' | 'amps' | 'keyboard' | 'bicycle';

export interface Piece {
  kind: PieceKind;
  x: number;
  z: number;
  /** Quarter turns: which way the front faces, 0 = +z, 1 = +x, 2 = -z, 3 = -x */
  turn?: 0 | 1 | 2 | 3;
  /** Side to side, and front to back, where the kind's usual size won't do */
  len?: number;
  dep?: number;
  color?: number;
  /** What [E] calls it and says. A piece with text can be read */
  action?: string;
  text?: string;
}

const SIZE: Record<PieceKind, [width: number, depth: number, height: number]> = {
  sofa: [3, 1.1, 0.82], armchair: [0.85, 0.85, 0.95], chair: [0.6, 0.6, 1], stool: [0.42, 0.42, 0.76], lounger: [0.75, 1.9, 0.5],
  table: [1.5, 1, 0.46], cafe: [0.9, 0.9, 0.78], desk: [2.2, 1, 0.8], terminal: [1.5, 0.85, 1.25], counter: [4, 0.9, 1.12], bar: [4, 0.8, 1.12],
  coffee: [1.4, 0.7, 1.5], drafting: [1.6, 0.9, 1.15], bench: [3, 0.9, 1.35],
  bookcase: [3, 0.5, 2.3], files: [2.4, 0.6, 1.4], safe: [1, 0.9, 1.4], mainframe: [1.6, 0.9, 2], screens: [5, 0.4, 3], plant: [0.9, 0.9, 0.8],
  planter: [4, 1, 0.9], directory: [2.2, 0.36, 2.2], statue: [1.5, 1.1, 2.9], globe: [0.7, 0.7, 1.3], flag: [0.4, 0.4, 2.7],
  engine: [1.3, 1, 1.4], clay: [2, 4.4, 1.35], show_car: [2.2, 4.8, 1.5], turnstile: [0.34, 1.5, 1.05], rail: [4, 0.12, 1.05],
  booth: [1.8, 1.8, 2.5], vault: [3, 0.7, 3], piano: [1.6, 1.9, 1.2], jukebox: [1, 0.7, 1.6],
  bed: [1.7, 2.1, 0.65], nightstand: [0.55, 0.45, 0.6], wardrobe: [1.5, 0.65, 2.1], kitchen: [2.6, 0.7, 2.1], fridge: [0.8, 0.75, 1.8], tv: [1.2, 0.55, 1.15],
  bath: [2.1, 0.85, 0.6], toilet: [0.5, 0.75, 0.9], basin: [0.6, 0.5, 1],
  lockers: [2.4, 0.5, 1.9], shelf: [2.4, 0.5, 2.1], rack: [2.2, 0.6, 1.7], cabinet: [0.8, 0.85, 1.8], screen: [10, 0.3, 3.4], seats: [5, 0.75, 1], workbench: [2.6, 0.8, 1.5], lathe: [2.2, 0.8, 1.35], crates: [2.2, 1.6, 2], press: [4.2, 1.9, 2.1], plane: [8.4, 7, 2.5], lens: [1.7, 1.7, 3.2], pool_table: [2.6, 1.45, 0.85],
  flowers: [2.4, 0.8, 1.4], floor_lamp: [0.4, 0.4, 1.9], sculpture: [1.5, 1.5, 2.8], ac: [3, 1.8, 1.5], pool: [6, 3.4, 0.55], dish: [1.8, 1.8, 2.6], tank: [2.8, 2.8, 3.6], scope: [0.4, 0.4, 1.1], lift_post: [0.5, 0.4, 3.7], loan_desk: [1.84, 1.46, 1.5],
  showcase: [2.6, 0.72, 1.08], pawn_till: [2.6, 0.9, 1.12], electronics: [2.4, 0.5, 2.24], amps: [2.4, 0.6, 2.65], keyboard: [1.3, 0.5, 0.96], bicycle: [1.8, 0.46, 1],
};

export const pieceSize = (p: Piece) => {
  const [w, d, h] = SIZE[p.kind];
  return { width: p.len ?? w, depth: p.dep ?? d, height: h };
};

/** Seats and machines work without being told; anything else needs its own `text` */
const USES: Partial<Record<PieceKind, { kind: 'sit' | 'scope' | 'run'; action: string; text?: string }>> = {
  sofa: { kind: 'sit', action: 'Sit down' }, armchair: { kind: 'sit', action: 'Sit down' }, chair: { kind: 'sit', action: 'Sit down' },
  stool: { kind: 'sit', action: 'Sit down' }, lounger: { kind: 'sit', action: 'Lie back' }, bed: { kind: 'sit', action: 'Sit on the bed' }, seats: { kind: 'sit', action: 'Take a seat' },
  scope: { kind: 'scope', action: 'Look through the telescope' }, coffee: { kind: 'run', action: 'Make a coffee', text: 'The machine hisses and fills a paper cup.' },
  cabinet: { kind: 'run', action: 'Play a game', text: 'GAME OVER. You came fourth. There were three players.' },
  pool_table: { kind: 'run', action: 'Take a shot', text: 'The eight ball drops first. It always does.' },
  workbench: { kind: 'run', action: 'Tidy the tools', text: 'Every tool back on its hook. One hook is still empty.' },
  rack: { kind: 'run', action: 'Browse the rail', text: 'Shoulder pads. All of it has shoulder pads.' },
  shelf: { kind: 'run', action: 'Browse the shelf', text: 'Nothing here you need. Two things you want.' },
  flowers: { kind: 'run', action: 'Smell the flowers', text: 'Carnations, lilies and a little diesel.' },
  showcase: { kind: 'run', action: 'Look in the case', text: 'Eleven wedding rings and a glass eye. Nobody asks.' },
  electronics: { kind: 'run', action: 'Change the channel', text: 'Channel 4: the harbor. Channel 7: also the harbor.' },
  amps: { kind: 'run', action: 'Strum a guitar', text: 'Out of tune, and five strings. Still sounds expensive.' },
  keyboard: { kind: 'run', action: 'Try the synthesizer', text: 'It only plays the one drum beat. It is a very good beat.' },
  crates: { kind: 'run', action: 'Knock on the crate', text: 'Solid. Whatever is in there is packed tight.' },
};
export const pieceUse = (p: Piece) => USES[p.kind] ?? (p.text ? { kind: 'read' as const, action: 'Read it' } : null);

const KIND: Partial<Record<PieceKind, PropDef['kind']>> = { table: 'table', cafe: 'table', rail: 'railing', planter: 'planter', booth: 'partition', vault: 'partition' };

/** Walkers go straight through anything lower than about 0.5 m, so low tables and loungers collide a little taller than they are drawn */
const KNEE = 0.55;

/** The piece's collision box, `turn` counting any turn of the building round it as well */
export function pieceProp(id: string, p: Piece, x: number, z: number, baseY: number, turn: number): PropDef {
  const { width, depth, height } = pieceSize(p);
  const side = turn % 2 === 1;
  return { id, kind: KIND[p.kind] ?? 'counter', x, z, baseY, width: side ? depth : width, depth: side ? width : depth, height: Math.max(height, KNEE), yaw: 0, color: p.color ?? 0x86573a, solid: true };
}
