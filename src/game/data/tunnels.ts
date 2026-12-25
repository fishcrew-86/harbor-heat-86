import type { RampDef } from './types';

/**
 * A tunnel is data, never code (#643). Everything is an axis-aligned box in metres, x/z in the middle, y 0 the street.
 *
 * - `floors` meet end to end; `ramps` join a floor to the street (or two floors).
 * - `openings` are the holes in the street: one over every part of a ramp that has no ceiling.
 * - `walls` stand just outside the floors, ramps and openings and reach up to the street beside an opening.
 * - `ceilings` cover every floor and ramp that has no opening above it, and are solid from `y` up to the street.
 *
 * `npm run verify:spatial` says what doesn't fit. The worked example is harness/testTunnel.ts.
 */
export interface TunnelDef {
  id: string;
  name: string;
  floors: TunnelFloor[];
  ramps: TunnelRamp[];
  walls: TunnelWall[];
  ceilings: TunnelCeiling[];
  openings: TunnelRect[];
  exits: TunnelExit[];
  /** Without any, a plain row of them down the middle */
  lamps?: TunnelLamp[];
}

export interface TunnelRect {
  id: string;
  x: number;
  z: number;
  /** Along x */
  width: number;
  /** Along z */
  depth: number;
}

export interface TunnelFloor extends TunnelRect { y: number }

/** `dirX`/`dirZ` point UP the slope, `length` is measured flat along it and `width` across it */
export type TunnelRamp = Pick<RampDef, 'id' | 'x' | 'z' | 'length' | 'width' | 'dirX' | 'dirZ' | 'baseY' | 'topY' | 'stairs'>;

export interface TunnelWall extends TunnelRect { baseY: number; topY: number }

/** `y` is the underside */
export interface TunnelCeiling extends TunnelRect { y: number }

/** A lamp: amber ones in cages, `n` the wall it hangs on facing the tunnel (none: from the ceiling), or a white work light */
export interface TunnelLamp { id: string; x: number; y: number; z: number; kind: 'amber' | 'work'; nx?: number; nz?: number }

/** A way out, for police, the minimap and [M] */
export interface TunnelExit {
  id: string;
  name: string;
  x: number;
  z: number;
  y: number;
  fits: 'cars' | 'foot';
  /** The street's road node this way out comes up at */
  roadNodeId?: string;
}

/** Room a truck needs, and what the ramps may ask of it */
export const TUNNEL_CLEAR_HEIGHT = 4.6;
export const TUNNEL_MAX_SLOPE_DEG = 15;
/** Stairs are for people */
export const TUNNEL_MAX_STAIR_DEG = 35;
