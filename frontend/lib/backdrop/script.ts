/** Writing that stands up out of a ruled floor as a wall of concrete, wet with the accent behind the pen; the oldest line sinks before the pen comes round to it. */
import { camera, type Grid } from "./blocks";
import { ABOVE, BELOW, PITCH, written } from "./hand";
import type { MakeScene, View } from "./stage";
import { sunlit, type Solid } from "./sunlit";

const look = camera(-15, 48);
/** How high the wall stands, and how high it gets under the pointer. */
const HIGH = 1.05, SWELL = 1.9;
const HALF = 0.095;
/** A line is no shorter than this, and keeps this far from the edges of the page. */
const SHORT = 6, EDGE = 1.2;
/** Seconds between lines, and before the pen comes back to a line that it starts to sink. */
const REST = 0.6, LEAD = 3.4;

const wall: Solid = {
  // where a piece of it goes from and to; the way across it at each, for its shade and its width;
  // how far along the stroke each is, and when the pen was there; when each goes, how much of the accent it keeps, and how long the stroke is
  inputs: [4, 4, 4, 4],
  points: 30,
  shape: `
layout(location=0) in vec4 ends;
layout(location=1) in vec4 sides;
layout(location=2) in vec4 along;
layout(location=3) in vec4 kind;
const float HIGH = ${HIGH.toFixed(3)}, SWELL = ${SWELL.toFixed(3)}, HALF = ${HALF.toFixed(3)};
vec3 placed(out vec3 n, out vec3 face, out vec2 uv, out vec2 span, out vec2 info) {
  /* the top, the two sides, and the ends of a stroke */
  int f = gl_VertexID / 6; vec2 q = Q[gl_VertexID % 6];
  float t = f < 3 ? q.x : float(f - 3), side = f == 0 ? q.y * 2. - 1. : f < 3 ? float(f) * 2. - 3. : q.x * 2. - 1.;
  vec2 at = mix(ends.xy, ends.zw, t), across = mix(sides.xy, sides.zw, t), dir = normalize(ends.zw - ends.xy);
  float s = mix(along.x, along.y, t), age = now - mix(along.z, along.w, t), gone = now - mix(kind.x, kind.y, t);
  float h = HIGH * smoothstep(0., .8, age) * (1. - smoothstep(0., 1., gone));
  float k = max(0., 1. - length(at - near.xy) / 5.5); h *= 1. + (SWELL - 1.) * near.z * k * k * (3. - 2. * k);
  float up = f == 0 ? h : q.y * h;
  vec2 flat_ = vec2(-dir.y, dir.x);
  if (f == 0) { n = face = vec3(0, 1, 0); uv = vec2(s, (side + 1.) * HALF); span = vec2(kind.w, 2. * HALF); }
  else if (f < 3) { n = vec3(normalize(across), 0).xzy * side; face = vec3(flat_, 0).xzy * side; uv = vec2(s, up); span = vec2(kind.w, h); }
  else {
    bool own = f == 3 ? along.x <= 0. : along.y >= kind.w - 1e-4;
    n = vec3(dir, 0).xzy * (f == 3 ? -1. : 1.); face = own ? n : vec3(0); uv = vec2((side + 1.) * HALF, up); span = vec2(2. * HALF, h);
  }
  /* a piece the pen has not come to, or that is gone, is not there at all */
  if (now <= along.z || now >= kind.y + 1.) face = vec3(0);
  info = vec2(max(kind.z, 1. - smoothstep(.5, 2.6, age)), smoothstep(.5, 1., gone));
  at += across * side * HALF;
  return vec3(at.x, up, at.y);
}`,
  surface: `
vec3 shade(vec3 n, vec2 uv, vec2 span, vec2 info, float s) {
  /* it bends, so its shade goes round with it */
  float to = max(dot(n, L), 0.) * s, flat_ = step(.5, n.y), round_ = .5 + .5 * n.x;
  vec3 top = mix(mix(mix(paper, vec3(1), .7), ink, .3 * (1. - s)), mix(paper, ink, mix(.42, .74, s)), dark);
  vec3 wall = mix(mix(paper, ink, mix(mix(.62, .93, round_), .24, sqrt(to))), mix(mix(paper, ink, mix(.3, .03, round_)), mix(paper, ink, .5), to), dark);
  vec3 hot = accent * mix(mix(mix(.62, .26, round_), .85, sqrt(to)), mix(.7, 1., s), flat_);
  vec3 c = mix(mix(wall, top, flat_), hot, info.x);
  vec2 fw = max(fwidth(uv), vec2(1e-5)), e = min(uv, span - uv) / fw;
  float joint = (1. - smoothstep(.4, 1.2, abs(fract(uv.x + .5) - .5) / fw.x)) * (1. - flat_);
  c = mix(c, paper, joint * .16);
  float edge = 1. - smoothstep(.4, 1.3, min(e.x, e.y));
  c = mix(c, dark > .5 ? mix(paper, ink, .16) : ink, edge * mix(.5, .85, flat_) * (1. - .6 * info.x));
  /* it is part of the floor again by the time it is down */
  return mix(c, paper, info.y);
}`,
};

/** A line there is room for: how far down the floor, and from where to where. */
export interface Line { z: number; from: number; to: number }

/** The lines that can be written clear of the words, from the top. */
export function linesIn(v: Pick<View, "w" | "h" | "words">, unit: number, { x0, z0, nx, nz }: Grid): Line[] {
  const all: Line[] = [], tall = HIGH * unit * look.U[1];
  const fits = (x: number, z: number) => {
    const [sx, sy] = look.seen(v, unit, x, z);
    return sx > EDGE * unit && sx < v.w - EDGE * unit && sy > -unit && sy < v.h + tall + unit
      && [-ABOVE, 0, BELOW].every((dz) => look.room(v, unit, x, z + dz) >= HIGH * SWELL);
  };
  for (let z = Math.ceil(z0 / PITCH) * PITCH; z < z0 + nz; z += PITCH) {
    let best = { z, from: 0, to: 0 };
    for (let x = x0; x < x0 + nx; x++) {
      const from = x;
      while (x < x0 + nx && fits(x, z)) x++;
      if (x - 1 - from > best.to - best.from) best = { z, from, to: x - 1 };
    }
    if (best.to - best.from >= SHORT) all.push(best);
  }
  return all;
}

export const script: MakeScene = (gl) => {
  const world = sunlit(gl, look, wall, { top: HIGH * SWELL, sun: [-0.5, 0.62, -0.28], ruled: [0, PITCH] });
  let lines: Line[] = [], sheets: Float32Array[] = [], now = 0, next = 0, begins = 0, count = 0;

  /** The pieces of wall of a line, as the pen will have made them. */
  const cast = ({ z, from, to }: Line, seed: number, at: number) => {
    const { words, takes } = written(seed, to - from), told: number[] = [];
    for (const { points, marked } of words) {
      const long = points.at(-1)![3];
      // the way across it at each point: square to the two pieces that meet there, and as much longer as the corner asks
      const across = points.map((_, i) => {
        const way = (j: number) => {
          const [a, b] = [points[j], points[j + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          return [(b[1] - a[1]) / l, (b[0] - a[0]) / l];
        };
        const a = way(Math.max(0, i - 1)), b = way(Math.min(points.length - 2, i)), sum = [a[0] + b[0], a[1] + b[1]];
        const l = Math.hypot(...sum) || 1, wide = Math.min(1.4, 2 / l);
        return [(sum[0] / l) * wide, (sum[1] / l) * wide];
      });
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        told.push(from + a[0], z - a[1], from + b[0], z - b[1], ...across[i - 1], ...across[i], a[3], b[3], at + a[2], at + b[2], Infinity, Infinity, marked ? 1 : 0, long);
      }
    }
    return { told: Float32Array.from(told), takes };
  };

  /** Settles the line the pen comes to next, and when the one that is there makes way. */
  const write = () => {
    const slot = next % lines.length, { told, takes } = cast(lines[slot], next + 1, begins);
    // a line or two alone are left to be looked at before they go
    const rest = REST + 4 * Math.max(0, 3 - lines.length), lead = Math.min(LEAD, rest + takes * 0.9);
    sheets[slot] = told;
    begins += takes + rest;
    next++;
    const old = lines[next % lines.length], going = sheets[next % lines.length];
    const goes = (x: number) => begins - lead + (1.8 * (x - old.from)) / (old.to - old.from);
    for (let o = 0; o < going.length; o += world.fields) going.set([goes(going[o]), goes(going[o + 2])], o + 12);
    const all = new Float32Array(sheets.reduce((sum, s) => sum + s.length, 0));
    let o = 0;
    for (const s of sheets) { all.set(s, o); o += s.length; }
    count = all.length / world.fields;
    world.tell(all);
  };

  return {
    resize(v) {
      const px = v.w < 720 ? 17 : v.h < 300 ? 24 : 30, grid = look.grid(v, px, HIGH * SWELL);
      lines = linesIn(v, px, grid);
      const middle = lines.length >> 1;
      [sheets, next, begins, count] = [lines.map(() => new Float32Array(0)), middle + 1, 0, 0];
      // the others are there already, and the pen is on the one in the middle
      lines.forEach(() => { now = begins; write(); });
      now += (begins - now) * 0.5;
      world.resize(v, px, grid);
    },
    frame(v, dt) {
      now += dt;
      while (lines.length && now >= begins) write();
      world.draw(v, { count, now });
    },
  };
};
