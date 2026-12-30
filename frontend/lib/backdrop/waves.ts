/** What the grids are made of: a sheet that ripples, and strings that can be plucked. Both come to rest by themselves. */

/** Seconds between two steps, and how little is left of a movement when it is called still. */
const STEP = 1 / 240, STILL = 0.004;
/** Numbers kept for each place, as a texture takes them. */
export const KEPT = 4;

export type Point = readonly [x: number, y: number];

export interface Matter {
  /** how many places there are, across and down */
  size: Point;
  /** KEPT numbers for each of them, to be drawn from */
  values: Float32Array;
  /** Goes on by `dt` with the pointer at a place, in the same measure, or nowhere. True while anything moves. */
  step(dt: number, hand: Point | undefined): boolean;
}

/** Takes the time that has gone by in even steps, and the pointer along with it from where it was. */
function evenly(each: (hand: Point | undefined) => void) {
  let spare = 0, was: Point | undefined;
  return (dt: number, hand: Point | undefined) => {
    spare += dt;
    const steps = Math.floor(spare / STEP), from = was ?? hand;
    if (!steps) return false;
    spare -= steps * STEP;
    for (let i = 1; i <= steps; i++)
      each(hand && from && [from[0] + ((hand[0] - from[0]) * i) / steps, from[1] + ((hand[1] - from[1]) * i) / steps]);
    was = hand;
    return true;
  };
}

export interface Sheet {
  /** places a wave goes in a second */
  speed: number;
  /** how fast it loses its force, and how hard it is drawn back flat */
  drag: number;
  pull: number;
  /** places from the pointer to where its push is much less, and how hard that is */
  reach: number;
  push: number;
}

/** A sheet pushed up to 1 where the pointer is. For each place: how high it is, and how steep, across and down. */
export function sheet(wide: number, deep: number, { speed, drag, pull, reach, push }: Sheet): Matter {
  const high = new Float32Array(wide * deep), fast = new Float32Array(wide * deep), values = new Float32Array(wide * deep * KEPT);
  // towards the edge a wave dies out, or it would come back from there
  const keeps = Float32Array.from(high, (_, i) => {
    const x = i % wide, y = Math.floor(i / wide), edge = Math.min(x, y, wide - 1 - x, deep - 1 - y);
    return Math.exp(-(drag + (edge < 5 ? (5 - edge) * 5 : 0)) * STEP);
  });
  const c = speed * speed * STEP, p = pull * STEP;
  let moves = false, last: Point | undefined;

  const pushed = ([x, y]: Point) => {
    const far = Math.ceil(reach * 2.5);
    for (let j = Math.max(1, Math.floor(y) - far); j <= Math.min(deep - 2, Math.ceil(y) + far); j++)
      for (let i = Math.max(1, Math.floor(x) - far); i <= Math.min(wide - 2, Math.ceil(x) + far); i++) {
        const k = j * wide + i, near = Math.exp(-((i - x) ** 2 + (j - y) ** 2) / (reach * reach));
        fast[k] += near * (near - high[k]) * push * STEP;
      }
  };
  const go = evenly((hand) => {
    if (hand) pushed(hand);
    for (let j = 1; j < deep - 1; j++) for (let k = j * wide + 1, end = k + wide - 2; k < end; k++)
      fast[k] = (fast[k] + c * (high[k - 1] + high[k + 1] + high[k - wide] + high[k + wide] - 4 * high[k]) - p * high[k]) * keeps[k];
    for (let k = 0; k < high.length; k++) high[k] += fast[k] * STEP;
  });

  return {
    size: [wide, deep],
    values,
    step(dt, hand) {
      if (hand && (!last || hand[0] !== last[0] || hand[1] !== last[1])) moves = true;
      if (!hand && last) moves = true;
      last = hand;
      if (!moves || !go(dt, hand)) return moves;
      let most = 0;
      for (let k = 0; k < high.length; k++) most = Math.max(most, Math.abs(fast[k]) / 8, hand ? 0 : Math.abs(high[k]));
      if (most < STILL) {
        moves = false;
        fast.fill(0);
        if (!hand) high.fill(0);
      }
      for (let j = 1; j < deep - 1; j++) for (let i = 1; i < wide - 1; i++) {
        const k = j * wide + i, o = k * KEPT;
        values[o] = high[k];
        values[o + 1] = (high[k + 1] - high[k - 1]) / 2;
        values[o + 2] = (high[k + wide] - high[k - wide]) / 2;
      }
      return moves;
    },
  };
}

/** Places on a string to each cell it goes past. */
export const FINE = 2;
/** How far a string can be drawn aside before it slips off, in cells. */
export const SLIPS = 0.24;
/** Cells a wave goes along a string in a second, how fast it swings, in radians a second, and how fast that dies away. */
const RUNS = 9, SWINGS = 15, DIES = 2.3;

/**
 * The lines of a grid, `across` of them one way and `down` the other, each a string of its own. The pointer catches one as
 * it goes over it. For each place on a string: how far it is aside, how steeply, and how much it is moved, 0 to 1.
 */
export function strings(across: number, down: number): Matter {
  const long = Math.max(across, down) * FINE + 1, count = across + down;
  const aside = new Float32Array(long * count), fast = new Float32Array(long * count), values = new Float32Array(long * count * KEPT);
  const awake = new Set<number>(), held = new Set<number>();
  const c = (RUNS * FINE) ** 2 * STEP, p = SWINGS * SWINGS * STEP, keeps = Math.exp(-DIES * STEP), wide = FINE * 0.9;
  let was: Point | undefined, last: Point | undefined;

  /** Holds string `n` aside by `by` at a place along it. */
  const hold = (n: number, along: number, by: number) => {
    for (let i = Math.max(1, Math.floor(along - wide * 3)); i <= Math.min(long - 2, Math.ceil(along + wide * 3)); i++) {
      const k = n * long + i, near = Math.exp(-(((i - along) / wide) ** 2));
      aside[k] += (by * near - aside[k]) * near;
      fast[k] *= 1 - near;
    }
  };
  const go = evenly((hand) => {
    if (hand && was) for (const way of [0, 1]) {
      const at = hand[way], from = was[way], first = way ? across : 0, most = way ? down : across, along = hand[1 - way] * FINE;
      for (let n = Math.max(0, Math.ceil(Math.min(at, from))); n <= Math.min(most - 1, Math.floor(Math.max(at, from))); n++) if (at !== from) held.add(first + n);
      for (const n of held) if (n >= first && n < first + most) {
        const by = at - (n - first);
        hold(n, along, Math.max(-SLIPS, Math.min(SLIPS, by)));
        awake.add(n);
        if (Math.abs(by) > SLIPS) held.delete(n);
      }
    }
    if (!hand) held.clear();
    was = hand;
    for (const n of awake) {
      const from = n * long + 1, end = from + long - 2;
      for (let k = from; k < end; k++) fast[k] = (fast[k] + c * (aside[k - 1] + aside[k + 1] - 2 * aside[k]) - p * aside[k]) * keeps;
      for (let k = from; k < end; k++) aside[k] += fast[k] * STEP;
    }
  });

  return {
    size: [long, count],
    values,
    step(dt, hand) {
      const moved = hand?.[0] !== last?.[0] || hand?.[1] !== last?.[1];
      last = hand;
      if (!moved && !awake.size) return false;
      if (!go(dt, hand)) return true;
      let stirs = false;
      for (const n of awake) {
        let most = 0, quick = 0;
        for (let i = 1, k = n * long + 1, o = k * KEPT; i < long - 1; i++, k++, o += KEPT) {
          const stir = Math.hypot(aside[k], fast[k] / SWINGS);
          if (stir > most) most = stir;
          // by how far it has gone: one that is held is always on its way back, and never gets anywhere
          quick = Math.max(quick, Math.abs(aside[k] - values[o]) / (dt * SWINGS));
          values[o] = aside[k];
          values[o + 1] = ((aside[k + 1] - aside[k - 1]) * FINE) / 2;
          values[o + 2] = Math.min(1, stir / SLIPS);
        }
        // one that is held lies still when it is no longer on its way
        if (most > STILL && (quick > STILL || !held.has(n))) stirs = true;
        if (most > STILL || held.has(n)) continue;
        awake.delete(n);
        aside.fill(0, n * long, (n + 1) * long);
        fast.fill(0, n * long, (n + 1) * long);
        values.fill(0, n * long * KEPT, (n + 1) * long * KEPT);
      }
      return moved || stirs;
    },
  };
}
