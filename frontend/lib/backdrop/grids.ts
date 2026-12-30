/** A bare grid ruled on the floor, which answers to the pointer in a way of its own on each page, and is otherwise still. */
import { camera, type Grid } from "./blocks";
import { build } from "./program";
import type { MakeScene, View } from "./stage";

const VERTEX = `#version 300 es
precision highp float;
uniform vec3 R, U; uniform vec2 size; uniform float unit;
out vec2 at;
void main() {
  vec2 c = vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., p = c * size * .5 / unit;
  /* U is R turned a quarter and laid down by the pitch */
  vec2 up = vec2(U.x, U.z); at = R.xz * p.x + up / dot(up, up) * p.y;
  gl_Position = vec4(c, 0, 1);
}`;

const fragment = (hover: string) => `#version 300 es
precision highp float;
uniform highp sampler2D warm;
uniform vec3 U, paper, ink, accent; uniform vec2 origin, pointer; uniform float dark, near;
in vec2 at; out vec4 o;
${hover}
void main() {
  vec2 g = moved(at), px = min(fract(g), 1. - fract(g)) / max(fwidth(g), vec2(1e-5)), line = 1. - smoothstep(.4, 1.3, px);
  o = vec4(over(mix(paper, ink, max(line.x, line.y) * mix(.055, .045, dark)), g, px, line), 1);
}`;

const UNIFORMS = ["R", "U", "size", "unit", "warm", "paper", "ink", "accent", "origin", "pointer", "dark", "near"];

/** What a grid keeps for each of its cells, 0 to 1. */
interface Cells {
  resize(grid: Grid): void;
  /** Goes on by `dt` with the pointer over a point of the floor, or nowhere. True while there is something left to see change. */
  step(dt: number, over: readonly [number, number] | undefined): boolean;
  values(): Float32Array;
}

interface Hover {
  look: ReturnType<typeof camera>;
  /** px to a cell */
  unit: (v: View) => number;
  /**
   * GLSL: `vec2 moved(vec2 at)`, the point of the grid that is seen where `at` would be, and
   * `vec3 over(vec3 col, vec2 g, vec2 px, vec2 line)`, the colour there: `px` is how far off the lines are, and `line` how much of one it is on.
   */
  answer: string;
  cells?: () => Cells;
}

const grid = ({ look, unit, answer, cells }: Hover): MakeScene => Object.assign((gl: WebGL2RenderingContext) => {
  const [program] = build(gl, [VERTEX, fragment(answer)]), kept = cells?.();
  const at = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)]));
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);

  let px = 1, floor: Grid = { x0: 0, z0: 0, nx: 0, nz: 0 };
  /** The colours it was drawn in last, none if it has to be drawn again; and whether anything was on it but the grid. */
  let painted: View["paper"] | undefined, touched = false;
  return {
    resize(v: View) {
      [px, painted] = [unit(v), undefined];
      floor = look.grid(v, px, 0);
      if (!kept) return;
      kept.resize(floor);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, floor.nx, floor.nz, 0, gl.RED, gl.FLOAT, kept.values());
    },
    frame(v: View, dt: number) {
      const over = look.floor(v, px, ...v.pointer), busy = kept?.step(dt, v.near > 0.05 ? over : undefined) ?? false;
      const touches = busy || v.near > 0;
      // the picture there is stays until there is another
      if (painted === v.paper && !touches && !touched) return true;
      touched = touches;
      if (painted !== v.paper) {
        painted = v.paper;
        for (const [n, value] of Object.entries({ R: look.R, U: look.U, paper: v.paper, ink: v.ink, accent: v.accent })) gl.uniform3fv(at[n], value);
        gl.uniform2f(at.size, v.w, v.h);
        gl.uniform2f(at.origin, floor.x0, floor.z0);
        gl.uniform1f(at.unit, px);
        gl.uniform1f(at.dark, v.dark ? 1 : 0);
      }
      gl.uniform2f(at.pointer, over[0], over[1]);
      gl.uniform1f(at.near, v.near);
      if (kept) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, floor.nx, floor.nz, gl.RED, gl.FLOAT, kept.values());
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return !busy;
    },
  };
}, { flat: true });

/** Seconds a square takes to warm up under the pointer, and to cool down behind it. */
export const RISES = 0.12, FADES = 1.6;

/** The squares the pointer has been over, warm where it is and cooling where it was. */
export function trail(): Cells {
  let grid: Grid = { x0: 0, z0: 0, nx: 0, nz: 0 }, values = new Float32Array(0), last: readonly [number, number] | undefined;
  const live = new Set<number>(), rising = new Set<number>();
  return {
    values: () => values,
    resize(to) {
      [grid, values, last] = [to, new Float32Array(to.nx * to.nz), undefined];
      live.clear();
      rising.clear();
    },
    step(dt, over) {
      let under = -1;
      if (over) {
        // a quick pointer skips none of the squares on its way
        const from = last ?? over, steps = Math.min(200, Math.ceil(Math.hypot(over[0] - from[0], over[1] - from[1]) * 4)) || 1;
        for (let i = 1; i <= steps; i++) {
          const x = Math.floor(from[0] + ((over[0] - from[0]) * i) / steps) - grid.x0, z = Math.floor(from[1] + ((over[1] - from[1]) * i) / steps) - grid.z0;
          under = x >= 0 && x < grid.nx && z >= 0 && z < grid.nz ? z * grid.nx + x : -1;
          if (under >= 0) { live.add(under); rising.add(under); }
        }
      }
      last = over;
      let busy = false;
      for (const i of live) {
        const was = values[i];
        if (rising.has(i)) {
          values[i] = Math.min(1, was + dt / RISES);
          if (values[i] === 1 && i !== under) rising.delete(i);
        } else if (!(values[i] = Math.max(0, was - dt / FADES))) live.delete(i);
        if (i !== under || values[i] < 1 || was < 1) busy = true;
      }
      return busy;
    },
  };
}

/** The squares the pointer goes over warm up, and cool down behind it. */
export const squares = grid({
  look: camera(24, 56),
  unit: (v) => (v.w < 720 ? 22 : 30),
  cells: trail,
  answer: `vec2 moved(vec2 at) { return at; }
vec3 over(vec3 col, vec2 g, vec2 px, vec2 line) {
  ivec2 c = ivec2(floor(g - origin)), s = textureSize(warm, 0);
  float w = any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, s)) ? 0. : texelFetch(warm, c, 0).r;
  vec2 inside = smoothstep(1., 2., px);
  return mix(col, accent, w * w * inside.x * inside.y * mix(.3, .34, dark));
}`,
});

/** The floor swells under the pointer, and its lines with it. */
export const swell = grid({
  look: camera(36, 42),
  unit: (v) => (v.w < 720 ? 14 : 26),
  answer: `float high(vec2 g) { vec2 d = g - pointer; return near * exp(-dot(d, d) / 9.); }
vec2 moved(vec2 at) {
  /* what is raised is seen further up the page: back to the point of it that is seen here */
  vec2 up = vec2(U.x, U.z), by = up / dot(up, up) * U.y * 1.1, g = at;
  for (int i = 0; i < 5; i++) g = at - by * high(g);
  return g;
}
vec3 over(vec3 col, vec2 g, vec2 px, vec2 line) {
  float h = high(g), side = dot(g - pointer, vec2(.8, -.6)) * h;
  /* lit from one side, so that it is seen to be round */
  col = mix(col, ink, clamp(side, 0., 1.) * mix(.045, 0., dark) + clamp(-side, 0., 1.) * mix(0., .05, dark));
  return mix(col, ink, max(line.x, line.y) * h * .2);
}`,
});

/** The lines nearest the pointer, one each way, are drawn out from it. */
export const rules = grid({
  look: camera(30, 40),
  unit: (v) => (v.w < 720 ? 28 : v.h < 300 ? 32 : 42),
  answer: `vec2 moved(vec2 at) { return at; }
vec3 over(vec3 col, vec2 g, vec2 px, vec2 line) {
  /* one line gives way to the next as the pointer goes from it */
  vec2 mine = smoothstep(0., 1., 1. - abs(floor(g + .5) - pointer)), off = g - pointer, out_ = exp(-off.yx * off.yx / 26.);
  vec2 drawn = line * mine * out_;
  return mix(col, accent, max(drawn.x, drawn.y) * near * .8);
}`,
});
