/**
 * Mouldings, ribs and shingles are a few centimetres deep. From across a street their sides are thinner than a pixel, so
 * they show in one pixel and miss the next, and a long line breaks into dashes. This eases them flat as they get that
 * small: what stands off a wall sinks back towards it, and a shingle's front edge takes the light of the slope it lies on.
 *
 * A corner carries what it needs in one byte: 0 for nothing, then the wall's side with how far it stands off, then the
 * side a roof slope faces.
 */

/** Order matters: the shader has the same */
export const TRIM_SIDES = ['north', 'east', 'south', 'west'] as const;
export type TrimSide = (typeof TRIM_SIDES)[number];
/** How far off the wall a corner can say it is, in steps of 2 cm */
const DEEPEST = 30;
const STEPS = DEEPEST + 1;
/** Side groups before the roof slopes: each side's fittings, then each side's stepped mouldings */
const GROUPS = 8;

/**
 * The byte for a corner standing this many metres off a wall that faces `side`. A `stepped` moulding (a cornice) is deep,
 * but each of its steps is thin: it eases sooner, and only until the steps are level, so the roof edge keeps its shape.
 */
export function wallTrim(side: TrimSide, off: number, stepped = false): number {
  // what is all but painted on stays where it is
  return off <= 0.025 ? 0 : 1 + (TRIM_SIDES.indexOf(side) + (stepped ? 4 : 0)) * STEPS + Math.min(DEEPEST, Math.round(off * 50));
}
/** The byte for a shingle on a slope that faces `side` */
export const roofTrim = (side: TrimSide): number => 1 + GROUPS * STEPS + TRIM_SIDES.indexOf(side);

/** The picture's height in pixels, kept by the post effects */
export const TRIM_UNIFORMS = { trimView: { value: 720 } };

export const TRIM_VERTEX = /* glsl */ `
attribute float relief;
uniform float trimView;
/** How much of a depth is left, 1 near by to 0 where it is less than a pixel */
float trimLeft(float deep, float away) {
	return smoothstep(0.8, 3.0, deep * projectionMatrix[1][1] * trimView * 0.5 / max(away, 0.1));
}
/** Moves a corner and turns its normal */
void easeTrim(inout vec3 at, inout vec3 facing) {
	if (relief == 0.0) return;
	float code = (relief < 0.0 ? relief + 256.0 : relief) - 1.0;
	float side = floor(code / ${STEPS.toFixed(1)}), deep = code - side * ${STEPS.toFixed(1)};
	bool roof = side > ${(GROUPS - 0.5).toFixed(1)}, stepped = !roof && side > 3.5;
	if (roof) side = deep;
	else if (stepped) side -= 4.0;
	deep *= 0.02;
	vec3 out_ = side < 0.5 ? vec3(0.0, 0.0, -1.0) : side < 1.5 ? vec3(1.0, 0.0, 0.0) : side < 2.5 ? vec3(0.0, 0.0, 1.0) : vec3(-1.0, 0.0, 0.0);
	float away = -(modelViewMatrix * vec4(at, 1.0)).z;
	if (roof) {
		facing = normalize(mix(normalize(out_ * 0.3 + vec3(0.0, 0.95, 0.0)), facing, trimLeft(0.065, away)));
		return;
	}
	float left = trimLeft(stepped ? 0.08 : deep, away);
	at -= out_ * max(0.0, deep - (stepped ? 0.16 : 0.02)) * 0.8 * (1.0 - left);
	facing = normalize(facing + out_ * 2.0 * (1.0 - left));
}`;
