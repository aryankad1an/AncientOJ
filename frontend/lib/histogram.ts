/**
 * The problem on the way into Labs, being solved: the largest rectangle in a
 * histogram. The bars take a shape, a rectangle tries one place after another,
 * each better than the last, and stays on the largest; then the bars take
 * another shape. Worked out from the time alone, as `site` is.
 */
import { clamp, ease, mix, through } from "./clock";

/** Heights that each take a few tries. The first is the one shown to somebody who asked for no motion. */
export const SHAPES = [
  [2, 1, 5, 6, 4, 3, 2, 1],
  [1, 3, 2, 4, 5, 5, 4, 2],
  [2, 4, 3, 1, 3, 6, 5, 5],
  [3, 1, 2, 5, 4, 4, 6, 3],
];
export const BARS = SHAPES[0].length;

/** Bars `from` to `to`, both in it, `high`. */
export type Rect = { from: number; to: number; high: number };
export const area = (r: Rect) => (r.to - r.from + 1) * r.high;

/** Going left to right, each rectangle that beats every one before it: the last is the largest. */
export function tries(heights: number[]): Rect[] {
  const found: Rect[] = [];
  heights.forEach((high, i) => {
    let from = i;
    let to = i;
    while (from > 0 && heights[from - 1] >= high) from--;
    while (to < heights.length - 1 && heights[to + 1] >= high) to++;
    const rect = { from, to, high };
    if (!found.length || area(rect) > area(found[found.length - 1])) found.push(rect);
  });
  return found;
}

/** How long the bars take to change, and how much later each starts than the one before it. */
const SHAPING = 0.9;
const AFTER = 0.06;
const SHAPED = SHAPING + AFTER * (BARS - 1);
/** From one try to the next: the glide, then a look at it. */
const GLIDE = 0.6;
const LOOK = 0.35;
/** How long the largest is held, and how long it takes to go. */
const HOLD = 2.4;
const GO = 0.5;

const PLANS = (() => {
  let at = 0;
  return SHAPES.map((heights, i) => {
    const rects = tries(heights);
    const found = SHAPED + (rects.length - 1) * (GLIDE + LOOK) + GLIDE;
    const plan = { at, before: SHAPES[(i + SHAPES.length - 1) % SHAPES.length], heights, rects, found, long: found + HOLD + GO };
    at += plan.long;
    return plan;
  });
})();
/** How long every shape takes, in seconds, before the first comes round again. */
export const ROUND = PLANS.reduce((sum, p) => sum + p.long, 0);
/** The first shape with its largest rectangle found. */
export const SOLVED = PLANS[0].found + HOLD / 2;

export type Frame = {
  heights: number[];
  /** in bars: where the rectangle starts, how wide it is, how high */
  rect: { x: number; w: number; h: number };
  shown: number;
  /** 0 while it is only a try, 1 once it is known to be the largest */
  best: number;
  /** what it covers now: a whole number of bars by a whole number of units */
  at: Rect;
  /** how plainly that is said: it fades out and in again as it changes on the way to the next */
  said: number;
};

/** The histogram `t` seconds in. */
export function histogram(t: number): Frame {
  const time = ((t % ROUND) + ROUND) % ROUND;
  const plan = PLANS.findLast((p) => time >= p.at)!;
  const { before, heights, rects, found, long } = plan;
  const now = time - plan.at;

  const bars = heights.map((h, i) => mix(before[i], h, ease(through(now, i * AFTER, SHAPING))));
  const since = now - SHAPED;
  const k = clamp(Math.floor(since / (GLIDE + LOOK)), 0, rects.length - 1);
  const to = rects[k];
  // the first grows up from the ground where it stands
  const from = k ? rects[k - 1] : { ...to, high: 0 };
  const u = ease(through(since - k * (GLIDE + LOOK), 0, GLIDE));
  return {
    heights: bars,
    rect: {
      x: mix(from.from, to.from, u),
      w: mix(from.to - from.from, to.to - to.from, u) + 1,
      h: mix(from.high, to.high, u),
    },
    shown: Math.min(through(since, 0, 0.3), 1 - ease(through(now, long - GO, GO))),
    best: ease(through(now, found - 0.15, 0.45)),
    at: u < 0.5 && k ? from : to,
    said: k ? Math.abs(2 * u - 1) : u,
  };
}
