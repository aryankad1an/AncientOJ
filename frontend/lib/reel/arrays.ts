/** Problems on a row of numbers or letters. */
import { FLOOR, WIDTH, across, arch, box, dot, line, range, rect, ring, text, type Step } from "./shape";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** The widest rectangle as high as each bar. */
export const widest = (heights: number[]) => heights.map((high, i) => {
  let [from, to] = [i, i];
  while (from > 0 && heights[from - 1] >= high) from--;
  while (to < heights.length - 1 && heights[to + 1] >= high) to++;
  return { from, to, high, area: (to - from + 1) * high };
});

/**
 * The largest rectangle under the bars. An outline goes up each bar and out to
 * both sides until a lower one stops it; the best so far is filled in, and at
 * the end what it holds is counted.
 */
export const histogram: Step[] = (() => {
  const h = [2, 1, 5, 6, 2, 3];
  const [w, unit] = [54, 30];
  const x = (i: number) => across(i, h.length, w, 0);
  const all = widest(h);
  const top = all.reduce((a, b) => (b.area > a.area ? b : a));
  const units = range(top.high).flatMap((k) => range(top.to - top.from + 1).map((c) => ({ i: top.from + c, k })));
  /** `now` is the bar being tried, `wide` once it is stretched, `best` the one filled in, and `fresh` a first look at a bar. */
  const at = (takes: number, now: number, wide: boolean, best: number, { fresh = false, done = false } = {}): Step => ({
    takes,
    shapes: [
      ...h.map((v, i) => {
        const stops = !done && wide && now >= 0 && (i === all[now].from - 1 || i === all[now].to + 1);
        return { ...rect(x(i), FLOOR - v * unit, w, v * unit, stops ? 0.45 : 0.18), after: fresh ? 0.3 : 0 };
      }),
      ...all.map(({ from, to, high }, i) => rect(x(from), FLOOR - high * unit, (to - from + 1) * w, high * unit, i === best ? 1 : 0, 1)),
      line(x(0) - 8, FLOOR, x(h.length - 1) + w + 8, FLOOR, 0.6),
      // every bar has an outline of its own, so that none is dragged across the drawing
      ...all.flatMap(({ from, to, high, area }, i) => {
        const full = i < now || (i === now && wide);
        const [left, right] = full ? [x(from), x(to) + w] : [x(i), x(i) + w];
        const [on, how] = [i === now && !done ? 1 : 0, { after: i === now && fresh ? 0.3 : 0 }];
        return [
          { ...box(left, FLOOR - high * unit, right - left, high * unit, on), ...how },
          { ...text((left + right) / 2, FLOOR - (high * unit) / 2 + 6, full ? area : high, on, 0, 18), ...how },
        ];
      }),
      ...units.flatMap(({ i, k }, c) => {
        const how = { after: done ? 0.2 + c * 0.09 : 0 };
        const y = FLOOR - (k + 1) * unit;
        return [{ ...box(x(i) + 3, y + 3, w - 6, unit - 6, done ? 0.55 : 0), ...how }, { ...text(x(i) + w / 2, y + unit / 2 + 5, c + 1, done ? 1 : 0, 0, 14), ...how }];
      }),
    ],
  });
  let best = -1;
  const steps = [at(0, -1, false, best)];
  for (const [i, r] of all.entries()) {
    const alone = r.from === r.to;
    if (!alone) steps.push(at(0.65, i, false, best, { fresh: true }));
    steps.push(at(0.75, i, true, best, { fresh: alone }));
    if (r.area > (all[best]?.area ?? 0)) steps.push(at(0.45, i, true, (best = i)));
  }
  return [...steps, at(1.8, h.length, true, best, { done: true })];
})();

/** Binary search: the bars are in order, and the one looked at is short of the line or past it. */
export const search: Step[] = (() => {
  const a = [2, 5, 7, 11, 14, 18, 21, 26, 30, 35, 41];
  const want = 26;
  const [w, gap, unit, floor] = [24, 5, 3.7, 178];
  const x = (i: number) => across(i, a.length, w, gap);
  const level = floor - want * unit;
  const at = (takes: number, lo: number, hi: number, mid: number, found = false): Step => ({
    takes,
    shapes: [
      line(4, floor, WIDTH - 4, floor, 0.4),
      ...a.flatMap((v, i) => {
        const left = i >= lo && i <= hi;
        const high = left ? v * unit : 4;
        // what is ruled out goes down one after another, from the one looked at
        const after = left ? 0 : Math.abs(i - mid) * 0.05;
        return [
          { ...rect(x(i), floor - high, w, high, left ? (i === mid ? 0.8 : 0.22) : 0.1, found && i === mid ? 1 : 0), after },
          { ...text(x(i) + w / 2, floor + 17, v, left ? (i === mid ? 1 : 0.75) : 0.2, 0, 11), after },
        ];
      }),
      line(4, level, WIDTH - 4, level, 0.9, 1),
      text(14, level - 7, want, 1, 1, 14),
      { ...ring(x(a.indexOf(want)) + w / 2, level, found ? 34 : 4), show: found ? 0.8 : 0 },
    ],
  });
  let [lo, hi] = [0, a.length - 1];
  const steps = [at(0, lo, hi, -1)];
  for (;;) {
    const mid = (lo + hi) >> 1;
    steps.push(at(0.7, lo, hi, mid));
    if (a[mid] === want) return [...steps, at(0.9, mid, mid, mid, true)];
    if (a[mid] < want) lo = mid + 1;
    else hi = mid - 1;
    steps.push(at(0.95, lo, hi, mid));
  }
})();

/** Sorting with the fewest swaps: two bars at a time, one jumping over the other. */
export const sorting: Step[] = (() => {
  const start = [5, 2, 7, 1, 6, 3, 4];
  const [w, gap, unit] = [36, 9, 22];
  const x = (i: number) => across(i, start.length, w, gap);
  const at = (takes: number, order: number[], pair: number[], swap = false, done = false): Step => ({
    takes,
    // a bar goes by its height, so it is seen to travel
    shapes: start.flatMap((v) => {
      const i = order.indexOf(v);
      const on = pair.includes(v) || done;
      const how = { hop: swap && v === pair[1] ? 26 : 0, after: done ? i * 0.07 : 0 };
      return [
        { ...rect(x(i), FLOOR - v * unit, w, v * unit, on ? 0.9 : i === v - 1 ? 0.45 : 0.18, on ? 1 : 0), solid: true, ...how },
        { ...text(x(i) + w / 2, FLOOR - 7, v, 1, 0, 12), ...how },
      ];
    }),
  });
  const now = [...start];
  const steps = [at(0, now, [])];
  for (let i = 0; i < now.length; i++) {
    const j = now.indexOf(i + 1);
    if (j === i) continue;
    const pair = [now[i], now[j]];
    steps.push(at(0.4, now, pair));
    [now[i], now[j]] = [now[j], now[i]];
    steps.push(at(0.75, now, pair, true));
  }
  return [...steps, at(1.1, now, [], false, true)];
})();

/** Two numbers with a given sum: laid end to end they run past the mark, or fall short of it. */
export const pair: Step[] = (() => {
  const a = [1, 3, 5, 6, 9, 12, 14];
  const want = 14;
  const [w, gap, y, unit, left, rail] = [36, 8, 22, 20, 24, 126];
  const x = (i: number) => across(i, a.length, w, gap);
  const mark = left + want * unit;
  const at = (takes: number, l: number, r: number, seen = 1, found = false, first = false): Step => ({
    takes,
    shapes: [
      ...a.flatMap((v, i) => {
        const [out, on] = [i < l || i > r, seen && (i === l || i === r)];
        return [
          rect(x(i), y, w, w, out ? 0.05 : on ? (found ? 0.85 : 0.4) : 0.16, found && on ? 1 : 0),
          text(x(i) + w / 2, y + 23, v, out ? 0.2 : 1, 0, 14),
        ];
      }),
      ...[l, r].map((i, k) => {
        // each comes down from its place in the row
        const rest = left + (k ? a[l] * unit : 0);
        const long = a[i] * unit - 2;
        const [from, wide, top] = seen ? [rest, long, rail] : [x(i), w, y];
        return [
          // and is tied to it once it is there
          { ...line(x(i) + w / 2, y + w + 4, rest + long / 2, rail - 4, 0.45 * seen, found ? 1 : 0), after: first ? 0.45 : 0 },
          rect(from, top, wide, 36, seen * (found ? 0.85 : k ? 0.35 : 0.6), found ? 1 : 0),
          text(from + wide / 2, top + 23, a[i], seen, 0, 14),
        ];
      }).flat(),
      line(mark, rail - 14, mark, rail + 50, 1, 1, 2),
      text(mark, rail + 66, want, 1, 1, 15),
      { ...ring(mark, rail + 18, found ? 40 : 4), show: found ? 0.8 : 0 },
    ],
  });
  let [l, r] = [0, a.length - 1];
  const steps = [at(0, l, r, 0), at(1.1, l, r, 1, false, true)];
  while (a[l] + a[r] !== want) {
    if (a[l] + a[r] > want) r--;
    else l++;
    steps.push(at(1.05, l, r));
  }
  return [...steps, at(0.9, l, r, 1, true)];
})();

/** The run with the largest sum: a frame grows, starts again once it is below nothing, and the best is underlined. */
export const subarray: Step[] = (() => {
  const a = [-2, 3, -1, 4, -6, 2, 1, -3];
  const [w, gap, unit, mid] = [32, 8, 13, 96];
  const x = (i: number) => across(i, a.length, w, gap);
  const at = (takes: number, from: number, to: number, best: number[], done = false): Step => {
    const [left, wide] = [x(from) - 4, x(to) + w - x(from) + 8];
    return {
      takes,
      shapes: [
        ...a.map((v, i) => {
          const on = i >= from && i <= to && takes > 0;
          return rect(x(i), v > 0 ? mid - v * unit : mid, w, Math.abs(v) * unit, done && on ? 0.85 : on ? 0.5 : 0.16, done && on ? 1 : 0);
        }),
        line(x(0) - 6, mid, x(a.length - 1) + w + 6, mid, 0.5),
        box(left, 28, wide, 152, takes ? 0.9 : 0, done ? 1 : 0),
        text(left + wide / 2, 19, sum(a.slice(from, to + 1)), takes ? 1 : 0, done ? 1 : 0, done ? 20 : 15),
        line(x(best[0]), 192, x(best[1]) + w, 192, takes ? 1 : 0, 1, 4),
      ],
    };
  };
  let from = 0;
  let best = [0, 0, -Infinity];
  const steps = a.map((_, i) => {
    if (sum(a.slice(from, i)) < 0) from = i;
    const now = sum(a.slice(from, i + 1));
    if (now > best[2]) best = [from, i, now];
    return at(0.85, from, i, best);
  });
  return [at(0, 0, 0, [0, 0]), ...steps, at(1, best[0], best[1], best, true)];
})();

/** The longest run of different letters: a letter met again is tied to the first, and the run lets that one go. */
export const distinct: Step[] = (() => {
  const s = [..."ABCADEBF"];
  const [w, gap, y] = [34, 6, 82];
  const x = (i: number) => across(i, s.length, w, gap);
  const twice = s.map((c, i) => s.lastIndexOf(c, i - 1)).map((was, i) => (i ? was : -1));
  const at = (takes: number, l: number, r: number, best: number[], clash = -1, done = false): Step => ({
    takes,
    shapes: [
      ...s.flatMap((c, i) => {
        const on = i >= l && i <= r && takes > 0;
        const hit = clash >= 0 && (i === clash || i === twice[clash]);
        return [
          rect(x(i), y, w, w, hit || (done && on) ? 0.85 : on ? 0.3 : 0.07, hit || (done && on) ? 1 : 0),
          text(x(i) + w / 2, y + 23, c, on ? 1 : 0.35, 0, 16),
        ];
      }),
      ...twice.flatMap((was, i) => (was < 0 ? [] : [arch(x(was) + w / 2, x(i) + w / 2, y - 8, i === clash ? 9 * (i - was) : 0, i === clash ? 1 : 0, 1)])),
      box(x(l) - 4, y - 5, x(r) + w - x(l) + 8, w + 10, takes ? 1 : 0, done ? 1 : 0),
      text((x(l) + x(r) + w) / 2, y + w + 32, r - l + 1, takes ? 1 : 0, done ? 1 : 0, done ? 24 : 16),
      line(x(best[0]), y + w + 48, x(best[1]) + w, y + w + 48, takes ? 1 : 0, 1, 4),
    ],
  });
  let l = 0;
  let best = [0, 0];
  const steps = [at(0, 0, 0, best)];
  s.forEach((_, r) => {
    if (twice[r] >= l) {
      steps.push(at(0.75, l, r, best, r));
      l = twice[r] + 1;
    }
    if (r - l > best[1] - best[0]) best = [l, r];
    steps.push(at(0.65, l, r, best));
  });
  return [...steps, at(1, best[0], best[1], best, -1, true)];
})();

/** The longest climb: each point tries all the lower ones before it, and goes on from the best. */
export const increasing: Step[] = (() => {
  const a = [3, 1, 4, 2, 6, 5, 8, 7, 9];
  const len: number[] = [];
  const back: number[] = [];
  a.forEach((v, i) => {
    const j = range(i).filter((k) => a[k] < v).reduce((b, k) => (b < 0 || len[k] > len[b] ? k : b), -1);
    back.push(j);
    len.push(j < 0 ? 1 : len[j] + 1);
  });
  const chain: number[] = [];
  for (let i = len.indexOf(Math.max(...len)); i >= 0; i = back[i]) chain.unshift(i);
  const tried = a.flatMap((v, i) => range(i).filter((k) => a[k] < v).map((k) => [k, i]));
  const x = (i: number) => 26 + i * 37;
  const y = (i: number) => FLOOR - a[i] * 18;
  const at = (takes: number, seen: number, done = false): Step => ({
    takes,
    shapes: [
      line(10, FLOOR, WIDTH - 10, FLOOR, 0.4),
      ...a.map((_, i) => line(x(i), FLOOR, x(i), y(i), 0.12)),
      ...tried.map(([k, i]) => {
        const [met, kept, won] = [i <= seen, back[i] === k, done && back[i] === k && chain.includes(i)];
        return {
          ...line(x(k), y(k), met ? x(i) : x(k), met ? y(i) : y(k), !met || !kept ? 0 : won ? 1 : done ? 0.1 : 0.45, won ? 1 : 0, won ? 3.5 : 1.5),
          show: i === seen && !done ? 0.5 : 0, after: won ? chain.indexOf(i) * 0.14 : 0,
        };
      }),
      ...a.map((_, i) => {
        const won = done && chain.includes(i);
        return { ...dot(x(i), y(i), won ? 8 : i === seen && !done ? 7 : 5, won || (i <= seen && !done) ? 1 : 0.3, won || (i === seen && !done) ? 1 : 0), after: won ? chain.indexOf(i) * 0.14 : 0 };
      }),
      ...a.map((_, i) => text(x(i), y(i) - 13, len[i], i > seen || (done && !chain.includes(i)) ? 0 : 1, 0, 12)),
    ],
  });
  return [at(0, -1), ...a.map((_, i) => at(0.72, i)), at(1.5, a.length - 1, true)];
})();

/** Rain caught between walls: it falls, the pools fill to their lower wall, and what they hold is counted. */
export const water: Step[] = (() => {
  const h = [3, 0, 2, 0, 4, 1, 0, 2, 1];
  const level = h.map((v, i) => Math.max(v, Math.min(Math.max(...h.slice(0, i + 1)), Math.max(...h.slice(i)))));
  const [w, unit] = [36, 40];
  const x = (i: number) => across(i, h.length, w, 0);
  const full = (i: number, n: number) => Math.max(h[i], Math.min(level[i], n));
  const deepest = Math.max(...level.filter((v, i) => v > h[i]));
  // each shower has drops of its own, two to a column, out of step with one another
  const drops = range(deepest * h.length * 2).map((d) => ({ shower: 1 + Math.floor(d / (h.length * 2)), i: d % h.length, late: ((d * 7) % 18) * 0.035, off: 8 + ((d * 11) % 21) }));
  const units = h.flatMap((v, i) => range(level[i] - v).map((k) => ({ i, k: v + k })));
  const at = (takes: number, n: number, counted = false): Step => ({
    takes,
    shapes: [
      ...drops.map(({ shower, i, late, off }) => {
        const y = shower <= n ? FLOOR - full(i, shower) * unit - 12 : 0;
        return { ...line(x(i) + off, y, x(i) + off, y + 12, 0, 1, 2), show: shower === n && !counted ? 0.8 : 0, after: shower === n && !counted ? late : 0, falls: true };
      }),
      ...h.map((v, i) => ({ ...rect(x(i), FLOOR - full(i, n) * unit, w, (full(i, n) - v) * unit, 0.5, 1), after: counted ? 0 : 0.6 })),
      ...h.map((v, i) => rect(x(i), FLOOR - v * unit, w, v * unit, 0.5)),
      line(x(0) - 8, FLOOR, x(h.length - 1) + w + 8, FLOOR, 0.6),
      ...units.flatMap(({ i, k }, c) => {
        const how = { after: c * 0.12 };
        const y = FLOOR - (k + 1) * unit;
        return [{ ...box(x(i) + 3, y + 3, w - 6, unit - 6, counted ? 0.55 : 0), ...how }, { ...text(x(i) + w / 2, y + unit / 2 + 5, c + 1, counted ? 1 : 0, 0, 14), ...how }];
      }),
    ],
  });
  return [at(0, 0), ...range(deepest).map((n) => at(1.35, n + 1)), at(1.9, deepest, true)];
})();

/** Brackets: one that opens waits on the pile, and one that closes takes the top of it. */
export const brackets: Step[] = (() => {
  const s = [..."({[]}())"];
  const CLOSES: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  const x = (i: number) => across(i, s.length, 24, 12) + 12;
  const pairs: { open: number; shut: number; deep: number }[] = [];
  const pile: number[] = [];
  s.forEach((c, i) => {
    if (CLOSES[c]) pairs.push({ open: pile.pop()!, shut: i, deep: pile.length });
    else pile.push(i);
  });
  const [y, tall] = [102, 27];
  const at = (takes: number, n: number, done = false): Step => ({
    takes,
    shapes: [
      ...pairs.map(({ open, shut }) => arch(x(open), x(shut), 76, shut < n ? 9 * (shut - open) : 0, shut < n ? (done ? 1 : 0.45) : 0, done ? 1 : 0)),
      ...range(Math.max(...pairs.map((p) => p.deep)) + 1).map((d) => box(154, FLOOR - (d + 1) * tall, 40, tall, done ? 0.1 : 0.3)),
      ...s.map((c, i) => {
        const waits = pairs.some((p) => p.open === i && p.shut >= n);
        return text(x(i), y, c, done || i === n - 1 ? 1 : i >= n ? 0.45 : waits ? 0.25 : 0.8, done || i === n - 1 ? 1 : 0, 27);
      }),
      ...pairs.map(({ open, shut, deep }) => {
        const waits = open < n && shut >= n;
        return text(waits ? 174 : shut < n ? x(shut) : x(open), waits ? FLOOR - deep * tall - 7 : y, s[open], waits ? 1 : 0, 0, waits ? 20 : 27);
      }),
    ],
  });
  return [at(0, 0), ...s.map((_, i) => at(0.8, i + 1)), at(1.2, s.length, true)];
})();
