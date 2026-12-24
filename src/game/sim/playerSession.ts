import type { CareerEconomyState } from '../data/types';

/** Per-player session state keyed by playerId (ADR-013, ADR-025). */
export interface PlayerSession {
  playerId: string;
  agentId: string;
  bayIndex: number;
  career: CareerEconomyState;
  online: boolean;
}
