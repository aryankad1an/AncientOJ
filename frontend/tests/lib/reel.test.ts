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

  expect(widest([2, 1, 5, 6, 2, 3]).map((r) => r.area)).toEqual([2, 6, 10, 6, 8, 3]);
  expect(words("histogram")).toBe("1 2 3 4 5 6 7 8 9 10");
  expect(lit("histogram", "rect").map((s) => s.n.slice(2))).toEqual([[108, 150]]);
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

it("keeps what is joined together: a road on its towns, a number in its box", () => {
  /** Where a shape can be joined to another. */
  const ends = (s: Shape) => (s.k === "rect" || s.k === "box" ? [...reach(s), [s.n[0] + s.n[2] / 2, s.n[1] + s.n[3] / 2]]
    : s.k === "line" || s.k === "poly" ? reach(s) : s.k === "curve" ? [reach(s)[0], reach(s)[2]] : [[s.n[0], s.n[1]]]);
  const apart = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1]];
  let [from, was] = [0, -1];
  const starts: number[] = [];
  for (; from < ROUND; from += 1 / 60) if (reel(from).n !== was) starts[(was = reel(from).n)] = from;
  NAMES.forEach((name, n) => {
    const steps = REEL[name];
    const until = starts[n + 1] ?? ROUND;
    const work = steps.reduce((sum, s) => sum + s.takes, 0);
    // coming in, each step, and going
    const begins = steps.reduce<number[]>((at, s) => [...at, at[at.length - 1] + s.takes], [starts[n] + 0.7]).slice(1);
    const spans = [[0, 0, starts[n], begins[0]], ...steps.slice(1).map((_, i) => [i, i + 1, begins[i], begins[i + 1]]), [steps.length - 1, steps.length - 1, begins[0] + work, until]];
    for (const [a, b, start, stop] of spans) {
      const [before, after] = [steps[a].shapes, steps[b].shapes];
      const [A, B] = [before.map(ends), after.map(ends)];
      const seen = before.map((s, i) => Math.max(s.o, after[i].o) >= 0.05);
      const joints = A.flatMap((one, i) => A.slice(i + 1).flatMap((two, d) => {
        const j = i + 1 + d;
        if (!seen[i] || !seen[j]) return [];
        return one.flatMap((p, x) => two.flatMap((q, y) => {
          const [was, is] = [apart(p, q), apart(B[i][x], B[j][y])];
          return Math.hypot(...was) < 8 && Math.hypot(was[0] - is[0], was[1] - is[1]) < 0.6 ? [{ i, j, x, y, was }] : [];
        }));
      }));
      for (let t = start + 0.05; t < stop; t += 0.1) {
        const { n: now, shapes } = reel(t);
        if (now !== n) continue;
        const at = shapes.map(ends);
        for (const { i, j, x, y, was } of joints) {
          if (Math.min(shapes[i].o, shapes[j].o) < 0.06) continue;
          const is = apart(at[i][x], at[j][y]);
          if (Math.hypot(is[0] - was[0], is[1] - was[1]) > 1) expect.fail(`${name} at ${t.toFixed(2)}: ${shapes[i].k} ${i} comes away from ${shapes[j].k} ${j}`);
        }
      }
    }
  });
});

it("moves without a jump, words changing only unseen, and goes round again", () => {
  let was = reel(0);
  const seen = new Set<number>();
  for (let t = 1 / 60; t < ROUND + 1; t += 1 / 60) {
    const now = reel(t);
    seen.add(now.n);
    const plain = (f: typeof now) => Math.max(...f.shapes.map((s) => s.o));
    if (now.n !== was.n) expect(Math.max(plain(now), plain(was))).toBeLessThan(0.1);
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
