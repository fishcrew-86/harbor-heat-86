import * as THREE from 'three';

/** Corners per piece. Every shape is cut into pieces this long, so one instanced draw can hold shapes of any size. */
const PIECE = 66;
/** Texels across: the shapes' corners take two each, the placed parts four */
const WIDE = 1024;
const TEXELS = 4;

const table = (texels: number): THREE.DataTexture => {
  const high = Math.max(1, Math.ceil(texels / WIDE));
  const map = new THREE.DataTexture(new Float32Array(WIDE * high * 4), WIDE, high, THREE.RGBAFormat, THREE.FloatType);
  map.needsUpdate = true;
  return map;
};

/**
 * Many small shapes, each placed any number of times a frame, in one draw call. An instance is a piece of a placed part,
 * and the vertex shader looks its corners up. The geometry itself is empty, so nothing else that reads it (a shadow
 * pass, a raycast, a bounding box) sees the parts: `corners` tells where they are.
 */
export class PartPool {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.Material>;
  private readonly shapes: { first: number; pieces: number }[] = [];
  private readonly model: THREE.DataTexture;
  private readonly placed: THREE.DataTexture;
  private readonly piece: THREE.InstancedBufferAttribute;
  private parts = 0;
  private pieces = 0;

  /** The geometries need `position`, `normal` and a number per corner, `paint`; there's room for `most` parts at once */
  constructor(shapes: readonly THREE.BufferGeometry[], material: THREE.Material, private readonly most: number) {
    let corners = 0;
    for (const { attributes } of shapes) {
      const pieces = Math.ceil(attributes.position.count / PIECE);
      this.shapes.push({ first: corners, pieces });
      corners += pieces * PIECE;
    }
    this.model = table(corners * 2);
    const data = this.model.image.data as unknown as Float32Array;
    shapes.forEach(({ attributes: { position, normal, paint } }, s) => {
      const { first, pieces } = this.shapes[s];
      for (let i = 0; i < pieces * PIECE; i++) {
        // the last piece is filled up with its last corner, which draws nothing
        const from = Math.min(i, position.count - 1), at = (first + i) * 8;
        data.set([position.getX(from), position.getY(from), position.getZ(from), paint.getX(from), normal.getX(from), normal.getY(from), normal.getZ(from)], at);
      }
    });
    this.placed = table(most * TEXELS);
    const longest = Math.max(...this.shapes.map((s) => s.pieces));
    this.piece = new THREE.InstancedBufferAttribute(new Float32Array(most * longest * 2), 2).setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PIECE * 3), 3));
    geometry.setAttribute('piece', this.piece);
    geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false; // the parts are all over the city
  }

  get count(): number {
    return this.parts;
  }

  clear(): void {
    this.parts = this.pieces = 0;
  }

  /** `look` and `fade` reach the shader as `partLook` and `partFade` */
  add(shape: number, { elements: m }: THREE.Matrix4, look: number, fade: number): void {
    if (this.parts === this.most) return;
    const { first, pieces } = this.shapes[shape], data = this.placed.image.data as unknown as Float32Array;
    let at = this.parts * TEXELS * 4;
    for (let row = 0; row < 3; row++) for (let column = 0; column < 4; column++) data[at++] = m[column * 4 + row];
    data[at++] = look;
    data[at] = fade;
    for (let i = 0; i < pieces; i++) this.piece.setXY(this.pieces++, this.parts, first + i * PIECE);
    this.parts++;
  }

  /** Hands the parts added since `clear` to the graphics card */
  finish(): void {
    this.mesh.geometry.instanceCount = this.pieces;
    this.mesh.visible = this.pieces > 0;
    if (!this.pieces) return;
    this.placed.needsUpdate = true;
    this.piece.clearUpdateRanges();
    this.piece.addUpdateRange(0, this.pieces * 2);
    this.piece.needsUpdate = true;
  }

  /** Every corner drawn, x, y and z in turn, worked out as the shader does it */
  corners(): Float32Array {
    const out = new Float32Array(this.pieces * PIECE * 3), v = new THREE.Vector3(), m = new THREE.Matrix4();
    const model = this.model.image.data as unknown as Float32Array, placed = this.placed.image.data as unknown as Float32Array;
    for (let i = 0; i < this.pieces; i++) {
      const at = this.piece.getX(i) * TEXELS * 4, first = this.piece.getY(i);
      m.identity();
      for (let j = 0; j < 12; j++) m.elements[(j % 4) * 4 + (j >> 2)] = placed[at + j];
      for (let k = 0; k < PIECE; k++) v.fromArray(model, (first + k) * 8).applyMatrix4(m).toArray(out, (i * PIECE + k) * 3);
    }
    return out;
  }

  /** Teaches a material's shader to place the parts; it can then read `partPaint`, `partLook` and `partFade` after `begin_vertex` */
  patch(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.uniforms.partModel = { value: this.model };
    shader.uniforms.partPlaced = { value: this.placed };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
attribute vec2 piece;
uniform sampler2D partModel;
uniform sampler2D partPlaced;
vec4 partTexel(sampler2D map, int i) { return texelFetch(map, ivec2(i % ${WIDE}, i / ${WIDE}), 0); }`)
      .replace('#include <beginnormal_vertex>', `
	int partCorner = (int(piece.y + 0.5) + gl_VertexID) * 2, partAt = int(piece.x + 0.5) * ${TEXELS};
	mat4 partFrame = transpose(mat4(partTexel(partPlaced, partAt), partTexel(partPlaced, partAt + 1), partTexel(partPlaced, partAt + 2), vec4(0.0, 0.0, 0.0, 1.0)));
	vec4 partPoint = partTexel(partModel, partCorner), partExtra = partTexel(partPlaced, partAt + 3);
	float partPaint = partPoint.w, partLook = partExtra.x, partFade = partExtra.y;
	mat3 partTurn = mat3(partFrame);
	// as three.js does for instances: a normal goes the other way about a stretch
	vec3 objectNormal = partTurn * (partTexel(partModel, partCorner + 1).xyz / vec3(dot(partTurn[0], partTurn[0]), dot(partTurn[1], partTurn[1]), dot(partTurn[2], partTurn[2])));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = (partFrame * vec4(partPoint.xyz, 1.0)).xyz;');
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.model.dispose();
    this.placed.dispose();
  }
}
