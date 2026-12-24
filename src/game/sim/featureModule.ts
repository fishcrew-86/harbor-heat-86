import type { AgentState, CityConfig, ItemEntity, VehicleState } from '../data/types';
import type { PlayerSession } from './playerSession';
import type { SimRng, TownClock } from './simClock';

export interface SimCommand {
  type: string;
  payload?: unknown;
}

export interface SimContext {
  readonly city: CityConfig;
  readonly townClock: TownClock;
  readonly rng: SimRng;
  nextId(prefix: string): string;
  getPlayer(playerId: string): PlayerSession | undefined;
  getPlayerAgent(playerId: string): AgentState | undefined;
  pushEvent(playerId: string, text: string, tone?: 'info' | 'gold' | 'alert' | 'success'): void;
  readonly items: ItemEntity[];
  readonly vehicles: VehicleState[];
  readonly agents: AgentState[];
}

export interface SimFeatureModule {
  readonly id: string;
  tick?(ctx: SimContext, dt: number): void;
  handleCommand?(ctx: SimContext, playerId: string, cmd: SimCommand): boolean;
  reset?(ctx: SimContext): void;
}
