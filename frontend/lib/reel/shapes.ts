/** Problems on grids, graphs, trees and points. */
import { WIDTH, box, dot, line, poly, range, rect, ring, text, type Shape, type Step } from "./shape";

/** The shortest way through: every open square learns how far it is, and the way back counts down. */
export const maze: Step[] = (() => {
  const map = [
    "S...#.......",
    ".##.#.####..",
    ".#..#.#...#.",
    ".#.##.#.#.#.",
    ".#......#.#.",
    "...##.#.#..E",
  ];
  const [cols, rows, cell] = [map[0].length, map.length, 28];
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
  const [left, top] = [(WIDTH - cols * cell) / 2, 20];
  const at = (takes: number, seen: boolean, done = false): Step => ({
    takes,
    shapes: cells.flatMap(({ r, c }, i) => {
      const [x, y] = [left + c * cell, top + r * cell];
      if (wall[i]) return [rect(x + 1, y + 1, cell - 2, cell - 2, 0.55)];
      const way = done && path.includes(i);
      const how = done ? { after: way ? (far[to] - far[i]) * 0.08 : 0, hop: way ? 4 : 0 } : { after: far[i] * 0.14, glow: 1, show: 0.6 };
      return [
        { ...rect(x + 1, y + 1, cell - 2, cell - 2, way ? 0.85 : seen ? 0.14 : 0.05, way ? 1 : 0), ...how },
        { ...text(x + cell / 2, y + cell / 2 + 4, far[i], way ? 1 : seen ? 0.55 : 0, 0, 11), after: how.after, hop: how.hop ?? 0 },
        ...(i === from || i === to ? [{ ...box(x + 2, y + 2, cell - 4, cell - 4, 1, 1), after: how.after, hop: how.hop ?? 0 }] : []),
      ];
    }),
  });
  return [at(0, false), at(Math.max(...far) * 0.14 + 0.7, true), at(far[to] * 0.08 + 0.7, true, true)];
})();

/** The least road that joins every town: the shortest first, unless it only makes a loop. */
export const spanning: Step[] = (() => {
  const at = [[36, 71], [118, 45], [199, 57], [324, 58], [70, 165], [163, 104], [282, 188]];
  // a road costs what it is long, so the cheapest can be seen to be
  const edges = [[0, 1], [1, 2], [2, 3], [0, 4], [1, 5], [4, 5], [2, 5], [5, 6], [3, 6], [3, 5]]
    .map(([a, b]) => ({ a, b, long: Math.round(Math.hypot(at[a][0] - at[b][0], at[a][1] - at[b][1]) / 10) }))
    .toSorted((e, f) => e.long - f.long);
  const part = at.map((_, i) => i);
  const kept: (boolean | null)[] = edges.map(() => null);
  const joined = (i: number) => part.filter((p) => p === part[i]).length > 1;
  const draw = (takes: number, now = -1, done = false): Step => ({
    takes,
    shapes: [
      ...edges.map(({ a, b }, e) => line(at[a][0], at[a][1], at[b][0], at[b][1], kept[e] === false && e !== now ? 0.06 : 0.25)),
      // the road being tried is drawn along it, and drawn back if it is refused
      ...edges.map(({ a, b }, e): Shape => {
        const end = kept[e] || e === now ? b : a;
        return line(at[a][0], at[a][1], at[end][0], at[end][1], kept[e] || e === now ? 1 : 0, kept[e] ? 1 : 0, 4);
      }),
      ...edges.map(({ a, b, long }, e) => {
        // beside the middle of its road, on the upper side
        const [dx, dy] = [at[b][0] - at[a][0], at[b][1] - at[a][1]];
        const side = (dx > 0 ? 1 : -1) * 11 / Math.hypot(dx, dy);
        return text((at[a][0] + at[b][0]) / 2 + dy * side, (at[a][1] + at[b][1]) / 2 - dx * side + 4, long, kept[e] === false && e !== now ? 0.12 : e === now ? 1 : 0.7, 0, 12);
      }),
      ...at.map(([x, y], i) => ({
        ...dot(x, y, done ? 12 : 9, 1, joined(i) ? 1 : 0),
        after: done ? (x / WIDTH) * 0.6 : now >= 0 && kept[now] ? 0.2 : 0,
      })),
    ],
  });
  const steps = [draw(0)];
  for (const [e, { a, b }] of edges.entries()) {
    if (kept.filter(Boolean).length === at.length - 1) break;
    kept[e] = part[a] !== part[b];
    const [old, now] = [part[b], part[a]];
    part.forEach((p, i) => p === old && (part[i] = now));
    steps.push(draw(0.8, e));
    if (!kept[e]) steps.push(draw(0.55));
  }
  edges.forEach((_, e) => (kept[e] ??= false));
  return [...steps, draw(1.2, -1, true)];
})();

/** The nearest node above two others: both climb, the deeper one first, until they meet. */
export const ancestor: Step[] = (() => {
  const at = [[174, 24], [96, 78], [252, 78], [54, 134], [138, 134], [214, 134], [292, 134], [28, 190], [82, 190], [264, 190], [320, 190]];
  const up = [-1, 0, 0, 1, 1, 2, 2, 3, 3, 6, 6];
  const above = (i: number): number[] => (i < 0 ? [] : [i, ...above(up[i])]);
  const draw = (takes: number, from: number[], now: number[], look: "gone" | "here" | "met" = "here"): Step => {
    const met = look === "met";
    return {
      takes,
      shapes: [
        ...at.slice(1).map(([x, y], i) => line(x, y, at[up[i + 1]][0], at[up[i + 1]][1], 0.28)),
        // the way each has climbed, drawn as it goes
        ...at.slice(1).map(([x, y], j) => {
          const i = j + 1;
          const climbed = look !== "gone" && from.some((s, w) => above(s).includes(i) && !above(now[w]).includes(i));
          const end = climbed ? at[up[i]] : [x, y];
          return line(x, y, end[0], end[1], climbed ? 1 : 0, 1, 3.5);
        }),
        ...at.map(([x, y], i) => {
          const on = look !== "gone" && (from.includes(i) || (met && i === now[0]));
          return dot(x, y, met && i === now[0] ? 14 : 8, on ? 1 : 0.4, on ? 1 : 0);
        }),
        ...now.map((i) => dot(at[i][0], at[i][1], look === "here" ? 5 : 0, look === "here" ? 1 : 0)),
        { ...ring(at[now[0]][0], at[now[0]][1], met ? 24 : 4), show: met ? 0.9 : 0 },
      ],
    };
  };
  const climb = (from: number[]) => {
    let now = from;
    const steps = [draw(0.05, from, from, "gone"), draw(0.6, from, from)];
    while (now[0] !== now[1]) {
      const deep = now.map((i) => above(i).length);
      now = now.map((i, w) => (deep[w] >= deep[1 - w] ? up[i] : i));
      steps.push(draw(0.75, from, now));
    }
    return [...steps, draw(0.9, from, now, "met")];
  };
  const first = climb([8, 4]);
  return [...first, draw(0.5, [8, 4], [1, 1], "gone"), ...climb([7, 9])];
})();

/** A queen for each row, out of the others' way: when a row has no free square, the last one is taken back. */
export const queens: Step[] = (() => {
  const [n, cell, top] = [4, 46, 14];
  const left = (WIDTH - n * cell) / 2;
  const crown = (x: number, y: number) => [[-12, 11], [-15, -7], [-6, 1], [0, -12], [6, 1], [15, -7], [12, 11]].map(([a, b]) => [x + a, y + b]);
  const cols: number[] = [];
  const steps: Step[] = [];
  const hit = (r: number, c: number) => cols.some((k, i) => i < r && (k === c || Math.abs(k - c) === r - i));
  const squares = range(n * n).map((i) => [Math.floor(i / n), i % n]);
  const push = (takes: number, how: "" | "stuck" | "done" = "") => steps.push({
    takes,
    shapes: [
      ...squares.map(([r, c]) => rect(left + c * cell, top + r * cell, cell, cell, (r + c) % 2 ? 0.16 : 0.05)),
      // the squares the queens so far can reach, plainest in the row that is next
      ...squares.map(([r, c]) => ({
        ...rect(left + c * cell, top + r * cell, cell, cell, r >= cols.length && hit(r, c) ? (r === cols.length ? 0.5 : 0.18) : 0, 1),
        show: how === "stuck" && r === cols.length ? 0.5 : 0, after: how ? 0 : 0.15,
      })),
      box(left, top, n * cell, n * cell, 0.5),
      ...squares.map(([r, c]) => {
        const here = cols[r] === c;
        return { ...poly(crown(left + (c + 0.5) * cell, top + (r + 0.5) * cell - (here ? 0 : 18)), here ? 1 : 0, how === "done" ? 1 : 0), hop: how === "done" && here ? 8 : 0, after: how === "done" ? r * 0.12 : 0 };
      }),
    ],
  });
  push(0);
  const put = (r: number): boolean => {
    if (r === n) return true;
    if (range(n).every((c) => hit(r, c))) push(0.5, "stuck");
    for (const c of range(n)) {
      if (hit(r, c)) continue;
      cols.push(c);
      push(0.65);
      if (put(r + 1)) return true;
      cols.pop();
      push(0.55);
    }
    return false;
  };
  put(0);
  push(1.1, "done");
  return steps;
})();

/** A band round all the points: from each one on it, the line that leaves every other on one side. */
export const hull: Step[] = (() => {
  const p = [[34, 130], [72, 44], [110, 100], [146, 162], [150, 72], [188, 22], [206, 118], [240, 84], [268, 176], [292, 50], [322, 116], [94, 184]];
  const turn = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const band = [0];
  for (;;) {
    const from = band[band.length - 1];
    const next = range(p.length).filter((i) => i !== from).reduce((best, i) => (turn(p[from], p[best], p[i]) < 0 ? i : best));
    if (next === band[0]) break;
    band.push(next);
  }
  const at = (takes: number, n: number, done = false): Step => {
    const here = p[band[n % band.length]];
    return {
      takes,
      shapes: [
        poly(band.map((i) => p[i]), done ? 0.16 : 0, 1),
        // a line to every point, all of them turning on the one it has got to
        ...p.map(([x, y]) => line(here[0], here[1], x, y, done || !takes ? 0 : 0.16, 0, 1)),
        ...band.map((i, e) => {
          const [a, b] = [p[i], p[band[(e + 1) % band.length]]];
          const end = e < n ? b : a;
          return line(a[0], a[1], end[0], end[1], e < n ? 1 : 0, 1, 3);
        }),
        ...p.map(([x, y], i) => {
          const held = band.includes(i);
          return {
            ...dot(x, y, held && done ? 9 : 5.5, done && !held ? 0.35 : 0.9, held && band.indexOf(i) <= n && takes ? 1 : 0),
            after: held && done ? band.indexOf(i) * 0.08 : 0,
          };
        }),
      ],
    };
  };
  return [at(0, 0), at(0.6, 0), ...band.map((_, e) => at(0.8, e + 1)), at(1.2, band.length, true)];
})();

/** The primes up to 40: each one found strikes out its multiples, one after another. */
export const sieve: Step[] = (() => {
  const all = range(39).map((i) => i + 2);
  const at = (takes: number, found: number[], done = false): Step => {
    const now = found[found.length - 1];
    const out = (v: number) => found.some((q) => v > q && v % q === 0);
    const primes = all.filter((v) => !out(v));
    return {
      takes,
      shapes: all.flatMap((v) => {
        const [x, y] = [15.5 + ((v - 1) % 10) * 32, 10 + Math.floor((v - 1) / 10) * 48];
        const prime = found.includes(v) || (done && !out(v));
        const struck = !done && v > now && v % now === 0;
        const how = struck ? { after: 0.25 + (v / now - 2) * 0.07, glow: 1, show: 0.6, hop: 7 } : done && prime ? { after: primes.indexOf(v) * 0.07, hop: 7 } : {};
        return [
          { ...rect(x, y, 29, 42, prime ? 0.85 : out(v) ? 0.04 : 0.18, prime ? 1 : 0), ...how },
          { ...text(x + 14.5, y + 26, v, out(v) ? 0.2 : 1, 0, 14), after: how.after ?? 0, hop: how.hop ?? 0 },
        ];
      }),
    };
  };
  // past the last of these, a number with a divisor has been struck out by it
  const enough = [2, 3, 5];
  return [at(0, []), ...enough.map((q, i) => at(1 + (40 / q - 2) * 0.07, enough.slice(0, i + 1))), at(1.5, enough, true)];
})();
