/** Problems on grids, graphs, trees and points. */
import { box, dot, line, range, rect, text, type Problem, type Shape, type Step } from "./shape";

export const maze: Problem = (() => {
  const map = [
    "S...#.......",
    ".##.#.####..",
    ".#..#.#...#.",
    ".#.##.#.#.#.",
    ".#......#.#.",
    "...##.#.#..E",
  ];
  const [cols, rows, cell] = [map[0].length, map.length, 26];
  const cells = range(rows * cols).map((i) => ({ r: Math.floor(i / cols), c: i % cols }));
  const wall = cells.map(({ r, c }) => map[r][c] === "#");
  const from = map.join("").indexOf("S");
  const to = map.join("").indexOf("E");
  const far: number[] = cells.map(() => -1);
  const back: number[] = [];
  far[from] = 0;
  for (const q = [from]; q.length; ) {
    const i = q.shift()!;
    const { r, c } = cells[i];
    for (const [a, b] of [[r, c + 1], [r + 1, c], [r, c - 1], [r - 1, c]]) {
      const j = a * cols + b;
      if (a < 0 || b < 0 || a >= rows || b >= cols || wall[j] || far[j] >= 0) continue;
      far[j] = far[i] + 1;
      back[j] = i;
      q.push(j);
    }
  }
  const path = [to];
  while (path[0] !== from) path.unshift(back[path[0]]);
  const [left, top] = [(348 - cols * cell) / 2, 18];
  const at = (seen: number, done: boolean, says: string): Step => ({
    says,
    shapes: [
      ...cells.map(({ r, c }, i) => rect(left + c * cell + 1, top + r * cell + 1, cell - 2, cell - 2,
        wall[i] ? 0.5 : done && path.includes(i) ? 0.9 : far[i] <= seen ? 0.2 : 0.05, done && path.includes(i) ? 1 : 0)),
      ...[from, to].map((i) => dot(left + cells[i].c * cell + cell / 2, top + cells[i].r * cell + cell / 2, 5, 1, done ? 0 : 1)),
    ],
  });
  return {
    title: "Shortest path in a maze", asks: "Get from one corner to the other in the fewest steps.", pace: 0.3,
    steps: [
      ...range(far[to] + 1).map((d) => at(d, false, d ? `${d} ${d === 1 ? "step" : "steps"} away` : "spread out one step at a time")),
      at(far[to], true, `the way back is the shortest: ${far[to]} steps`),
    ],
  };
})();

export const spanning: Problem = (() => {
  const at = [[40, 60], [120, 24], [214, 34], [306, 70], [88, 146], [176, 104], [262, 154]];
  const edges = ([[0, 1, 4], [1, 2, 6], [2, 3, 5], [0, 4, 3], [1, 5, 2], [4, 5, 7], [2, 5, 1], [5, 6, 8], [3, 6, 9], [3, 5, 10]] as const)
    .toSorted((a, b) => a[2] - b[2]);
  const part = at.map((_, i) => i);
  const kept: (boolean | null)[] = edges.map(() => null);
  let total = 0;
  const draw = (now: number, done: boolean): Shape[] => [
    ...edges.map(([a, b], e) => line(at[a][0], at[a][1], at[b][0], at[b][1],
      kept[e] === null ? 0.25 : kept[e] ? 1 : 0.06, kept[e] || e === now ? 1 : 0, kept[e] ? 3.5 : 1.5)),
    ...edges.map(([a, b, w], e) => text((at[a][0] + at[b][0]) / 2 + 8, (at[a][1] + at[b][1]) / 2 - 5, w, kept[e] === false ? 0.15 : 0.85, 0, 11)),
    ...at.map(([x, y], i) => dot(x, y, 8, 1, done || part.filter((p) => p === part[i]).length > 1 ? 1 : 0)),
  ];
  const steps: Step[] = [{ shapes: draw(-1, false), says: "take the cheapest road first" }];
  edges.forEach(([a, b, w], e) => {
    if (kept.filter(Boolean).length === at.length - 1) return;
    kept[e] = part[a] !== part[b];
    if (kept[e]) {
      total += w;
      const [from, to] = [part[b], part[a]];
      part.forEach((p, i) => p === from && (part[i] = to));
    }
    steps.push({ shapes: draw(e, false), says: kept[e] ? `the road of ${w} joins two parts` : `the road of ${w} would only make a loop` });
  });
  edges.forEach((_, e) => (kept[e] ??= false));
  steps.push({ shapes: draw(-1, true), says: `every town is joined for ${total}` });
  return { title: "Minimum spanning tree", asks: "Join every town, for the least road in all.", pace: 0.85, steps };
})();

export const ancestor: Problem = (() => {
  const at = [[174, 22], [96, 66], [252, 66], [54, 112], [138, 112], [214, 112], [292, 112], [28, 160], [82, 160], [264, 160], [320, 160]];
  const up = [-1, 0, 0, 1, 1, 2, 2, 3, 3, 6, 6];
  const line2 = (i: number) => {
    const all = [i];
    while (up[all[all.length - 1]] >= 0) all.push(up[all[all.length - 1]]);
    return all;
  };
  const steps: Step[] = [];
  const push = (a: number, b: number, from: [number, number], met: boolean, says: string) => {
    // an edge has been climbed once the walker is above it
    const climbed = (i: number) => [[from[0], a], [from[1], b]].some(([s, now]) => line2(s).indexOf(i) >= 0 && line2(s).indexOf(i) < line2(s).indexOf(now));
    steps.push({
      says,
      shapes: [
        ...at.slice(1).map(([x, y], i) => line(x, y, at[up[i + 1]][0], at[up[i + 1]][1], climbed(i + 1) ? 1 : 0.28, climbed(i + 1) ? 1 : 0, climbed(i + 1) ? 3 : 1.5)),
        ...at.map(([x, y], i) => dot(x, y, met && i === a ? 13 : 8, from.includes(i) || (met && i === a) ? 1 : 0.45, from.includes(i) || (met && i === a) ? 1 : 0)),
        ...[a, b].map((i) => dot(at[i][0], at[i][1], 5, 1, 0)),
      ],
    });
  };
  const climb = (a: number, b: number) => {
    const from: [number, number] = [a, b];
    push(a, b, from, false, "two nodes, at different depths");
    while (line2(a).length !== line2(b).length) {
      if (line2(a).length > line2(b).length) a = up[a];
      else b = up[b];
      push(a, b, from, false, "bring the deeper one up level");
    }
    while (a !== b) {
      [a, b] = [up[a], up[b]];
      push(a, b, from, false, a === b ? "they meet" : "climb together");
    }
    push(a, b, from, true, "the first node above them both");
  };
  climb(8, 4);
  climb(7, 9);
  return { title: "Lowest common ancestor", asks: "Find the nearest node that is above both.", pace: 0.8, steps };
})();

export const queens: Problem = (() => {
  const n = 4;
  const cell = 40;
  const [left, top] = [(348 - n * cell) / 2, 16];
  const steps: Step[] = [];
  const cols: number[] = [];
  const last = range(n).map(() => 0);
  const safe = (r: number, c: number) => cols.slice(0, r).every((k, i) => k !== c && Math.abs(k - c) !== r - i);
  const push = (says: string, done = false) => {
    cols.forEach((c, r) => (last[r] = c));
    steps.push({
      says,
      shapes: [
        ...range(n * n).map((i) => {
          const [r, c] = [Math.floor(i / n), i % n];
          const hit = r >= cols.length && !safe(cols.length, c) && r === cols.length;
          return rect(left + c * cell, top + r * cell, cell, cell, hit ? 0.35 : (r + c) % 2 ? 0.16 : 0.05, hit ? 1 : 0);
        }),
        box(left, top, n * cell, n * cell, 0.5),
        // each row has a queen of its own, out of sight until she is put down
        ...range(n).map((r) => dot(left + last[r] * cell + cell / 2, top + r * cell + cell / 2, r < cols.length ? 12 : 4, r < cols.length ? 1 : 0, done ? 1 : 0)),
      ],
    });
  };
  push("one queen in each row, none in another’s way");
  const put = (r: number): boolean => {
    if (r === n) return true;
    for (let c = 0; c < n; c++) {
      if (!safe(r, c)) continue;
      cols.push(c);
      push(`row ${r + 1}: a safe square`);
      if (put(r + 1)) return true;
      cols.pop();
      push(`row ${r + 2} has none: take the queen of row ${r + 1} back`);
    }
    return false;
  };
  put(0);
  push("four queens, all safe", true);
  return { title: "Queens on a board", asks: "Place four queens so that no two attack each other.", pace: 0.68, steps };
})();

export const hull: Problem = (() => {
  const p = [[40, 120], [74, 44], [110, 96], [146, 150], [150, 70], [186, 26], [204, 112], [236, 80], [262, 156], [286, 50], [314, 108], [96, 166]];
  const turn = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const ring = [0];
  for (;;) {
    const from = ring[ring.length - 1];
    const next = range(p.length).filter((i) => i !== from).reduce((best, i) => (turn(p[from], p[best], p[i]) < 0 ? i : best));
    if (next === ring[0]) break;
    ring.push(next);
  }
  const at = (n: number, done: boolean, says: string): Step => ({
    says,
    shapes: [
      ...ring.map((i, e) => {
        const [a, b] = [p[i], p[ring[(e + 1) % ring.length]]];
        return line(a[0], a[1], e < n ? b[0] : a[0], e < n ? b[1] : a[1], e < n ? 1 : 0, 1, done ? 3 : 2);
      }),
      ...p.map(([x, y], i) => dot(x, y, done && ring.includes(i) ? 7 : 5, done && !ring.includes(i) ? 0.35 : 0.9, ring.indexOf(i) >= 0 && ring.indexOf(i) <= n ? 1 : 0)),
    ],
  });
  return {
    title: "Convex hull", asks: "Stretch a rubber band round all the points.", pace: 0.8,
    steps: [
      at(0, false, "start from the point furthest left"),
      ...ring.map((_, e) => at(e + 1, false, e === ring.length - 1 ? "back where it began" : "turn as far out as you can")),
      at(ring.length, true, `${ring.length} of the ${p.length} points hold the band`),
    ],
  };
})();

export const sieve: Problem = (() => {
  const all = range(39).map((i) => i + 2);
  const at = (upTo: number[], now: number, done: boolean, says: string): Step => ({
    says,
    shapes: all.flatMap((v) => {
      const [c, r] = [(v - 1) % 10, Math.floor((v - 1) / 10)];
      const [x, y] = [24 + c * 30, 22 + r * 38];
      const out = upTo.some((q) => v > q && v % q === 0);
      const falls = now > 0 && v > now && v % now === 0 && !upTo.slice(0, -1).some((q) => v > q && v % q === 0);
      return [
        rect(x, y, 28, 32, v === now ? 0.9 : done && !out ? 0.75 : falls ? 0.3 : out ? 0.03 : 0.16, v === now || (done && !out) || falls ? 1 : 0),
        text(x + 14, y + 21, v, out ? 0.22 : 1, 0, 12),
      ];
    }),
  });
  const primes = [2, 3, 5];
  return {
    title: "Sieve of primes", asks: "Find every prime number up to 40.", pace: 1.25,
    steps: [
      at([], 0, false, "write them all down"),
      ...primes.map((q, i) => at(primes.slice(0, i + 1), q, false, `${q} is prime: cross out its multiples`)),
      at(primes, 0, true, `what is left is prime: ${all.filter((v) => !primes.some((q) => v > q && v % q === 0)).length} of them`),
    ],
  };
})();
