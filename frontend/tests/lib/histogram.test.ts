import { expect, it } from "vitest";
import { BARS, ROUND, SHAPES, SOLVED, area, histogram, tries } from "@/lib/histogram";

/** The largest there is, by looking at every one. */
const largest = (h: number[]) => {
  let best = 0;
  for (let i = 0; i < h.length; i++)
    for (let j = i; j < h.length; j++) best = Math.max(best, (j - i + 1) * Math.min(...h.slice(i, j + 1)));
  return best;
};

it("tries a few places in each shape, each better than the last and under the bars, and ends on the largest", () => {
  for (const heights of SHAPES) {
    const rects = tries(heights);
    expect(rects.length).toBeGreaterThanOrEqual(3);
    rects.forEach((r, i) => {
      if (i) expect(area(r)).toBeGreaterThan(area(rects[i - 1]));
      expect(Math.min(...heights.slice(r.from, r.to + 1))).toBe(r.high);
    });
    const best = rects[rects.length - 1];
    expect(area(best)).toBe(largest(heights));
    // wide enough for the sum that is written on it
    expect(best.to - best.from).toBeGreaterThanOrEqual(2);
  }
  const solved = histogram(SOLVED);
  expect([solved.heights, solved.best, solved.shown, area(solved.at)]).toEqual([SHAPES[0], 1, 1, largest(SHAPES[0])]);
});

it("moves without a jump, the last shape turning into the first, and names what it stands on", () => {
  let was = histogram(0);
  for (let t = 1 / 60; t < ROUND * 2; t += 1 / 60) {
    const now = histogram(t);
    for (let i = 0; i < BARS; i++) expect(Math.abs(now.heights[i] - was.heights[i])).toBeLessThan(0.25);
    // where it is seen; gone, it may go back to where the next begins
    if (now.shown && was.shown)
      for (const k of ["x", "w", "h"] as const) expect(Math.abs(now.rect[k] - was.rect[k])).toBeLessThan(0.4);
    expect(Math.abs(now.shown - was.shown)).toBeLessThan(0.15);
    // the words change only where they cannot be seen to
    if (now.shown && was.shown && now.at !== was.at) expect(Math.min(now.said, was.said)).toBeLessThan(0.15);
    if (now.best === 1) expect(now.rect).toEqual({ x: now.at.from, w: now.at.to - now.at.from + 1, h: now.at.high });
    was = now;
  }
});
