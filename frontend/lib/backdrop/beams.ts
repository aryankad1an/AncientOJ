/**
 * Decks of concrete beams laid across one another, sliding, which rebuild themselves every few seconds into another arrangement.
 * It is always the same five decks: an arrangement only says how each of them lies, so every change is a movement and none is a cut.
 */
import { build } from "./program";
import type { MakeScene, View } from "./stage";

const FAR = 1e4;
/** Seconds from one arrangement to the next, and how many of them the change itself takes. */
export const EVERY = 3.6;
const CHANGE = 1.7;
/** How much faster everything slides in the middle of a change. */
const RUSH = 4;
/** The least room beside the words that the beams lie in; with less, they go below them. */
const ROOM = 130;
/** The arrangement that somebody sees who asked for no motion. */
const STILL = 1;

/**
 * How a deck lies: the angle of its beams, the height of its middle, half of how thick and half of how wide a beam is, how far apart they lie;
 * the gap between two in a line, and by how much that differs; what is cut out of the middle and off the ends to make two blocks of one beam,
 * as a part of its length; the share of the lines left empty, and of the beams that are lit; how fast it slides, and by how much that differs.
 */
const DECK = { angle: 0, y: 0.2, thick: 0.17, wide: 0.27, every: 1, gap: 0.35, gaps: 0.9, cut: 0, empty: 0.22, lit: 0.12, speed: 0.16, speeds: 0.3 };
type Deck = typeof DECK;
/** One unit in px: on a page of its own, in a low header, and on a phone. */
interface Form { units: readonly [number, number, number]; yaw: number; pitch: number; decks: readonly Partial<Deck>[] }

/** A deck there is none of: all its lines are empty, and it takes no room between the others. */
const none = (angle: number, y: number): Partial<Deck> => ({ angle, y, thick: 0, empty: 1 });
const thin = { thick: 0.075, wide: 0.105, every: 0.6, gap: 0.35, gaps: 1.4, speed: 0.14, speeds: 0.36 };
const rail = { thick: 0.07, wide: 0.09, gap: 0, gaps: 0, empty: 0, lit: 0, speed: 0, speeds: 0 };
const load = { thick: 0.17, wide: 0.3, gap: 0.2, gaps: 0.3, cut: 0.11, speed: 0.35, speeds: 0.85 };

export const FORMS: readonly Form[] = [
  // drawers: level with the page, coming out towards the words
  { units: [92, 64, 44], yaw: 0, pitch: 0.86, decks: [
    none(0, 0), { angle: 90, lit: 0.05 }, { y: 0.72, gaps: 1.6, empty: 0.08, lit: 0, speed: 0.3 },
    none(90, 0.98), { y: 1.24, every: 2, wide: 0.34, gaps: 2, empty: 0.12, lit: 0.34, speed: 0.4 }] },
  // scaffold: five decks of thin ones, with a long way down between them
  { units: [84, 60, 42], yaw: 0.62, pitch: 1, decks: [
    { ...thin, y: 0.12, empty: 0.16, lit: 0.05 }, { ...thin, angle: 90, y: 0.68, empty: 0.25, lit: 0.06 }, { ...thin, y: 1.24, empty: 0.34, lit: 0.08 },
    { ...thin, angle: 90, y: 1.8, every: 0.8, empty: 0.43, lit: 0.1 }, { ...thin, y: 2.36, every: 0.8, empty: 0.52, lit: 0.22 }] },
  // heavy: two decks that nearly touch, and hardly move
  { units: [126, 88, 62], yaw: 0.5, pitch: 0.92, decks: [
    none(0, 0), { angle: 90, y: 0.26, thick: 0.24, wide: 0.44, gap: 0.06, gaps: 0.35, empty: 0, lit: 0.04, speed: 0.05, speeds: 0.09 },
    { y: 1, thick: 0.26, wide: 0.4, every: 1.35, gap: 0.3, empty: 0.18, speed: 0.07, speeds: 0.11 }, none(90, 1.28), none(0, 1.3)] },
  // three ways, at sixty degrees to one another
  { units: [104, 78, 54], yaw: 0.3, pitch: 1.06, decks: [
    none(90, 0), { angle: 120, y: 0.18, thick: 0.15, wide: 0.23, empty: 0.1, lit: 0.1 }, { y: 0.62, thick: 0.15, wide: 0.21, empty: 0.16, lit: 0.08 },
    { angle: 60, y: 1.06, thick: 0.15, wide: 0.2, every: 1.1, lit: 0.16 }, none(0, 1.24)] },
  // shuttles: rails that stand still, and short blocks that run along them
  { units: [104, 76, 54], yaw: 0.62, pitch: 0.98, decks: [
    { ...rail, angle: 90, y: 0.1 }, { ...load, angle: 90, y: 0.34, empty: 0.12, lit: 0.16 }, { ...rail, y: 0.8 },
    { ...load, y: 1.04, empty: 0.2, lit: 0.24 }, none(0, 1.24)] },
  // beams: three decks, straight across one another
  { units: [104, 76, 54], yaw: 0.62, pitch: 0.98, decks: [
    { y: 0.2 }, { angle: 90, y: 0.92 }, { y: 1.64 }, none(0, 1.84), none(0, 1.86)] },
];

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * k * (k * (6 * k - 15) + 10);
const whole = (d: Partial<Deck>): Deck => ({ ...DECK, ...d });

/** How everything lies at a moment. `change` runs from 0 to 1 while one arrangement becomes the next. */
export function arrangement(t: number) {
  const n = Math.floor(t / EVERY), change = Math.max(0, (t - n * EVERY - EVERY + CHANGE) / CHANGE), k = ease(change);
  const from = FORMS[n % FORMS.length], to = FORMS[(n + 1) % FORMS.length];
  return {
    change,
    rush: 1 + RUSH * Math.sin(Math.PI * k) * (change > 0 ? 1 : 0),
    units: from.units.map((u, i) => mix(u, to.units[i], k)),
    yaw: mix(from.yaw, to.yaw, k),
    pitch: mix(from.pitch, to.pitch, k),
    decks: from.decks.map((deck, i) => {
      const a = whole(deck), b = whole(to.decks[i]);
      const now = Object.fromEntries(Object.entries(a).map(([name, v]) => [name, mix(v, b[name as keyof Deck], k)])) as Deck;
      // a line is empty or it is not: each goes over in its own time, so both ends are told
      return { ...now, empty: [a.empty, b.empty] as const, lit: [a.lit, b.lit] as const };
    }),
  };
}

/** Where the beams lie: nothing goes left of the first or above the second, in px. */
export function place(v: Pick<View, "w" | "h" | "words">): readonly [number, number] {
  if (!v.words.length) return [-FAR, -FAR];
  const right = Math.max(0, ...v.words.map((b) => b[2])), phone = v.w < 720;
  if (v.w - right >= ROOM) return [phone ? right + 4 : Math.max(right + 44, v.w / 2), -FAR];
  return [-FAR, Math.max(...v.words.map((b) => b[3])) + 16];
}

const DECKS = FORMS[0].decks.length;

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., 0, 1); }`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 size, from, turn; uniform float dpr, dark, unit, yaw, pitch, change, ragged, top; uniform vec3 paper, ink, accent;
/* for each deck: height, thickness, width, spacing; the way it lies, how far it has slid; the gaps, the cut, whether it is there; lines empty and beams lit, before and after */
uniform vec4 shape[${DECKS}], way[${DECKS}], gaps[${DECKS}], odds[${DECKS}];
out vec4 o;
vec3 V, R, F, L; vec2 edge;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/* what stone looks like: the light it gets, from 0 in shadow to 1 */
vec3 stone(float s) {
  vec3 day = s < .5 ? mix(mix(paper, ink, .90), mix(paper, ink, .42), s * 2.) : mix(mix(paper, ink, .42), mix(paper, vec3(1), .3), s * 2. - 1.);
  vec3 night = s < .5 ? mix(paper * .30, mix(paper, ink, .16), s * 2.) : mix(mix(paper, ink, .16), mix(paper, ink, .52), s * 2. - 1.);
  return mix(day, night, dark);
}
/* where a ray meets a box about the origin: the way there, which side, and how near an edge */
float box(vec3 ro, vec3 rd, vec3 b, out vec3 n, out vec3 at) {
  vec3 m = 1. / (rd + 1e-6), k = abs(m) * b, t1 = -m * ro - k, t2 = -m * ro + k;
  float tn = max(max(t1.x, t1.y), t1.z), tf = min(min(t2.x, t2.y), t2.z);
  if (tn > tf || tn < 0.) return 1e9;
  n = -sign(rd) * step(t1.yzx, t1.xyz) * step(t1.zxy, t1.xyz);
  /* the side that was met is no edge of itself */
  at = b - abs(ro + rd * tn) + 9. * abs(n);
  return tn;
}
vec2 along(vec2 p, vec2 w) { return vec2(w.x * p.x - w.y * p.y, w.y * p.x + w.x * p.y); }
float deck(int k, vec3 ro, vec3 rd, out vec3 n, out vec3 at, out float lit) {
  vec4 S = shape[k], G = gaps[k], O = odds[k]; vec2 W = way[k].xy; float s = float(k) * 17., best = 1e9;
  ro.xz = along(ro.xz, W); rd.xz = along(rd.xz, W);
  float a = (S.x - S.y - ro.y) / rd.y, b = (S.x + S.y - ro.y) / rd.y, t0 = max(0., min(a, b)), t1 = max(a, b);
  if (t1 < 0.) return best;
  vec2 r_ = along(R.xz, W), f_ = -along(F.xz, W) * sin(pitch); vec3 m, e;
  float z0 = (ro.z + rd.z * t0) / S.w, z1 = (ro.z + rd.z * t1) / S.w;
  for (float r = floor(min(z0, z1)); r <= floor(max(z0, z1)); r++) {
    vec2 id = vec2(r, s);
    /* each line goes over to the next arrangement in its own time */
    float over = smoothstep(0., .6, change - .4 * hash(id + vec2(0, 7))), chance = hash(id + vec2(0, 9)), full = mix(step(O.x, chance), step(O.y, chance), over);
    if (full < .02) continue;
    float own = hash(id), len = 6. + floor(own * 5.), z = (r + .5) * S.w;
    float go = (way[k].z + way[k].w * hash(id + vec2(0, 3)) + own * 40.) * (hash(id + vec2(0, 5)) < .5 ? 1. : -1.) + turn.x * .3 * float(k);
    /* no beam goes past the edge of its place: where that is, along this one */
    vec2 to = edge + ragged * hash(vec2(r, float(k / 2) * 17. + 13.)) + vec2(.2, .3 + S.x * cos(pitch)) - vec2(r_.y, f_.y) * z; float lo = -1e6, hi = 1e6;
    if (abs(r_.x) > .001) { if (r_.x > 0.) lo = to.x / r_.x; else hi = to.x / r_.x; } else if (to.x > 0.) continue;
    if (abs(f_.x) > .001) { if (f_.x > 0.) lo = max(lo, to.y / f_.x); else hi = min(hi, to.y / f_.x); } else if (to.y > 0.) continue;
    float x0 = ro.x + rd.x * t0 - go, x1 = ro.x + rd.x * t1 - go;
    for (float c = floor(min(x0, x1) / len); c <= floor(max(x0, x1) / len); c++) {
      float gap = G.x + G.y * hash(vec2(c, r + s)), reach = len * .5 - gap, cut = len * G.z, mid = (c + .5) * len + go;
      /* one beam, or the two blocks it comes apart into */
      for (float half_ = cut > 0. ? -1. : 0.; half_ < 2.; half_ += 2.) {
        float l = half_ == 0. ? mid - reach : half_ < 0. ? mid - reach + cut : mid + cut, h = half_ == 0. ? mid + reach : half_ < 0. ? mid - cut : mid + reach - cut;
        l = max(l, lo); h = min(h, hi); if (h - l < .02) continue;
        float q = box(ro - vec3((l + h) * .5, S.x, z), rd, vec3((h - l) * .5, S.y * full, S.z * full), m, e);
        if (q > 1e8) continue;
        /* towards the light, whatever is in the way will do */
        if (rd.y > 0.) return q;
        if (q > best) continue;
        best = q; n = m; at = e; if (gap < .02) at.x += 1.;
        /* the colour runs along it, from one end to the other */
        lit = step(hash(vec2(c + 40., r + s)), (ro.x + rd.x * q - mid) / reach * .5 + .5 < over ? O.w : O.z);
      }
    }
  }
  n.xz = along(n.xz, vec2(W.x, -W.y));
  return best;
}
/* the decks never run into one another, so the first that is met is the one that is seen */
float meet(vec3 ro, vec3 rd, out vec3 n, out vec3 at, out float lit) {
  for (int i = 0; i < ${DECKS}; i++) {
    int k = rd.y < 0. ? ${DECKS - 1} - i : i;
    if (gaps[k].w < .5 || (rd.y > 0. && shape[k].x + shape[k].y < ro.y)) continue;
    float q = deck(k, ro, rd, n, at, lit); if (q < 1e8) return q;
  }
  return 1e9;
}
vec3 look(vec2 px) {
  vec2 p = (px - (max(from, 0.) + size) * .5) / unit;
  vec3 g = R * p.x - F * p.y / sin(pitch), ro = g + V * (top / V.y), n, at, m, a; float lit, w, k = meet(ro, -V, n, at, lit);
  if (k > 1e8) return meet(g + vec3(0, .002, 0), L, m, a, w) > 1e8 ? paper : mix(paper, stone(dark > .5 ? 0. : .34), .9);
  float face = max(0., dot(n, L)); bool sun = face > 0. && meet(ro - V * k + n * .003, L, m, a, w) > 1e8;
  vec3 c = mix(stone(sun ? .22 + face * .92 : n.y > .5 ? .16 : .07), accent * (sun ? .45 + .7 * face : .34), lit);
  float e = min(at.x, min(at.y, at.z)) * unit;
  return mix(c, stone(sun ? 1. : .34), (1. - smoothstep(.4, 1.3, e)) * .55);
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y * dpr - gl_FragCoord.y);
  /* not even a shadow reaches this far out of the place */
  if (px.x / dpr < from.x - 90. || px.y / dpr < from.y - 90.) { o = vec4(paper, 1); return; }
  V = vec3(cos(pitch) * sin(yaw), sin(pitch), cos(pitch) * cos(yaw)); R = vec3(cos(yaw), 0, -sin(yaw)); F = vec3(-sin(yaw), 0, -cos(yaw));
  vec3 l = normalize(vec3(-.60, .66, .44)); L = normalize(R * l.x + vec3(0, l.y, 0) - F * l.z);
  edge = (from - (max(from, 0.) + size) * .5) / unit;
  vec3 a = look((px + vec2(-.125, -.375)) / dpr), b = look((px + vec2(.125, .375)) / dpr);
  o = vec4(sqrt((a * a + b * b) / 2.), 1);
}`;

export const beams: MakeScene = (gl) => {
  const program = build(gl, VERTEX, FRAGMENT);
  gl.bindVertexArray(gl.createVertexArray());
  gl.useProgram(program);
  const names = ["size", "from", "turn", "dpr", "dark", "unit", "yaw", "pitch", "change", "ragged", "top", "paper", "ink", "accent", "shape", "way", "gaps", "odds"];
  const places = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)]));
  /** how far each deck has slid, and how much further its quickest beam */
  const slid = Array.from({ length: DECKS }, () => [0, 0]);
  let from: readonly [number, number] = [0, 0];

  return {
    sharpest: 1.6,
    resize(v) { from = place(v); },
    frame(v, dt) {
      const now = arrangement(v.still ? STILL * EVERY : v.t), phone = v.w < 720;
      const there = now.decks.map((d) => Math.min(...d.empty) < 1);
      now.decks.forEach((d, i) => { slid[i][0] += d.speed * now.rush * dt; slid[i][1] += d.speeds * now.rush * dt; });
      const lean = (p: number, of: number) => Math.max(-1, Math.min(1, (p / of) * 2 - 1)) * v.near;
      const each = (f: (d: (typeof now.decks)[number], i: number) => number[]) => new Float32Array(now.decks.flatMap(f));

      gl.uniform2f(places.size, v.w, v.h);
      gl.uniform2f(places.from, from[0], from[1]);
      gl.uniform2f(places.turn, lean(v.pointer[0], v.w), lean(v.pointer[1], v.h));
      for (const [n, value] of Object.entries({
        dpr: gl.drawingBufferWidth / v.w, dark: v.dark ? 1 : 0, unit: now.units[phone ? 2 : v.h < 300 ? 1 : 0], yaw: now.yaw, pitch: now.pitch,
        change: now.change, ragged: phone ? 0.4 : 1.6, top: Math.max(...now.decks.filter((_, i) => there[i]).map((d) => d.y + d.thick)) + 0.02,
      })) gl.uniform1f(places[n], value);
      for (const [n, value] of Object.entries({ paper: v.paper, ink: v.ink, accent: v.accent })) gl.uniform3fv(places[n], value);
      gl.uniform4fv(places.shape, each((d) => [d.y, d.thick, d.wide, d.every]));
      gl.uniform4fv(places.way, each((d, i) => { const a = (d.angle * Math.PI) / 180; return [Math.cos(a), Math.sin(a), ...slid[i]]; }));
      gl.uniform4fv(places.gaps, each((d, i) => [d.gap, d.gaps, d.cut, there[i] ? 1 : 0]));
      gl.uniform4fv(places.odds, each((d) => [...d.empty, ...d.lit]));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
};
