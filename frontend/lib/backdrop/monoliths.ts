/** Concrete monoliths that topple end over end across an open floor, each leaving a print where it stood. */
import { camera } from "./blocks";
import { TOP, WAYS, crowd } from "./crowd";
import { build } from "./program";
import type { MakeScene, View } from "./stage";

const look = camera(30, 40);
/** Seconds that have gone by before anybody looks, so that there is something under way, and prints on the floor. */
const BEFORE = 12;
const STEP = 1 / 20;
const NOBODY = { x: 0, z: 0, near: 0 };

type Vec = readonly number[];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec) => a.map((n) => n / Math.hypot(...a));
/** Towards the light, and the two sides of a picture taken from there. */
const L = unit([-0.66, 0.6, 0.36]);
const LX = unit(look.R.map((n, i) => n - L[i] * dot(look.R, L)));
const LY = cross(L, LX);

/** Where the light's picture has to be put to hold everything that is seen: how much to each side, and by how much it is moved. */
export function lightFit(v: Pick<View, "w" | "h">, px: number) {
  const seen = [0, v.w].flatMap((x) => [0, v.h].flatMap((y) => [0, TOP].map((up) => {
    const [fx, fz] = look.floor(v, px, x, y + up * look.U[1] * px), p = [fx, up, fz];
    return [dot(p, LX), dot(p, LY)];
  })));
  const [x, y] = [0, 1].map((k) => ({ lo: Math.min(...seen.map((p) => p[k])) - 0.2, hi: Math.max(...seen.map((p) => p[k])) + 0.2 }));
  return { wide: x.hi - x.lo, high: y.hi - y.lo, fit: [2 / (x.hi - x.lo), 2 / (y.hi - y.lo), -(x.hi + x.lo) / (x.hi - x.lo), -(y.hi + y.lo) / (y.hi - y.lo)] };
}

const COMMON = `#version 300 es
precision highp float;
uniform vec3 R, U, V, L, LX, LY; uniform vec4 fit; uniform vec2 size; uniform float unit;
vec3 fromLight(vec3 p) { return vec3(vec2(dot(p, LX), dot(p, LY)) * fit.xy + fit.zw, -dot(p, L) / 200.); }`;

/* a block, turned about the bottom edge it is going over */
const TOPPLE = `
layout(location=0) in vec4 stand;  // x, z, width, depth
layout(location=1) in vec4 going;  // height, which way in x and z, how far round
layout(location=2) in vec2 kind;   // how much of the accent, and its own shade
const vec2 Q[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1));
vec3 turned(vec3 p) {
  vec3 d = vec3(going.y, 0, going.z); float a = dot(p, d), c = cos(going.w), s = sin(going.w);
  return p - d * a + d * (a * c + p.y * s) + vec3(0, p.y * c - a * s - p.y, 0);
}
vec3 placed(out vec3 n, out vec2 uv, out vec2 span) {
  int f = gl_VertexID / 6; vec2 q = Q[gl_VertexID % 6]; float end = float(f % 2);
  vec3 dim = vec3(stand.z, going.x, stand.w), p;
  if (f < 2) { p = vec3(end, q.y, q.x); n = vec3(1, 0, 0); span = dim.zy; }
  else if (f < 4) { p = vec3(q.x, end, q.y); n = vec3(0, 1, 0); span = dim.xz; }
  else { p = vec3(q.x, q.y, end); n = vec3(0, 0, 1); span = dim.xy; }
  uv = q * span; n = turned(n * (end * 2. - 1.));
  vec3 edge = vec3(going.y > 0. ? dim.x : 0., 0, going.z > 0. ? dim.z : 0.);
  return vec3(stand.x, 0, stand.y) + edge + turned(p * dim - edge);
}`;

const SHADOW_VERTEX = `${COMMON}${TOPPLE}
void main() { vec3 n; vec2 uv, span; gl_Position = vec4(fromLight(placed(n, uv, span)), 1); }`;
const SHADOW_FRAGMENT = `#version 300 es
precision highp float;
void main() {}`;

const BLOCK_VERTEX = `${COMMON}${TOPPLE}
out vec3 world, normal; out vec2 uv; flat out vec2 span, info;
void main() {
  world = placed(normal, uv, span); info = kind;
  /* a side that faces away is not drawn, or it shows through along the edges */
  gl_Position = dot(normal, V) < 1e-4 ? vec4(2, 2, 2, 1) : vec4(dot(world, R) * unit * 2. / size.x, dot(world, U) * unit * 2. / size.y, -dot(world, V) / 1000., 1);
}`;

const LIGHT = `${COMMON}
uniform highp sampler2DShadow light; uniform vec3 paper, ink, accent; uniform float dark;
out vec4 o;
/* how much of the light gets to a point: 0 to 1 */
float sun(vec3 p, vec3 n) {
  if (dot(n, L) <= 0.) return 0.;
  vec3 s = fromLight(p + n * .04) * .5 + .5; vec2 one = .75 / vec2(textureSize(light, 0)); float all = 0.;
  for (int i = 0; i < 4; i++) all += texture(light, vec3(s.xy + one * vec2(i % 2 * 2 - 1, i / 2 * 2 - 1), s.z - 2e-5));
  return all / 4.;
}`;

const BLOCK_FRAGMENT = `${LIGHT}
in vec3 world, normal; in vec2 uv; flat in vec2 span, info;
void main() {
  vec3 n = normalize(normal), k = n * n; float s = sun(world, n);
  /* the shade of a side is told by where it faces, so it goes from one to the next as the block turns */
  vec3 top = mix(mix(mix(paper, vec3(1), .55), ink, .34 * (1. - s)), mix(paper * .58, mix(paper, ink, .13 + .07 * info.y), s), dark);
  vec3 front = mix(mix(paper, ink, mix(.62, .17 + .07 * info.y, s)), mix(paper * .5, mix(paper, ink, .40 + .08 * info.y), s), dark);
  vec3 side = mix(mix(paper, ink, .93), paper * .3, dark);
  vec3 c = top * k.y + (n.z > 0. ? front : side) * k.z + (n.x > 0. ? side : front) * k.x;
  vec3 hot = accent * (mix(.6, 1., s) * k.y + (n.z > 0. ? mix(.5, .8, s) : .3) * k.z + (n.x > 0. ? .3 : mix(.5, .8, s)) * k.x);
  c = mix(c, hot, info.x);

  /* the joints of the casting and the holes of the ties: the same whichever way up it stands */
  vec2 fw = max(fwidth(uv), vec2(1e-5)), cell = abs(fract(uv + .5) - .5) / fw, e = min(uv, span - uv) / fw;
  float inner = step(2., min(e.x, e.y)), joint = (1. - smoothstep(.4, 1.2, min(cell.x, cell.y))) * inner;
  float hole = 1. - smoothstep(.055, .055 + fw.x * 1.4, length(fract(uv) - .5));
  vec3 mark = n.x > .7 ? mix(c, paper, .16) : mix(c, ink * (1. - dark), .3);
  c = mix(c, mark, max(joint * .7, hole));

  float edge = 1. - smoothstep(.4, 1.3, min(e.x, e.y));
  c = mix(c, dark > .5 ? mix(paper, ink, mix(.16, .5, k.y)) : ink, edge * mix(.55, .85, k.y));
  o = vec4(c, 1);
}`;

const FLOOR_VERTEX = `${COMMON}
out vec2 at;
void main() {
  vec2 c = vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., p = c * size * .5 / unit;
  /* U is R turned a quarter and laid down by the pitch */
  vec2 up = vec2(U.x, U.z); at = R.xz * p.x + up / dot(up, up) * p.y;
  gl_Position = vec4(c, 0, 1);
}`;
const FLOOR_FRAGMENT = `${LIGHT}
uniform highp sampler2D prints; uniform vec2 origin;
in vec2 at;
void main() {
  vec2 g = at - origin, fw = max(fwidth(at), vec2(1e-5)), in_ = min(fract(g), 1. - fract(g));
  ivec2 c = ivec2(floor(g)), s = textureSize(prints, 0);
  vec2 left = any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, s)) ? vec2(0) : texelFetch(prints, c, 0).rg;
  vec2 far = smoothstep(vec2(.05), vec2(.05) + fw * 1.2, in_); left *= left * far.x * far.y;
  vec3 col = mix(paper, ink, left.r * mix(.26, .2, dark));
  col = mix(col, accent, left.g * mix(.85, .75, dark));
  col = mix(mix(mix(col, ink, .34), col * .58, dark), col, sun(vec3(at.x, 0, at.y), vec3(0, 1, 0)));
  vec2 line = in_ / fw;
  o = vec4(mix(col, ink, (1. - smoothstep(.4, 1.3, min(line.x, line.y))) * mix(.055, .045, dark)), 1);
}`;

const UNIFORMS = ["R", "U", "V", "L", "LX", "LY", "fit", "size", "unit", "light", "paper", "ink", "accent", "dark", "prints", "origin"];
/** What a block is told by. */
const FIELDS = 10;
/** It is pushed over slowly, and falls the rest of the way. */
const fall = (k: number) => k * k * (0.35 + 0.65 * k);

export const monoliths: MakeScene = (gl) => {
  const made = (vertex: string, fragment: string) => {
    const program = build(gl, vertex, fragment);
    return { program, at: Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)])) };
  };
  const passes = { shadow: made(SHADOW_VERTEX, SHADOW_FRAGMENT), floor: made(FLOOR_VERTEX, FLOOR_FRAGMENT), block: made(BLOCK_VERTEX, BLOCK_FRAGMENT) };

  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (const [i, n, from] of [[0, 4, 0], [1, 4, 16], [2, 2, 32]]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, FIELDS * 4, from);
    gl.vertexAttribDivisor(i, 1);
  }
  const surface = (slot: number, filter: number) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return texture;
  };
  surface(0, gl.NEAREST);
  const light = surface(1, gl.LINEAR), target = gl.createFramebuffer();
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);

  let px = 40, all: ReturnType<typeof crowd>, grid: ReturnType<typeof look.grid>, told = new Float32Array(0);
  let fit: number[] = [], map = [1, 1];

  const begin = ({ program, at }: ReturnType<typeof made>, v: View) => {
    gl.useProgram(program);
    for (const [n, value] of Object.entries({ R: look.R, U: look.U, V: look.V, L, LX, LY, paper: v.paper, ink: v.ink, accent: v.accent })) gl.uniform3fv(at[n], value);
    gl.uniform4fv(at.fit, fit);
    gl.uniform2f(at.size, v.w, v.h);
    gl.uniform2f(at.origin, grid.x0, grid.z0);
    gl.uniform1f(at.unit, px);
    gl.uniform1f(at.dark, v.dark ? 1 : 0);
    gl.uniform1i(at.prints, 0);
    gl.uniform1i(at.light, 1);
  };

  return {
    resize(v) {
      px = v.w < 720 ? 28 : v.h < 300 ? 32 : 42;
      grid = look.grid(v, px, TOP);
      // the corner of a cell that comes nearest the words settles how high something may stand in it
      all = crowd(grid, (x, z) => Math.min(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => look.room(v, px, x + i, z + j))));
      for (let t = 0; t < BEFORE; t += STEP) all.step(STEP, NOBODY);
      told = new Float32Array(all.blocks.length * FIELDS);

      const seen = lightFit(v, px), most = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      const fine = Math.min((px * gl.drawingBufferWidth) / v.w, most / seen.wide, most / seen.high);
      fit = seen.fit;
      map = [Math.ceil(seen.wide * fine), Math.ceil(seen.high * fine)].map((n) => Math.min(n, most));
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, map[0], map[1], 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, light, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    frame(v, dt) {
      const [x, z] = look.floor(v, px, v.pointer[0], v.pointer[1]);
      all.step(dt, { x, z, near: v.near });
      all.blocks.forEach((b, i) => {
        const [dx, dz] = WAYS[b.way];
        told.set([b.x, b.z, b.w, b.d, b.h, dx, dz, (fall(b.over) * Math.PI) / 2, b.hot ? 1 : 0, b.tone], i * FIELDS);
      });
      gl.bufferData(gl.ARRAY_BUFFER, told, gl.DYNAMIC_DRAW);
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, grid.nx, grid.nz, 0, gl.RG, gl.FLOAT, all.prints);

      gl.enable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, map[0], map[1]);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      begin(passes.shadow, v);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, all.blocks.length);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      // everything stands on the floor, so it is painted over it
      gl.disable(gl.DEPTH_TEST);
      begin(passes.floor, v);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      begin(passes.block, v);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, all.blocks.length);
    },
  };
};
