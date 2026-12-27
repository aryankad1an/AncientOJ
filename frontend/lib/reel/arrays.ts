/** Problems on a row of numbers or letters. */
import { FLOOR, across, box, dot, line, range, rect, text, type Problem, type Step } from "./shape";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** Every rectangle that beats the ones before it, going left to right: the last is the largest. */
export function tries(heights: number[]) {
  const found: { from: number; to: number; high: number }[] = [];
  heights.forEach((high, i) => {
    let [from, to] = [i, i];
    while (from > 0 && heights[from - 1] >= high) from--;
    while (to < heights.length - 1 && heights[to + 1] >= high) to++;
    const best = found[found.length - 1];
    if (!best || (to - from + 1) * high > (best.to - best.from + 1) * best.high) found.push({ from, to, high });
  });
  return found;
}

export const histogram: Problem = (() => {
  const h = [2, 1, 5, 6, 4, 3, 2, 1];
  const [w, gap, unit] = [32, 8, 23];
  const x = (i: number) => across(i, h.length, w, gap);
  const rects = tries(h);
  const at = (r: (typeof rects)[number], high: number, best: number, says: string): Step => {
    const [left, wide, top] = [x(r.from), x(r.to) + w - x(r.from), FLOOR - high * unit];
    const area = (r.to - r.from + 1) * r.high;
    return {
      says,
      shapes: [
        ...h.map((v, i) => rect(x(i), FLOOR - v * unit, w, v * unit)),
        rect(left, top, wide, high * unit, 0.16, best), box(left, top, wide, high * unit, 0.9, best),
        text(left + wide / 2, (top + FLOOR) / 2 + 4, area, high ? 1 : 0, 0, best ? 16 : 12),
      ],
    };
  };
  const last = rects[rects.length - 1];
  return {
    title: "Largest rectangle in a histogram", asks: "Find the biggest rectangle that fits under the bars.", pace: 1.15,
    steps: [
      at(rects[0], 0, 0, "try every bar as the height"),
      ...rects.map((r) => at(r, r.high, 0, `${r.to - r.from + 1} wide × ${r.high} high = ${(r.to - r.from + 1) * r.high}`)),
      at(last, last.high, 1, `nothing beats ${(last.to - last.from + 1) * last.high}`),
    ],
  };
})();

export const search: Problem = (() => {
  const a = [2, 5, 7, 11, 14, 18, 21, 26, 30, 35, 41];
  const want = 26;
  const [w, gap, y] = [26, 4, 82];
  const x = (i: number) => across(i, a.length, w, gap);
  const at = (lo: number, hi: number, mid: number, found: boolean, says: string): Step => ({
    says,
    shapes: [
      ...a.map((_, i) => rect(x(i), y, w, w, i >= lo && i <= hi ? 0.2 : 0.06, i === mid ? 1 : 0)),
      ...a.map((v, i) => text(x(i) + w / 2, y + 17, v, i >= lo && i <= hi ? 1 : 0.25, 0, 11)),
      box(x(lo) - 4, y - 4, x(hi) + w - x(lo) + 8, w + 8, 0.8, found ? 1 : 0),
      line(x(mid) + w / 2, y + w + 26, x(mid) + w / 2, y + w + 10, 0.9, 1),
      text(174, 50, `find ${want}`, 0.8, 0, 14),
    ],
  });
  const steps: Step[] = [at(0, a.length - 1, 5, false, "the numbers are in order, so start in the middle")];
  for (let [lo, hi] = [0, a.length - 1]; lo <= hi; ) {
    const mid = (lo + hi) >> 1;
    if (a[mid] === want) {
      steps.push(at(mid, mid, mid, true, `${want}, found in ${steps.length} looks at ${a.length} numbers`));
      break;
    }
    const small = a[mid] < want;
    steps.push(at(lo, hi, mid, false, `${a[mid]} is too ${small ? "small: drop the left" : "big: drop the right"} half`));
    if (small) lo = mid + 1;
    else hi = mid - 1;
  }
  return { title: "Binary search", asks: "Find a number in a sorted list, in as few looks as you can.", pace: 1.15, steps };
})();

export const sorting: Problem = (() => {
  const start = [5, 2, 7, 1, 6, 3, 4];
  const [w, gap, unit] = [34, 10, 21];
  const x = (i: number) => across(i, start.length, w, gap);
  const at = (order: number[], hot: number[], says: string): Step => ({
    says,
    // a bar goes by its height, so it is seen to travel
    shapes: start.flatMap((v) => {
      const i = order.indexOf(v);
      const on = hot.includes(v) ? 1 : 0;
      return [rect(x(i), FLOOR - v * unit, w, v * unit, on ? 0.75 : 0.22, on), text(x(i) + w / 2, FLOOR - 8, v, 0.9, 0, 11)];
    }),
  });
  const now = [...start];
  const steps = [at(now, [], "find the smallest, and put it first")];
  for (let i = 0; i < now.length; i++) {
    const j = now.indexOf(Math.min(...now.slice(i)));
    if (j === i) continue;
    const [a, b] = [now[i], now[j]];
    [now[i], now[j]] = [b, a];
    steps.push(at(now, [a, b], `swap ${a} and ${b}`));
  }
  steps.push(at(now, start, `in order after ${steps.length - 1} swaps`));
  return { title: "Sorting with the fewest swaps", asks: "Put the bars in order, swapping two at a time.", pace: 0.85, steps };
})();

export const pair: Problem = (() => {
  const a = [1, 3, 5, 6, 9, 12, 14];
  const want = 14;
  const [w, gap, y] = [36, 8, 70];
  const x = (i: number) => across(i, a.length, w, gap);
  const at = (l: number, r: number, found: boolean, says: string): Step => ({
    says,
    shapes: [
      ...a.map((_, i) => rect(x(i), y, w, w, i < l || i > r ? 0.05 : 0.18, found && (i === l || i === r) ? 1 : 0)),
      ...a.map((v, i) => text(x(i) + w / 2, y + 23, v, i < l || i > r ? 0.25 : 1, 0, 14)),
      ...[l, r].map((i) => box(x(i), y, w, w, 1, 1)),
      ...[l, r].map((i) => line(x(i) + w / 2, y + w + 6, x(i) + w / 2, 134, 0.7, 1)),
      line(x(l) + w / 2, 134, x(r) + w / 2, 134, 0.7, 1),
      text((x(l) + x(r) + w) / 2, 154, a[l] + a[r], 1, found ? 1 : 0, 15),
    ],
  });
  let [l, r] = [0, a.length - 1];
  const steps = [at(l, r, false, "start with the smallest and the largest")];
  while (a[l] + a[r] !== want) {
    const big = a[l] + a[r] > want;
    steps.push(at(l, r, false, `${a[l]} + ${a[r]} is too ${big ? "big: move the right one in" : "small: move the left one in"}`));
    if (big) r--;
    else l++;
  }
  steps.push(at(l, r, true, `${a[l]} + ${a[r]} = ${want}`));
  return { title: "Pair with a given sum", asks: "Find two numbers in a sorted list that add up to 14.", pace: 1.1, steps };
})();

export const subarray: Problem = (() => {
  const a = [-2, 3, -1, 4, -6, 2, 1, -3];
  const [w, gap, unit, mid] = [30, 9, 14, 88];
  const x = (i: number) => across(i, a.length, w, gap);
  const at = (from: number, to: number, best: boolean, says: string): Step => ({
    says,
    shapes: [
      line(x(0) - 6, mid, x(a.length - 1) + w + 6, mid, 0.5),
      ...a.map((v, i) => rect(x(i), v > 0 ? mid - v * unit : mid, w, Math.abs(v) * unit,
        i >= from && i <= to ? 0.55 : 0.16, best && i >= from && i <= to ? 1 : 0)),
      box(x(from) - 4, 18, x(to) + w - x(from) + 8, 160, best ? 1 : 0.6, best ? 1 : 0),
      text((x(from) + x(to) + w) / 2, 13, sum(a.slice(from, to + 1)), 1, best ? 1 : 0, 12),
    ],
  });
  let from = 0;
  let best = [0, 0, -Infinity];
  const steps = a.map((v, i) => {
    const before = i ? sum(a.slice(from, i)) : -1;
    if (before < 0) from = i;
    const now = sum(a.slice(from, i + 1));
    if (now > best[2]) best = [from, i, now];
    return at(from, i, false, before < 0 && i ? "a sum below zero only hurts: start again" : `the run adds up to ${now}`);
  });
  return {
    title: "Maximum subarray", asks: "Find the run of numbers with the largest sum.", pace: 0.72,
    steps: [...steps, at(best[0], best[1], true, `the best run adds up to ${best[2]}`)],
  };
})();

export const distinct: Problem = (() => {
  const s = [..."ABCADEBF"];
  const [w, gap, y] = [32, 8, 76];
  const x = (i: number) => across(i, s.length, w, gap);
  const at = (l: number, r: number, best: boolean, says: string): Step => ({
    says,
    shapes: [
      ...s.map((_, i) => rect(x(i), y, w, w, i >= l && i <= r ? 0.28 : 0.07, best && i >= l && i <= r ? 1 : 0)),
      ...s.map((c, i) => text(x(i) + w / 2, y + 21, c, i >= l && i <= r ? 1 : 0.35, 0, 15)),
      box(x(l) - 4, y - 5, x(r) + w - x(l) + 8, w + 10, 1, best ? 1 : 0),
      line(x(l) - 4, y + w + 18, x(r) + w + 4, y + w + 18, 0.6, best ? 1 : 0),
      text((x(l) + x(r) + w) / 2, y + w + 38, r - l + 1, 1, best ? 1 : 0, 15),
    ],
  });
  let l = 0;
  let best = [0, 0];
  const steps = s.map((c, r) => {
    const twice = s.slice(l, r).indexOf(c);
    if (twice >= 0) l += twice + 1;
    if (r - l > best[1] - best[0]) best = [l, r];
    return at(l, r, false, twice >= 0 ? `${c} is in it already: let the first ${c} go` : `take ${c}`);
  });
  return {
    title: "Longest run without a repeat", asks: "Find the longest stretch where no letter comes twice.", pace: 0.75,
    steps: [...steps, at(best[0], best[1], true, `${s.slice(best[0], best[1] + 1).join("")} is the longest, with ${best[1] - best[0] + 1}`)],
  };
})();

export const increasing: Problem = (() => {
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
  const x = (i: number) => 30 + i * 36;
  const y = (i: number) => FLOOR - a[i] * 16;
  const at = (seen: number, done: boolean, says: string): Step => ({
    says,
    shapes: [
      line(16, FLOOR, 332, FLOOR, 0.4),
      ...a.map((_, i) => line(x(i), FLOOR, x(i), y(i), 0.14)),
      // the longest one ending at each, and at the last the one chain that wins
      ...a.map((_, i) => (back[i] < 0 ? line(x(i), y(i), x(i), y(i), 0)
        : line(x(back[i]), y(back[i]), i <= seen ? x(i) : x(back[i]), i <= seen ? y(i) : y(back[i]),
          i > seen ? 0 : done ? (chain.includes(i) ? 1 : 0.08) : 0.35, done && chain.includes(i) ? 1 : 0, done && chain.includes(i) ? 2.5 : 1.5))),
      ...a.map((_, i) => dot(x(i), y(i), i === seen && !done ? 7 : 5, i <= seen ? 1 : 0.3, done ? Number(chain.includes(i)) : Number(i === seen))),
      ...a.map((_, i) => text(x(i), y(i) - 12, len[i], i <= seen ? 0.9 : 0, 0, 11)),
    ],
  });
  return {
    title: "Longest increasing subsequence", asks: "Pick points, left to right, that always go up.", pace: 0.62,
    steps: [
      at(-1, false, "each point goes on from the best one below it"),
      ...a.map((_, i) => at(i, false, back[i] < 0 ? "nothing lower before it: 1" : `goes on from a chain of ${len[back[i]]}: ${len[i]}`)),
      at(a.length - 1, true, `the longest climb has ${chain.length} points`),
    ],
  };
})();

export const water: Problem = (() => {
  const h = [3, 0, 2, 0, 4, 1, 0, 2, 1];
  const level = h.map((v, i) => Math.max(v, Math.min(Math.max(...h.slice(0, i + 1)), Math.max(...h.slice(i)))));
  const [w, unit] = [34, 32];
  const x = (i: number) => across(i, h.length, w, 0);
  const held = (n: number) => sum(level.slice(0, n).map((v, i) => v - h[i]));
  const at = (n: number, done: boolean, says: string): Step => ({
    says,
    shapes: [
      ...h.map((v, i) => rect(x(i), FLOOR - (i < n ? level[i] : v) * unit, w, ((i < n ? level[i] : v) - v) * unit, 0.55, 1)),
      ...h.map((v, i) => rect(x(i), FLOOR - v * unit, w, v * unit, 0.4)),
      line(x(0) - 8, FLOOR, x(h.length - 1) + w + 8, FLOOR, 0.6),
      text(174, 20, held(n), n ? 1 : 0, done ? 1 : 0, done ? 18 : 14),
    ],
  });
  return {
    title: "Trapping rain water", asks: "How much rain stays between the walls?", pace: 0.6,
    steps: [
      at(0, false, "water is as high as the lower of the walls beside it"),
      ...h.map((v, i) => at(i + 1, false, level[i] > v ? `this column holds ${level[i] - v}` : "a wall holds nothing")),
      at(h.length, true, `${held(h.length)} in all`),
    ],
  };
})();

export const brackets: Problem = (() => {
  const s = [..."({[]}())"];
  const CLOSES: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  const x = (i: number) => across(i, s.length, 24, 12) + 12;
  // where each opening one waits, and which one ends it
  const deep: Record<number, number> = {};
  const match: Record<number, number> = {};
  const stack: number[] = [];
  s.forEach((c, i) => {
    if (!CLOSES[c]) {
      deep[i] = stack.length;
      stack.push(i);
    } else match[stack.pop()!] = i;
  });
  const opens = Object.keys(match).map(Number);
  const slot = (d: number) => 126 + d * 34;
  const at = (n: number, done: boolean, says: string): Step => ({
    says,
    shapes: [
      ...s.map((c, i) => {
        const over = opens.some((o) => match[o] < n && (o === i || match[o] === i));
        return text(x(i), 62, c, done ? 1 : i === n - 1 ? 1 : over ? 0.25 : 0.7, done || i === n - 1 ? 1 : 0, 26);
      }),
      ...range(3).map((d) => box(slot(d) - 14, 112, 28, 34, 0.25)),
      ...opens.map((o) => {
        const waits = o < n && match[o] >= n;
        const gone = match[o] < n;
        return text(waits ? slot(deep[o]) : gone ? x(match[o]) : x(o), waits ? 137 : 62, s[o], waits ? 1 : 0, 0, 24);
      }),
      text(174, 166, "waiting to be closed", done ? 0 : 0.5, 0, 10),
    ],
  });
  return {
    title: "Balanced brackets", asks: "Does every bracket close the one opened last?", pace: 0.75,
    steps: [
      at(0, false, "read them from left to right"),
      ...s.map((c, i) => at(i + 1, false, CLOSES[c] ? `${c} closes the last one waiting, ${CLOSES[c]}` : `${c} opens, and waits`)),
      at(s.length, true, "none is left waiting: balanced"),
    ],
  };
})();
