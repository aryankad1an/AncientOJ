/**
 * The problems on the way into Labs, each being solved, one after another and
 * round again. Worked out from the time alone, as `site` is.
 */
import { clamp, ease, mix, through } from "../clock";
import { brackets, distinct, histogram, increasing, pair, search, sorting, subarray, water } from "./arrays";
import type { Problem, Shape } from "./shape";
import { ancestor, hull, maze, queens, sieve, spanning } from "./shapes";

/** In an order that puts unlike ones next to each other. */
export const REEL: Problem[] = [
  histogram, maze, search, spanning, water, queens, pair, hull, sorting, brackets, sieve, subarray, ancestor, distinct, increasing,
];

/** Coming in, being looked at once it is solved, and going. */
const COME = 0.5;
const HOLD = 1.9;
const GO = 0.45;
/** The most of a step that is spent moving; the rest is there to read it. */
const MOVE = 0.62;

const STARTS: number[] = [];
/** How long all of them take, in seconds. */
export const ROUND = REEL.reduce((at, p) => {
  STARTS.push(at);
  return at + COME + (p.steps.length - 1) * p.pace + HOLD + GO;
}, 0);
/** The first of them, solved: what somebody who asked for no motion is shown. */
export const SOLVED = STARTS[1] - GO - 0.1;

/** Words change where they cannot be seen to. */
const swap = (was: string, now: string, u: number) => (was === now ? { t: now, o: 1 } : { t: u < 0.5 ? was : now, o: Math.abs(2 * u - 1) });

const between = (a: Shape, b: Shape, u: number): Shape => {
  const words = swap(a.t ?? "", b.t ?? "", u);
  return {
    k: b.k, t: b.t === undefined ? undefined : words.t, n: a.n.map((v, i) => mix(v, b.n[i], u)),
    o: mix(a.o, b.o, u) * words.o, hot: mix(a.hot, b.hot, u),
  };
};

export type Frame = {
  /** which of them, from 0 */
  n: number;
  shapes: Shape[];
  /** what is said of the step, and how plainly while it changes */
  says: string;
  said: number;
  /** how much of the whole can be seen, as one goes and the next comes */
  shown: number;
  /** how far through this one it is, 0 to 1 */
  along: number;
};

/** The reel `t` seconds in. */
export function reel(t: number): Frame {
  const time = ((t % ROUND) + ROUND) % ROUND;
  const n = STARTS.findLastIndex((s) => time >= s);
  const { steps, pace } = REEL[n];
  const now = time - STARTS[n];
  const long = (STARTS[n + 1] ?? ROUND) - STARTS[n];

  const at = clamp((now - COME) / pace, 0, steps.length - 1);
  const k = Math.min(Math.floor(at), steps.length - 2);
  const u = ease(through((at - k) * pace, 0, Math.min(MOVE, pace)));
  const [a, b] = [steps[k], steps[k + 1]];
  const words = swap(a.says, b.says, u);
  return {
    n, says: words.t, said: words.o,
    shapes: b.shapes.map((s, i) => between(a.shapes[i], s, u)),
    shown: Math.min(ease(through(now, 0, COME)), 1 - ease(through(now, long - GO, GO))),
    along: now / long,
  };
}
