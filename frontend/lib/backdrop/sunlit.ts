/** Solids on an open floor, in one hard light that casts real shadows. A scene says what its solids are; the light, the floor and the drawing are here. */
import type { Grid, camera } from "./blocks";
import { build } from "./program";
import type { View } from "./stage";

type Look = ReturnType<typeof camera>;
type Vec = readonly number[];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec) => a.map((n) => n / Math.hypot(...a));

/** One kind of solid, each told by a few numbers. */
export interface Solid {
  /** how many numbers each input of `shape` takes, in order */
  inputs: readonly number[];
  /** how many points one is drawn with */
  points: number;
  /**
   * GLSL: the inputs, and `vec3 placed(out vec3 n, out vec3 face, out vec2 uv, out vec2 span, out vec2 info)`.
   * `n` is the way a point faces for its shade, and `face` the way the whole side does: one that faces away is not drawn.
   */
  shape: string;
  /** GLSL: `vec3 shade(vec3 n, vec2 uv, vec2 span, vec2 info, float s)`, its colour where `s` of the light gets to it. */
  surface: string;
}

const COMMON = `#version 300 es
precision highp float;
uniform vec3 R, U, V, L, LX, LY; uniform vec4 fit; uniform vec2 size; uniform float unit;
vec3 fromLight(vec3 p) { return vec3(vec2(dot(p, LX), dot(p, LY)) * fit.xy + fit.zw, -dot(p, L) / 200.); }
const vec2 Q[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1));`;

const LIGHT = `${COMMON}
uniform highp sampler2DShadow light; uniform vec3 paper, ink, accent; uniform float dark;
out vec4 o;
/* how much of the light gets to a point: 0 to 1 */
float sun(vec3 p, vec3 n) {
  if (dot(n, L) <= 0.) return 0.;
  vec3 s = fromLight(p + n * .04) * .5 + .5; vec2 one = .75 / vec2(textureSize(light, 0)); float all = 0.;
  for (int i = 0; i < 4; i++) all += texture(light, vec3(s.xy + one * vec2(i % 2 * 2 - 1, i / 2 * 2 - 1), s.z - 2e-5));
  return all / 4.;
}
/* a colour of the floor, with so much of the light on it */
vec3 laid(vec3 c, float s) { return mix(mix(mix(c, ink, .34), c * .58, dark), c, s); }`;

const shadowVertex = (shape: string) => `${COMMON}${shape}
void main() { vec3 n, face; vec2 uv, span, info; gl_Position = vec4(fromLight(placed(n, face, uv, span, info)), 1); }`;
const SHADOW_FRAGMENT = `#version 300 es
precision highp float;
void main() {}`;

const solidVertex = (shape: string) => `${COMMON}${shape}
out vec3 world, normal; out vec2 uv, span, info;
void main() {
  vec3 face; world = placed(normal, face, uv, span, info);
  /* a side that faces away is not drawn, or it shows through along the edges */
  gl_Position = dot(face, V) < 1e-4 ? vec4(2, 2, 2, 1) : vec4(dot(world, R) * unit * 2. / size.x, dot(world, U) * unit * 2. / size.y, -dot(world, V) / 1000., 1);
}`;
const solidFragment = (surface: string) => `${LIGHT}
in vec3 world, normal; in vec2 uv, span, info;
${surface}
void main() { vec3 n = normalize(normal); o = vec4(shade(n, uv, span, info, sun(world, n)), 1); }`;

const FLOOR_VERTEX = `${COMMON}
out vec2 at;
void main() {
  vec2 c = vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., p = c * size * .5 / unit;
  /* U is R turned a quarter and laid down by the pitch */
  vec2 up = vec2(U.x, U.z); at = R.xz * p.x + up / dot(up, up) * p.y;
  /* behind everything that stands on it, so none of it is worked out where it cannot be seen */
  gl_Position = vec4(c, .9999, 1);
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
  col = laid(col, sun(vec3(at.x, 0, at.y), vec3(0, 1, 0)));
  vec2 line = in_ / fw;
  o = vec4(mix(col, ink, (1. - smoothstep(.4, 1.3, min(line.x, line.y))) * mix(.055, .045, dark)), 1);
}`;

/** Dots of the accent on the floor, each told by x, z and how fresh it is. */
const DOT = 3;
const DOT_VERTEX = `${COMMON}
layout(location=0) in vec3 spot;
out vec2 off, at; flat out float fresh;
void main() {
  off = (Q[gl_VertexID] * 2. - 1.) * .16; at = spot.xy + off; fresh = spot.z;
  vec3 p = vec3(at.x, 0, at.y);
  gl_Position = vec4(dot(p, R) * unit * 2. / size.x, dot(p, U) * unit * 2. / size.y, -dot(p, V) / 1000., 1);
}`;
const DOT_FRAGMENT = `${LIGHT}
in vec2 off, at; flat in float fresh;
void main() {
  float d = length(off), fw = fwidth(d), r = .1;
  o = vec4(laid(accent, sun(vec3(at.x, 0, at.y), vec3(0, 1, 0))), (1. - smoothstep(r - fw, r + fw, d)) * fresh);
}`;

const UNIFORMS = ["R", "U", "V", "L", "LX", "LY", "fit", "size", "unit", "light", "paper", "ink", "accent", "dark", "prints", "origin"];

/** What there is to see at one moment. */
export interface Shot {
  /** the numbers that tell the solids, one after another */
  told: Float32Array;
  count: number;
  /** for each cell of the grid, how fresh the print on it is, and how fresh one of the accent; left out, they are as they were */
  prints?: Float32Array;
  /** x, z and how fresh, 0 to 1, for each dot on the floor, and how many of them there are */
  dots?: { told: Float32Array; count: number };
}

/** Nothing that stands is higher than `top`; the light comes from `sun`. Only a `dotted` floor can have dots on it. */
export function sunlit(gl: WebGL2RenderingContext, look: Look, solid: Solid,
  { top, sun, dotted = false }: { top: number; sun: Vec; dotted?: boolean }) {
  // towards the light, and the two sides of a picture taken from there
  const L = unit(sun), LX = unit(look.R.map((n, i) => n - L[i] * dot(look.R, L))), LY = cross(L, LX);
  const [shadow, solids, floor, spots] = build(gl,
    [shadowVertex(solid.shape), SHADOW_FRAGMENT],
    [solidVertex(solid.shape), solidFragment(solid.surface)],
    [FLOOR_VERTEX, FLOOR_FRAGMENT],
    ...(dotted ? [[DOT_VERTEX, DOT_FRAGMENT] as const] : []),
  );
  const passes = [shadow, solids, floor, ...(dotted ? [spots] : [])].map((program) => ({ program, at: Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)])) }));

  const [forSolids, forDots] = [gl.createVertexArray(), gl.createVertexArray()], [solidsTold, dotsTold] = [gl.createBuffer(), gl.createBuffer()];
  gl.bindVertexArray(forDots);
  gl.bindBuffer(gl.ARRAY_BUFFER, dotsTold);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, DOT, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.bindVertexArray(forSolids);
  gl.bindBuffer(gl.ARRAY_BUFFER, solidsTold);
  const fields = solid.inputs.reduce((a, b) => a + b, 0);
  let from = 0;
  solid.inputs.forEach((n, i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, fields * 4, from * 4);
    gl.vertexAttribDivisor(i, 1);
    from += n;
  });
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
  gl.enable(gl.DEPTH_TEST);
  gl.polygonOffset(2, 0);

  let px = 1, grid: Grid = { x0: 0, z0: 0, nx: 0, nz: 0 }, map = [0, 0], fit: number[] = [];
  /** The colours the programs were told last; none, when they are to be told everything again. */
  let painted: View["paper"] | undefined;

  /** A program keeps what it is told, and all of this stays as it is until the size or the theme changes. */
  const settle = (v: View) => {
    painted = v.paper;
    for (const { program, at } of passes) {
      gl.useProgram(program);
      for (const [n, value] of Object.entries({ R: look.R, U: look.U, V: look.V, L, LX, LY, paper: v.paper, ink: v.ink, accent: v.accent })) gl.uniform3fv(at[n], value);
      gl.uniform4fv(at.fit, fit);
      gl.uniform2f(at.size, v.w, v.h);
      gl.uniform2f(at.origin, grid.x0, grid.z0);
      gl.uniform1f(at.unit, px);
      gl.uniform1f(at.dark, v.dark ? 1 : 0);
      gl.uniform1i(at.prints, 0);
      gl.uniform1i(at.light, 1);
    }
  };

  return {
    /** How many numbers tell one solid. */
    fields,
    /** Sets the light's picture to hold everything that is seen, at `unit` px to a cell: all there is up to `top`, and the places in `also`. */
    resize(v: View, unit: number, cells: Grid, also: readonly Vec[] = []) {
      [px, grid, painted] = [unit, cells, undefined];
      const x = { lo: Infinity, hi: -Infinity }, y = { lo: Infinity, hi: -Infinity };
      const hold = (p: Vec) => [LX, LY].forEach((side, i) => {
        const at = dot(p, side), to = i ? y : x;
        to.lo = Math.min(to.lo, at - 0.2);
        to.hi = Math.max(to.hi, at + 0.2);
      });
      for (const sx of [0, v.w]) for (const sy of [0, v.h]) for (const up of [0, top]) {
        const [fx, fz] = look.floor(v, px, sx, sy + up * look.U[1] * px);
        hold([fx, up, fz]);
      }
      also.forEach(hold);
      const wide = x.hi - x.lo, high = y.hi - y.lo, most = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      const fine = Math.min((px * gl.drawingBufferWidth) / v.w, most / wide, most / high);
      fit = [2 / wide, 2 / high, -(x.hi + x.lo) / wide, -(y.hi + y.lo) / high];
      const size = [Math.ceil(wide * fine), Math.ceil(high * fine)].map((n) => Math.min(n, most));
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, grid.nx, grid.nz, 0, gl.RG, gl.FLOAT, new Float32Array(grid.nx * grid.nz * 2));
      if (size[0] === map[0] && size[1] === map[1]) return;
      map = size;
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, map[0], map[1], 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, light, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    draw(v: View, { told, count, prints, dots }: Shot) {
      if (painted !== v.paper) settle(v);
      gl.bufferData(gl.ARRAY_BUFFER, told, gl.STREAM_DRAW, 0, count * fields);
      if (prints) {
        gl.activeTexture(gl.TEXTURE0);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.nx, grid.nz, gl.RG, gl.FLOAT, prints);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, map[0], map[1]);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(shadow);
      // set back the more, the more a side slants away from the light, or it is striped with its own shadow
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, solid.points, count);
      gl.disable(gl.POLYGON_OFFSET_FILL);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(solids);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, solid.points, count);
      gl.useProgram(floor);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!dots?.count) return;
      gl.useProgram(spots);
      gl.bindVertexArray(forDots);
      gl.bindBuffer(gl.ARRAY_BUFFER, dotsTold);
      gl.bufferData(gl.ARRAY_BUFFER, dots.told, gl.STREAM_DRAW, 0, dots.count * DOT);
      // one over another shows as well
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, dots.count);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(forSolids);
      gl.bindBuffer(gl.ARRAY_BUFFER, solidsTold);
    },
  };
}
