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
uniform vec3 R, U, V, L, LX, LY; uniform vec4 fit; uniform vec2 size; uniform float unit, now; uniform vec3 near;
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
}`;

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
  gl_Position = vec4(c, 0, 1);
}`;
const FLOOR_FRAGMENT = `${LIGHT}
uniform highp sampler2D prints; uniform vec2 origin, ruled;
in vec2 at;
void main() {
  vec2 g = at - origin, fw = max(fwidth(at), vec2(1e-5)), in_ = min(fract(g), 1. - fract(g));
  ivec2 c = ivec2(floor(g)), s = textureSize(prints, 0);
  vec2 left = any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, s)) ? vec2(0) : texelFetch(prints, c, 0).rg;
  vec2 far = smoothstep(vec2(.05), vec2(.05) + fw * 1.2, in_); left *= left * far.x * far.y;
  vec3 col = mix(paper, ink, left.r * mix(.26, .2, dark));
  col = mix(col, accent, left.g * mix(.85, .75, dark));
  col = mix(mix(mix(col, ink, .34), col * .58, dark), col, sun(vec3(at.x, 0, at.y), vec3(0, 1, 0)));
  vec2 every = max(ruled, vec2(1e-3)), line = mix(vec2(1e3), abs(fract(at / every + .5) - .5) * every / fw, step(1e-3, ruled));
  o = vec4(mix(col, ink, (1. - smoothstep(.4, 1.3, min(line.x, line.y))) * mix(.055, .045, dark)), 1);
}`;

const UNIFORMS = ["R", "U", "V", "L", "LX", "LY", "fit", "size", "unit", "now", "near", "light", "paper", "ink", "accent", "dark", "prints", "origin", "ruled"];

/** What there is to see at one moment. */
export interface Shot {
  /** how many solids there are of those told */
  count: number;
  /** the scene's own clock, in seconds */
  now?: number;
  /** for each cell of the grid, how fresh the print on it is, and how fresh one of the accent */
  prints?: Float32Array;
}

/** Nothing stands higher than `top`; the light comes from `sun`; the floor has a line every so many units each way, and none for 0. */
export function sunlit(gl: WebGL2RenderingContext, look: Look, solid: Solid,
  { top, sun, ruled = [1, 1] }: { top: number; sun: Vec; ruled?: readonly [number, number] }) {
  // towards the light, and the two sides of a picture taken from there
  const L = unit(sun), LX = unit(look.R.map((n, i) => n - L[i] * dot(look.R, L))), LY = cross(L, LX);
  const made = (vertex: string, fragment: string) => {
    const program = build(gl, vertex, fragment);
    return { program, at: Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)])) };
  };
  const passes = {
    shadow: made(shadowVertex(solid.shape), SHADOW_FRAGMENT),
    floor: made(FLOOR_VERTEX, FLOOR_FRAGMENT),
    solid: made(solidVertex(solid.shape), solidFragment(solid.surface)),
  };

  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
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

  let px = 1, grid: Grid = { x0: 0, z0: 0, nx: 0, nz: 0 }, map = [1, 1], fit: number[] = [], blank = new Float32Array(0);

  const begin = ({ program, at }: ReturnType<typeof made>, v: View, now: number) => {
    gl.useProgram(program);
    for (const [n, value] of Object.entries({ R: look.R, U: look.U, V: look.V, L, LX, LY, paper: v.paper, ink: v.ink, accent: v.accent })) gl.uniform3fv(at[n], value);
    gl.uniform4fv(at.fit, fit);
    gl.uniform3f(at.near, ...look.floor(v, px, v.pointer[0], v.pointer[1]), v.near);
    gl.uniform2f(at.size, v.w, v.h);
    gl.uniform2f(at.origin, grid.x0, grid.z0);
    gl.uniform2f(at.ruled, ...ruled);
    gl.uniform1f(at.unit, px);
    gl.uniform1f(at.now, now);
    gl.uniform1f(at.dark, v.dark ? 1 : 0);
    gl.uniform1i(at.prints, 0);
    gl.uniform1i(at.light, 1);
  };

  return {
    /** How many numbers tell one solid. */
    fields,
    /** Sets the light's picture to hold everything that is seen, at `unit` px to a cell. */
    resize(v: View, unit: number, cells: Grid) {
      [px, grid] = [unit, cells];
      const seen = [0, v.w].flatMap((x) => [0, v.h].flatMap((y) => [0, top].map((up) => {
        const [fx, fz] = look.floor(v, px, x, y + up * look.U[1] * px), p = [fx, up, fz];
        return [dot(p, LX), dot(p, LY)];
      })));
      const [x, y] = [0, 1].map((k) => ({ lo: Math.min(...seen.map((p) => p[k])) - 0.2, hi: Math.max(...seen.map((p) => p[k])) + 0.2 }));
      const wide = x.hi - x.lo, high = y.hi - y.lo, most = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      const fine = Math.min((px * gl.drawingBufferWidth) / v.w, most / wide, most / high);
      fit = [2 / wide, 2 / high, -(x.hi + x.lo) / wide, -(y.hi + y.lo) / high];
      map = [Math.ceil(wide * fine), Math.ceil(high * fine)].map((n) => Math.min(n, most));
      blank = new Float32Array(grid.nx * grid.nz * 2);
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, map[0], map[1], 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, light, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    /** Tells the solids, which stay as they are until they are told again. */
    tell(told: Float32Array) {
      gl.bufferData(gl.ARRAY_BUFFER, told, gl.DYNAMIC_DRAW);
    },
    draw(v: View, { count, now = 0, prints = blank }: Shot) {
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, grid.nx, grid.nz, 0, gl.RG, gl.FLOAT, prints);

      gl.enable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, map[0], map[1]);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      begin(passes.shadow, v, now);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, solid.points, count);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      // everything stands on the floor, so it is painted over it
      gl.disable(gl.DEPTH_TEST);
      begin(passes.floor, v, now);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
      begin(passes.solid, v, now);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, solid.points, count);
    },
  };
}
