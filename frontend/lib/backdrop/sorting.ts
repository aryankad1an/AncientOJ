/**
 * A rank of columns that puts itself in order, the shortest first, as an insertion sort does: one is taken out into the aisle,
 * the taller ones before it move up one by one, and it goes back in where it belongs. In order, the rank rests, sinks and comes up mixed again.
 */
import { hash } from "./noise";

export interface Column {
  /** how tall it is when it stands up, and how tall it is now */
  full: number;
  h: number;
  /** how far along the rank it is, and how far out in the aisle, in cells */
  x: number;
  out: number;
  /** how much of the accent it wears */
  hot: number;
  readonly tone: number;
}
/** Where a rank stands: from a cell, so many cells along x. The aisle is the row of cells before it. */
export interface Place { x: number; z: number; n: number }

/** The tallest column. */
export const TOP = 3.6;
const LOW = 0.5;
/** From one rank to the next, in cells: its own, the aisle, and floor to see them on. */
export const PITCH = 4;
/** Fewer columns than this are nothing to put in order; more than about `LONG` make two ranks. */
export const SHORT = 4;
const LONG = 12;

/** Seconds to step out or in, and for each cell on the way along the aisle. */
const STEP_OUT = 0.5, CELL = 0.16;
/** Seconds that a rank in order is left alone, and that a column takes to sink and to come up. */
const REST = 3.5, SINK = 0.7, RISE = 1.1;
/** Seconds between one column and the next, as a sweep goes along the rank. */
const SWEEP = 0.07;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => { const k = clamp(n); return k * k * (3 - 2 * k); };

/** The ranks there is room for: `fits` tells whether a column may stand in a cell. */
export function places({ x0, z0, nx, nz }: { x0: number; z0: number; nx: number; nz: number }, fits: (x: number, z: number) => boolean): Place[] {
  const all: Place[] = [];
  for (let z = z0; z + 1 < z0 + nz; z += PITCH) for (let x = x0; x < x0 + nx; x++) {
    let long = 0;
    while (x + long < x0 + nx && fits(x + long, z) && fits(x + long, z + 1)) long++;
    const parts = Math.max(1, Math.round(long / LONG)), n = Math.floor((long - parts + 1) / parts);
    if (n >= SHORT) for (let k = 0; k < parts; k++) all.push({ x: x + k * (n + 1), z, n });
    x += long;
  }
  return all;
}

export function rank(n: number, seed: number) {
  let turns = 0;
  const chance = () => hash(++turns, seed, n);
  /** As many heights as there are columns, evenly apart, in no order. */
  const mixed = () => {
    const all = Array.from({ length: n }, (_, i) => LOW + ((TOP - LOW) * i) / (n - 1));
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(chance() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    return all;
  };
  /** the columns by their place in the rank */
  const row: Column[] = mixed().map((full, x) => ({ full, h: full, x, out: 0, hot: 0, tone: chance() }));
  /** the same columns, always in the same order */
  const columns = [...row];

  /** One that is taken out, from a place to a place before it; or the rank in order; or a rank that is mixed again. */
  let doing: { from: number; to: number } | "done" | "anew" = "done";
  let t = 0, next = 1, wait = 0, heights: number[] = [];

  /** The next column that stands behind a taller one. */
  const take = () => {
    t = 0;
    for (; next < n; next++) {
      if (row[next].full >= row[next - 1].full) continue;
      let to = next;
      while (to && row[to - 1].full > row[next].full) to--;
      doing = { from: next++, to };
      return;
    }
    doing = "done";
  };
  take();

  const move = ({ from, to }: { from: number; to: number }) => {
    const c = row[from], walk = (from - to) * CELL + 0.2, along = ease((t - STEP_OUT) / walk) * (from - to), back = t - STEP_OUT - walk;
    c.out = ease(t / STEP_OUT) - ease(back / STEP_OUT);
    c.x = from - along;
    c.hot = clamp((t / STEP_OUT) * 2) * (1 - clamp(back / STEP_OUT));
    // each of the others moves into the place the one after it has left
    for (let k = to; k < from; k++) row[k].x = k + clamp(along - (from - 1 - k));
    if (back < STEP_OUT) return;
    row.splice(to, 0, ...row.splice(from, 1));
    row.forEach((r, x) => Object.assign(r, { x, out: 0, hot: 0 }));
    wait = 0.1 + chance() * 0.5;
    take();
  };

  return {
    columns,
    /** Whether it is in order and at rest. */
    done: () => doing === "done",
    /** The one that is out in the aisle. */
    out: () => (typeof doing === "object" && wait <= 0 ? row[doing.from] : null),
    step(dt: number) {
      if (wait > 0) { wait -= dt; return; }
      t += dt;
      if (typeof doing === "object") return move(doing);
      if (doing === "done") {
        // the accent goes along it once, as it is found to be in order
        row.forEach((c, x) => { const k = (t - x * SWEEP) / 0.6; c.hot = k > 0 && k < 1 ? Math.sin(k * Math.PI) : 0; });
        if (t < REST + n * SWEEP) return;
        [doing, t, heights] = ["anew", 0, mixed()];
        return;
      }
      row.forEach((c, x) => {
        const k = t - x * SWEEP;
        if (k > SINK) c.full = heights[x];
        c.h = c.full * (k > SINK ? ease((k - SINK) / RISE) : 1 - ease(k / SINK));
      });
      if (t < SINK + RISE + n * SWEEP) return;
      next = 1;
      take();
    },
  };
}
