/** A tower of plates round a core, which winds itself up and lets go; one plate at a time is lit, from the foot up. */
import { build } from "./program";
import type { MakeScene, View } from "./stage";

const STOREYS = 24;
/** From one storey to the next, and half of how thick a plate is; the widest plate reaches a little over 1. */
const STOREY = 0.118, HALF = 0.036;
/** How far down it is looked at from. */
const PITCH = 0.46;
/** For somebody who asked for no motion: the moment it is wound up. */
const WOUND = 8.3;
/** The least room beside the words that it stands in; with less, it goes below them. */
const ROOM = 130;

/** Where it stands: the middle of its foot, the size of one unit in px, how many plates it has and how many of them show. */
export function site(v: Pick<View, "w" | "h" | "words">) {
  const right = Math.max(0, ...v.words.map((b) => b[2])), beside = v.w - right;
  const rise = Math.cos(PITCH) * STOREY;
  if (beside >= ROOM) {
    const unit = Math.min(Math.max(v.h * 0.4, 165), beside / 2.2), y = v.h * 0.9;
    const x = Math.max(right + unit * 1.1, Math.min(v.w * 0.735, v.w - unit * 1.1));
    return { x, y, unit, storeys: STOREYS, seen: Math.min(STOREYS, Math.ceil(y / unit / rise) + 1) };
  }
  // it ends under the last line of them, however low that makes it
  const below = Math.max(...v.words.map((b) => b[3])), unit = v.w / 3, y = v.h - unit * 0.3;
  const storeys = Math.max(0, Math.min(STOREYS, Math.floor(((y - below) / unit - 0.55) / rise)));
  return { x: v.w / 2, y, unit, storeys, seen: storeys };
}

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., 0, 1); }`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 size, mid, turn; uniform float dpr, t, dark, unit; uniform int storeys, hot; uniform vec3 paper, ink, accent;
out vec4 o;
const float GAP = ${STOREY}, TH = ${HALF};
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/* what stone looks like: the light it gets, from 0 in shadow to 1 */
vec3 stone(float s) {
  vec3 day = s < .5 ? mix(mix(paper, ink, .90), mix(paper, ink, .42), s * 2.) : mix(mix(paper, ink, .42), mix(paper, vec3(1), .3), s * 2. - 1.);
  vec3 night = s < .5 ? mix(paper * .30, mix(paper, ink, .16), s * 2.) : mix(mix(paper, ink, .16), mix(paper, ink, .52), s * 2. - 1.);
  return mix(day, night, dark);
}
float wide(int i) { return .40 + .26 * hash(vec2(float(i), 3.)) + (i % 6 == 0 ? .08 : 0.); }
float turned(int i) { float wind = smoothstep(0., 1., sin(t * .19) * .5 + .5); return float(i) * .17 * wind + t * .09 + turn.x * .9 * float(i) / ${STOREYS}.; }
/* where a ray meets a box that stands turned about the middle: the way there, which side, and how near an edge */
float box(vec3 ro, vec3 rd, float a, vec3 b, float y, out vec3 n, out vec3 at) {
  float c = cos(a), s = sin(a);
  vec3 p = vec3(c * ro.x - s * ro.z, ro.y - y, s * ro.x + c * ro.z), d = vec3(c * rd.x - s * rd.z, rd.y, s * rd.x + c * rd.z);
  vec3 m = 1. / (d + 1e-6), k = abs(m) * b, t1 = -m * p - k, t2 = -m * p + k;
  float tn = max(max(t1.x, t1.y), t1.z), tf = min(min(t2.x, t2.y), t2.z);
  if (tn > tf || tn < 0.) return 1e9;
  n = -sign(d) * step(t1.yzx, t1.xyz) * step(t1.zxy, t1.xyz);
  /* the side that was met is no edge of itself */
  at = b - abs(p + d * tn) + 9. * abs(n);
  n = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
  return tn;
}
float core(vec3 ro, vec3 rd, out vec3 n, out vec3 at) { float h = float(storeys) * GAP * .5; return box(ro, rd, turned(0) * .5, vec3(.13, h, .13), h, n, at); }
float plate(int i, vec3 ro, vec3 rd, out vec3 n, out vec3 at) { float w = wide(i); return box(ro, rd, turned(i), vec3(w, TH, w), (float(i) + .5) * GAP + .04, n, at); }
/* whether a ray comes near enough to the tower to meet any of it */
bool close(vec3 ro, vec3 rd) { vec2 d = rd.xz; return length(ro.xz - d * dot(ro.xz, d) / dot(d, d)) < 1.08; }
bool shaded(vec3 p, vec3 L) {
  if (!close(p, L)) return false;
  vec3 n, at;
  if (core(p, L, n, at) < 1e8) return true;
  for (int i = 0; i < storeys; i++) if ((float(i) + .5) * GAP + .04 + TH > p.y && plate(i, p, L, n, at) < 1e8) return true;
  return false;
}
vec3 look(vec2 px) {
  vec2 p = (px - mid) / unit * vec2(1, -1);
  float a = ${PITCH} - turn.y * .16;
  vec3 V = vec3(0, sin(a), cos(a)), U = vec3(0, cos(a), -sin(a)), L = normalize(vec3(-.60, .74, .50));
  vec3 ro = vec3(p.x, 0, 0) + U * p.y + V * 12., rd = -V, n, N, at, A;
  float best = 1e9; int who = -1;
  if (storeys > 0 && close(ro, rd)) {
    float k = core(ro, rd, n, at);
    if (k < best) { best = k; N = n; A = at; who = storeys; }
    for (int i = 0; i < storeys; i++) { k = plate(i, ro, rd, n, at); if (k < best) { best = k; N = n; A = at; who = i; } }
  }
  if (who < 0) {
    vec3 g = ro + rd * (ro.y / V.y);
    return storeys > 0 && shaded(g + vec3(0, .001, 0), L) ? mix(paper, stone(dark > .5 ? 0. : .34), .92 * smoothstep(5.5, 1.2, length(g.xz))) : paper;
  }
  float face = max(0., dot(N, L)); bool sun = face > 0. && !shaded(ro + rd * best + N * .003, L);
  vec3 c = who == hot ? accent * (sun ? .45 + .7 * face : .34) : stone(sun ? .22 + face * .92 : N.y > .5 ? .16 : .07);
  float e = min(A.x, min(A.y, A.z)) * unit;
  return mix(c, stone(sun ? 1. : .34), (1. - smoothstep(.4, 1.3, e)) * .55);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y);
  vec3 a = look((px + vec2(-.125, -.375)) / dpr), b = look((px + vec2(.125, .375)) / dpr);
  o = vec4(sqrt((a * a + b * b) / 2.), 1);
}`;

export const tower: MakeScene = (gl) => {
  const program = build(gl, VERTEX, FRAGMENT);
  gl.bindVertexArray(gl.createVertexArray());
  gl.useProgram(program);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const places = Object.fromEntries(["size", "mid", "turn", "dpr", "t", "dark", "unit", "storeys", "hot", "paper", "ink", "accent"].map((n) => [n, at(n)]));
  let on: ReturnType<typeof site>;

  return {
    resize(v) { on = site(v); },
    frame(v) {
      // the pointer turns it from anywhere on the page, and never further than from the edge of the drawing
      const lean = (p: number, of: number) => Math.max(-1, Math.min(1, (p / of) * 2 - 1)) * v.near;
      const t = v.still ? WOUND : v.t + 4;
      gl.uniform2f(places.size, v.w, v.h);
      gl.uniform2f(places.mid, on.x, on.y);
      gl.uniform2f(places.turn, lean(v.pointer[0], v.w), lean(v.pointer[1], v.h));
      for (const [n, value] of Object.entries({ dpr: gl.drawingBufferWidth / v.w, t, dark: v.dark ? 1 : 0, unit: on.unit })) gl.uniform1f(places[n], value);
      gl.uniform1i(places.storeys, on.storeys);
      gl.uniform1i(places.hot, Math.floor(t * 1.4) % Math.max(1, on.seen));
      for (const [n, value] of Object.entries({ paper: v.paper, ink: v.ink, accent: v.accent })) gl.uniform3fv(places[n], value);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
};
