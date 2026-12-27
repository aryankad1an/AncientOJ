/**
 * The problems on the way into Labs, each being solved, one after another and
 * round again. Nothing is said of them, so each has to be plain from the
 * drawing. Worked out from the time alone, as `site` is.
 */
import { clamp, ease, mix, settle, through } from "../clock";
import { brackets, distinct, histogram, increasing, pair, search, sorting, subarray, water } from "./arrays";
import { MOVE, WIDTH, type Shape } from "./shape";
import { ancestor, hull, maze, queens, sieve, spanning } from "./shapes";

/** In an order that puts unlike ones next to each other. */
export const REEL = {
  histogram, maze, search, spanning, water, queens, pair, hull, sorting, brackets, sieve, subarray, ancestor, distinct, increasing,
};
const ALL = Object.values(REEL);

/** Coming in from the left, being looked at once it is solved, and going the same way. */
const COME = 0.9;
const HOLD = 1.6;
const GO = 0.6;
/** How long one shape takes to come or go. */
const PASS = 0.4;

const STARTS: number[] = [];
/** How long all of them take, in seconds. */
export const ROUND = ALL.reduce((at, steps) => {
  STARTS.push(at);
  return at + COME + steps.reduce((sum, s) => sum + s.takes, 0) + HOLD + GO;
}, 0);
/** The first of them, solved: what somebody who asked for no motion is shown. */
export const SOLVED = STARTS[1] - GO - 0.1;

/** The numbers of a shape that say how far down it is. */
const DOWN: Record<Shape["k"], (i: number) => boolean> = {
  rect: (i) => i === 1, box: (i) => i === 1, dot: (i) => i === 1, ring: (i) => i === 1, text: (i) => i === 1,
  line: (i) => i === 1 || i === 3, curve: (i) => i % 2 === 1, poly: (i) => i % 2 === 1,
};
const lower = (s: Shape, by: number) => (by ? s.n.map((v, i) => (DOWN[s.k](i) ? v + by : v)) : s.n);

/** How far across the drawing a shape is, 0 to 1. */
const along = ({ k, n }: Shape) => clamp((k === "line" ? (n[0] + n[2]) / 2 : k === "curve" ? n[2] : k === "rect" || k === "box" ? n[0] + n[2] / 2 : n[0]) / WIDTH);

/** `a` on its way to `b`, `now` seconds into a step that takes `takes`. */
function between(a: Shape, b: Shape, now: number, takes: number): Shape {
  const after = b.after ?? 0;
  const u = ease(through(now, after, Math.min(MOVE, takes - after)));
  const half = Math.sin(Math.PI * u);
  // words change where they cannot be seen to
  const words = a.t === b.t ? 1 : Math.abs(2 * u - 1);
  const s: Shape = {
    k: b.k, t: u < 0.5 ? a.t : b.t, n: a.n.map((v, i) => mix(v, b.n[i], u)),
    o: clamp(mix(a.o, b.o, u) + (b.show ?? 0) * half) * words,
    hot: clamp(mix(a.hot, b.hot, u) + (b.glow ?? 0) * half),
  };
  return { ...s, n: lower(s, -(b.hop ?? 0) * half) };
}

/** The reel `t` seconds in: which of them it is, and what is drawn. */
export function reel(t: number): { n: number; shapes: Shape[] } {
  const time = ((t % ROUND) + ROUND) % ROUND;
  const n = STARTS.findLastIndex((s) => time >= s);
  const steps = ALL[n];
  const now = time - STARTS[n];
  const left = (STARTS[n + 1] ?? ROUND) - time;

  let k = 1;
  let into = now - COME;
  while (k < steps.length - 1 && into >= steps[k].takes) into -= steps[k++].takes;
  return {
    n,
    shapes: steps[k].shapes.map((b, i) => {
      const s = between(steps[k - 1].shapes[i], b, into, steps[k].takes);
      const come = settle(through(now, along(s) * (COME - PASS), PASS));
      const go = ease(through(GO - left, along(s) * (GO - PASS), PASS));
      return { ...s, n: lower(s, 14 * (1 - come) - 10 * go), o: s.o * come * (1 - go) };
    }),
  };
}
