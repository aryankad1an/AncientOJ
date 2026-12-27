import { expect, it } from "vitest";
import { REEL, ROUND, SOLVED, reel } from "@/lib/reel";
import { widest } from "@/lib/reel/arrays";
import { HEIGHT, WIDTH, type Shape } from "@/lib/reel/shape";

const NAMES = Object.keys(REEL) as (keyof typeof REEL)[];

/** Every point a shape reaches, with the top of an arch in place of the one it bends to. */
const reach = ({ k, n }: Shape) => {
  if (k === "rect" || k === "box") return [[n[0], n[1]], [n[0] + n[2], n[1] + n[3]]];
  if (k === "line") return [[n[0], n[1]], [n[2], n[3]]];
  if (k === "curve") return [[n[0], n[1]], [n[2], (n[1] + n[3]) / 2], [n[4], n[5]]];
  if (k === "poly") return n.flatMap((v, i) => (i % 2 ? [] : [[v, n[i + 1]]]));
  return k === "text" ? [[n[0], n[1]]] : [[n[0] - n[2], n[1] - n[2]], [n[0] + n[2], n[1] + n[2]]];
};

it("draws each problem in the same shapes at every step, inside its frame, and no shape late for the next", () => {
  for (const name of NAMES) {
    const steps = REEL[name];
    const long = steps.reduce((sum, s) => sum + s.takes, 0);
    // long enough to follow, short enough to wait for
    expect(long, name).toBeGreaterThan(5);
    expect(long, name).toBeLessThan(11);
    for (const { takes, shapes } of steps) {
      expect(shapes.map((s) => `${s.k}${s.n.length}`), name).toEqual(steps[0].shapes.map((s) => `${s.k}${s.n.length}`));
      for (const s of shapes) {
        const inside = reach(s).every(([x, y]) => x >= 0 && y >= 0 && x <= WIDTH && y <= HEIGHT);
        expect(s.n.every(Number.isFinite) && inside, `${name}: ${s.k} ${s.n}`).toBe(true);
        if (takes && s.after) expect(takes - s.after, `${name}: ${s.k} waits too long`).toBeGreaterThan(0.2);
      }
    }
    // a step in which nothing is done looks like a fault
    for (let i = 1; i < steps.length; i++) expect(steps[i].shapes, `${name}: step ${i}`).not.toEqual(steps[i - 1].shapes);
  }
});

it("lights the right answer in each", () => {
  const lit = (name: keyof typeof REEL, k: Shape["k"]) => REEL[name].at(-1)!.shapes.filter((s) => s.k === k && s.hot === 1 && s.o >= 0.8);
  const words = (name: keyof typeof REEL) => REEL[name].at(-1)!.shapes.filter((s) => s.k === "text" && s.o === 1).map((s) => s.t).join(" ");

  expect(widest([2, 1, 5, 6, 4, 3, 2, 1]).map((r) => r.area)).toEqual([2, 8, 10, 6, 12, 12, 10, 8]);
  expect(words("histogram")).toBe("12");
  expect(lit("maze", "rect")).toHaveLength(23);
  expect(words("search")).toBe("26 26");
  // the roads kept, and that each costs what it is long
  const roads = lit("spanning", "line").map(({ n }) => Math.round(Math.hypot(n[0] - n[2], n[1] - n[3]) / 10));
  expect(roads.toSorted((a, b) => a - b)).toEqual([6, 7, 9, 10, 13, 14]);
  expect(words("water")).toBe("1 2 3 4 5 6 7 8 9 10");
  const queens = lit("queens", "poly").map(({ n }) => [n[6] / 46, n[7] / 46]);
  expect(queens).toHaveLength(4);
  queens.forEach(([x, y], i) => queens.slice(i + 1).forEach(([a, b]) => {
    const [across, down] = [Math.round(Math.abs(x - a)), Math.round(Math.abs(y - b))];
    expect(across && down && across !== down).toBeTruthy();
  }));
  expect(words("pair")).toBe("5 6 9 5 9 14");
  expect(lit("pair", "rect")).toHaveLength(4);
  expect(lit("hull", "dot")).toHaveLength(7);
  const bars = lit("sorting", "rect").toSorted((a, b) => a.n[0] - b.n[0]).map((s) => s.n[3]);
  expect(bars).toEqual(bars.toSorted((a, b) => a - b));
  expect(REEL.sorting.filter((s) => s.shapes.some((q) => q.hop === 26))).toHaveLength(5);
  expect(lit("brackets", "curve")).toHaveLength(4);
  expect(words("sieve")).toBe("2 3 5 7 11 13 17 19 23 29 31 37");
  expect(words("subarray")).toBe("6");
  expect(words("distinct")).toBe("C A D E B F 6");
  expect(words("increasing")).toBe("1 2 3 4 5");
  // the two it started from, and the root they meet at
  expect(lit("ancestor", "dot").map((s) => s.n[2])).toEqual([14, 8, 8]);
});

it("moves without a jump, words changing only unseen, and goes round again", () => {
  let was = reel(0);
  const seen = new Set<number>();
  for (let t = 1 / 60; t < ROUND + 1; t += 1 / 60) {
    const now = reel(t);
    seen.add(now.n);
    const plain = (f: typeof now) => Math.max(...f.shapes.map((s) => s.o));
    if (now.n !== was.n) expect(Math.max(plain(now), plain(was))).toBeLessThan(0.05);
    else now.shapes.forEach((s, i) => {
      const before = was.shapes[i];
      const what = `${NAMES[now.n]}: shape ${i} at ${t.toFixed(2)}`;
      if (Math.abs(s.o - before.o) > 0.3) expect.fail(`${what} blinks`);
      if (s.t !== before.t) expect(Math.min(s.o, before.o), what).toBeLessThan(0.2);
      if (Math.max(s.o, before.o) > 0.05 && s.n.some((v, k) => Math.abs(v - before.n[k]) > 28)) expect.fail(`${what} jumps`);
    });
    was = now;
  }
  expect(seen.size).toBe(15);
  // what is shown to somebody who asked for no motion: the first, solved and still there
  const still = reel(SOLVED);
  expect(still.n).toBe(0);
  still.shapes.forEach((s, i) => expect(s.o).toBeCloseTo(REEL.histogram.at(-1)!.shapes[i].o));
});
