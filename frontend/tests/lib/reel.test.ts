import { expect, it } from "vitest";
import { REEL, ROUND, SOLVED, reel } from "@/lib/reel";
import { tries } from "@/lib/reel/arrays";
import { HEIGHT, WIDTH } from "@/lib/reel/shape";

it("has fifteen problems, each drawn in the same shapes at every step and inside its frame", () => {
  expect(new Set(REEL.map((p) => p.title)).size).toBe(15);
  for (const { title, steps, pace } of REEL) {
    expect(steps.length, title).toBeGreaterThanOrEqual(4);
    // long enough to follow, short enough to wait for
    expect((steps.length - 1) * pace, title).toBeGreaterThan(3);
    expect((steps.length - 1) * pace, title).toBeLessThan(10);
    for (const { shapes, says } of steps) {
      expect(says, title).not.toBe("");
      expect(shapes.map((s) => `${s.k}${s.n.length}`), title).toEqual(steps[0].shapes.map((s) => `${s.k}${s.n.length}`));
      for (const { k, n } of shapes) {
        const [x, y] = k === "line" ? [Math.max(n[0], n[2]), Math.max(n[1], n[3])] : k === "rect" || k === "box" ? [n[0] + n[2], n[1] + n[3]] : n;
        expect(n.every(Number.isFinite) && Math.min(n[0], n[1]) >= 0 && x <= WIDTH && y <= HEIGHT, `${title}: ${k} ${n}`).toBe(true);
      }
    }
  }
});

it("comes to the right answer in each", () => {
  const ends = Object.fromEntries(REEL.map((p) => [p.title, p.steps[p.steps.length - 1].says]));
  expect(ends).toEqual({
    "Largest rectangle in a histogram": "nothing beats 12",
    "Shortest path in a maze": "the way back is the shortest: 22 steps",
    "Binary search": "26, found in 4 looks at 11 numbers",
    "Minimum spanning tree": "every town is joined for 23",
    "Trapping rain water": "10 in all",
    "Queens on a board": "four queens, all safe",
    "Pair with a given sum": "5 + 9 = 14",
    "Convex hull": "7 of the 12 points hold the band",
    "Sorting with the fewest swaps": "in order after 5 swaps",
    "Balanced brackets": "none is left waiting: balanced",
    "Sieve of primes": "what is left is prime: 12 of them",
    "Maximum subarray": "the best run adds up to 6",
    "Lowest common ancestor": "the first node above them both",
    "Longest run without a repeat": "CADEBF is the longest, with 6",
    "Longest increasing subsequence": "the longest climb has 5 points",
  });
  expect(tries([2, 1, 5, 6, 4, 3, 2, 1]).at(-1)).toEqual({ from: 2, to: 4, high: 4 });
});

it("moves without a jump, words changing only unseen, and goes round again", () => {
  let was = reel(0);
  const seen = new Set<number>();
  for (let t = 1 / 60; t < ROUND + 1; t += 1 / 60) {
    const now = reel(t);
    seen.add(now.n);
    expect(Math.abs(now.shown - was.shown)).toBeLessThan(0.12);
    if (now.n !== was.n) expect(Math.max(now.shown, was.shown)).toBeLessThan(0.02);
    else {
      if (now.says !== was.says) expect(Math.min(now.said, was.said)).toBeLessThan(0.2);
      now.shapes.forEach((s, i) => {
        const before = was.shapes[i];
        if (Math.abs(s.o - before.o) > 0.3) expect.fail(`${REEL[now.n].title}: shape ${i} blinks`);
        if (s.t !== before.t) expect(Math.min(s.o, before.o)).toBeLessThan(0.2);
        if (s.n.some((v, k) => Math.abs(v - before.n[k]) > 26)) expect.fail(`${REEL[now.n].title}: shape ${i} jumps`);
      });
    }
    was = now;
  }
  expect(seen.size).toBe(15);
  expect(reel(SOLVED)).toMatchObject({ n: 0, shown: 1, said: 1, says: "nothing beats 12" });
});
