/** A bare grid ruled on the floor, which is of another stuff on each page: the pointer sets it going, and otherwise it is still. */
import { camera, type Grid } from "./blocks";
import { build } from "./program";
import type { MakeScene, View } from "./stage";
import { FINE, sheet, strings, type Matter, type Point } from "./waves";

const COMMON = `#version 300 es
precision highp float;
uniform vec3 R, U; uniform vec2 size; uniform float unit;
/* the point of the floor seen at a place on the page, in px from its middle; U is R turned a quarter and laid down by the pitch */
vec2 floorAt(vec2 p) { vec2 up = vec2(U.x, U.z); return (R.xz * p.x + up / dot(up, up) * p.y) / unit; }`;

const VERTEX = `${COMMON}
out vec2 page;
void main() { vec2 c = vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1.; page = c * size * .5; gl_Position = vec4(c, 0, 1); }`;

const fragment = (answer: string) => `${COMMON}
uniform highp sampler2D matter;
uniform vec3 paper, ink, accent; uniform vec2 origin, cells, pointer; uniform float dark, near;
in vec2 page; out vec4 o;
/* what is kept at a place, with no corners between one and the next: four looks for sixteen */
void ways(vec2 p, out vec2 a, out vec2 b, out vec2 w) {
  vec2 i = floor(p), f = p - i, g = 1. - f, w0 = g * g * g / 6., w1 = 2. / 3. - f * f * (2. - f) / 2., w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3;
  w = w2 + w3; a = i - .5 + w1 / (w0 + w1); b = i + 1.5 + w3 / w;
}
vec4 kept(vec2 p) {
  vec2 a, b, w, s = 1. / vec2(textureSize(matter, 0)); ways(p, a, b, w); a *= s; b *= s;
  return mix(mix(texture(matter, a), texture(matter, vec2(b.x, a.y)), w.x), mix(texture(matter, vec2(a.x, b.y)), texture(matter, b), w.x), w.y);
}
/* the floor round the pointer, 1 to 0 */
float pool(vec2 at, float r) { vec2 d = at - pointer; return near * exp(-dot(d, d) / (r * r)); }
/* how much of a line there is so many px from the middle of it */
float ruled(float px) { return 1. - smoothstep(.4, 1.3, px); }
/* how plainly the lines are drawn */
#define PLAIN mix(.055, .045, dark)
${answer}
void main() { o = vec4(seen(page), 1); }`;

const UNIFORMS = ["R", "U", "size", "unit", "matter", "paper", "ink", "accent", "origin", "cells", "pointer", "dark", "near"];

interface Hover {
  look: ReturnType<typeof camera>;
  /** px to a cell */
  unit: (v: View) => number;
  /** GLSL: `vec3 seen(vec2 page)`, the colour at a place in px from the middle, the y of it upwards. */
  answer: string;
  /** What it is made of, and which place of that a place on the page is. */
  made: (v: View, floor: Grid, on: (x: number, y: number) => Point) => { of: Matter; at: (x: number, y: number) => Point };
}

const grid = ({ look, unit, answer, made }: Hover): MakeScene => Object.assign((gl: WebGL2RenderingContext) => {
  const [program] = build(gl, [VERTEX, fragment(answer)]);
  const at = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)]));
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);

  let px = 1, floor: Grid = { x0: 0, z0: 0, nx: 0, nz: 0 }, stuff: ReturnType<Hover["made"]>;
  /** The colours it was drawn in last, none if it has to be drawn again; and whether anything was on it but the grid. */
  let painted: View["paper"] | undefined, touched = false;
  return {
    resize(v: View) {
      [px, painted] = [unit(v), undefined];
      floor = look.grid(v, px, 0);
      stuff = made(v, floor, (x, y) => { const [fx, fz] = look.floor(v, px, x, y); return [fx - floor.x0, fz - floor.z0]; });
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, ...stuff.of.size, 0, gl.RGBA, gl.FLOAT, stuff.of.values);
    },
    frame(v: View, dt: number) {
      const busy = stuff.of.step(dt, v.hand && stuff.at(...v.hand)), touches = busy || v.near > 0;
      // the picture there is stays until there is another
      if (painted === v.paper && !touches && !touched) return true;
      touched = touches;
      if (painted !== v.paper) {
        painted = v.paper;
        for (const [n, value] of Object.entries({ R: look.R, U: look.U, paper: v.paper, ink: v.ink, accent: v.accent })) gl.uniform3fv(at[n], value);
        gl.uniform2f(at.size, v.w, v.h);
        gl.uniform2f(at.origin, floor.x0, floor.z0);
        gl.uniform2f(at.cells, floor.nx, floor.nz);
        gl.uniform1f(at.unit, px);
        gl.uniform1f(at.dark, v.dark ? 1 : 0);
      }
      gl.uniform2f(at.pointer, ...look.floor(v, px, ...v.pointer));
      gl.uniform1f(at.near, v.near);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ...stuff.of.size, gl.RGBA, gl.FLOAT, stuff.of.values);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return !busy;
    },
  };
}, { flat: true });

/** A tank of squares: a wave goes from cell to cell, and in each a square grows and shrinks as it goes by. */
export const squares = grid({
  look: camera(24, 56),
  unit: (v) => (v.w < 720 ? 22 : 30),
  made: (_, { nx, nz }, on) => ({
    of: sheet(nx, nz, { speed: 8.5, drag: 2, pull: 34, reach: 0.95, push: 300 }),
    // a place is the middle of a cell
    at: (x, y) => { const [fx, fz] = on(x, y); return [fx - 0.5, fz - 0.5]; },
  }),
  answer: `vec3 seen(vec2 page) {
  vec2 g = floorAt(page), fw = max(fwidth(g), vec2(1e-5)), px = min(fract(g), 1. - fract(g)) / fw;
  float w = texelFetch(matter, clamp(ivec2(floor(g - origin)), ivec2(0), textureSize(matter, 0) - 1), 0).r, much = min(1., abs(w) * 1.25);
  vec3 col = mix(paper, ink, ruled(min(px.x, px.y)) * (PLAIN + pool(g, 4.) * .09));
  vec2 off = abs(fract(g) - .5) - .43 * pow(much, .6), in_ = 1. - smoothstep(-.6, .6, off / fw);
  return mix(col, w > 0. ? accent : ink, in_.x * in_.y * smoothstep(.015, .12, much) * (w > 0. ? mix(.12, .62, much) : mix(.08, .22, much)));
}`,
});

/** px of the page to a place on the blog's sheet, px it goes on past the edge, and px it is pushed up. */
const WEAVE = 7, PAST = 8 * WEAVE, UP = 19;
/** A sheet drawn tight, pushed up from below, with a wake behind it. */
export const swell = grid({
  look: camera(36, 42),
  unit: (v) => (v.w < 720 ? 14 : 26),
  made: ({ w, h }) => {
    // as far apart on the floor one way as the other
    const flat = WEAVE * Math.sin((42 * Math.PI) / 180);
    return {
      of: sheet(Math.ceil((w + 2 * PAST) / WEAVE), Math.ceil((h + 2 * PAST) / flat), { speed: 40, drag: 2, pull: 22, reach: 6.5, push: 600 }),
      // its top is seen where the pointer is
      at: (x, y) => [(x + PAST) / WEAVE, (y + PAST + UP * 0.8) / flat],
    };
  },
  answer: `vec3 stuff(vec2 page) { return kept((vec2(page.x, -page.y) + size * .5 + ${PAST}.) / vec2(${WEAVE}., ${WEAVE}. * length(vec2(U.x, U.z)))).xyz; }
vec3 seen(vec2 page) {
  /* what is raised is seen further up the page: back to the place that is seen here */
  vec2 p = page; vec3 s = stuff(p);
  for (int i = 0; i < 5; i++) { p.y = page.y - s.x * ${UP}.; s = stuff(p); }
  vec2 g = floorAt(p), px = min(fract(g), 1. - fract(g)) / max(fwidth(g), vec2(1e-5));
  /* the light comes from the upper left */
  float lit = dot(s.yz, vec2(.75, .65)) * 3.6, much = min(1., abs(s.x) * .9 + length(s.yz) * 2.6);
  vec3 col = mix(paper, ink, dark > .5 ? clamp(lit, 0., 1.) * .16 : clamp(-lit, 0., 1.) * .13);
  if (dark > .5) col *= 1. - clamp(-lit, 0., 1.) * .35;
  return mix(col, ink, ruled(min(px.x, px.y)) * (PLAIN + much * .3));
}`,
});

/** Every line a string: it catches on the pointer, is drawn aside, slips off and swings. */
export const rules = grid({
  look: camera(30, 40),
  unit: (v) => (v.w < 720 ? 28 : v.h < 300 ? 32 : 42),
  made: (_, { nx, nz }, on) => ({ of: strings(nx, nz), at: on }),
  answer: `/* one string: how much of it is here, and how much it is moved */
vec2 string(float n, float x, float along, float first, float most, vec2 dx, vec2 dz) {
  if (n < 0. || n >= most) return vec2(0);
  vec2 a, b, w, s = vec2(textureSize(matter, 0)); ways(vec2(along * ${FINE}., 0), a, b, w);
  float y = (first + n + .5) / s.y;
  vec3 k = mix(texture(matter, vec2(a.x / s.x, y)), texture(matter, vec2(b.x / s.x, y)), w.x).xyz;
  vec2 one = abs(dx - k.y * dz);
  return vec2(ruled(abs(x - n - k.x) / (one.x + one.y)), k.z);
}
vec3 seen(vec2 page) {
  vec2 g = floorAt(page) - origin, dx = vec2(dFdx(g.x), dFdy(g.x)), dz = vec2(dFdx(g.y), dFdy(g.y)), n = floor(g), most = cells;
  float still = PLAIN + pool(g + origin, 5.) * .1;
  vec3 col = paper;
  for (int i = 0; i < 2; i++) {
    vec2 a = string(n.x + float(i), g.x, g.y, 0., most.x, dx, dz), b = string(n.y + float(i), g.y, g.x, most.x, most.y, dz, dx);
    col = mix(col, mix(ink, accent, min(1., a.y * 2.5)), a.x * mix(still, .95, min(1., a.y * 1.6)));
    col = mix(col, mix(ink, accent, min(1., b.y * 2.5)), b.x * mix(still, .95, min(1., b.y * 1.6)));
  }
  return col;
}`,
});
