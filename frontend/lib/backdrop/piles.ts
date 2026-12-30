/**
 * Slabs dropped straight down on the cells of a floor. Each stack has a footprint and a height of its own; a slab falls,
 * bounces lower each time and comes to lie on the one before. The floor takes the oldest stacks in, to make room for others.
 */
import { hash } from "./noise";

const PULL = 15, SINK = 0.3, STEP = 1 / 120;
/** How much of its speed a slab keeps when it bounces, and the speed below which it stays down. */
const BOUNCE = 0.22, STILL = 0.7;
/** Footprints, by width and depth in cells. */
const SIZES = [[1, 1], [2, 1], [1, 2], [2, 2], [2, 2], [3, 2], [2, 3], [3, 1], [1, 3]] as const;

export interface Slab {
  /** how high its underside is, how thick it is, and how fast it is going up */
  y: number;
  thick: number;
  speed: number;
  /** when it came to lie still, by the clock of the piles; -1 while it moves */
  since: number;
  /** its own shade, 0 to 1 */
  tone: number;
}
export interface Stack {
  x: number; z: number; w: number; d: number;
  /** how high it is to be, and how much of that has been dropped */
  full: number;
  sent: number;
  /** from the bottom up; the last of them, so many, are still moving */
  slabs: Slab[];
  moving: number;
  sinking: boolean;
}
/** A cell of the floor: how high a stack may be there, and how high up a slab is out of sight. */
export interface Cell { x: number; z: number; high: number; sky: number }

/** Stacks lie on about `cover` of the floor, 0 to 1, and a slab comes every `every` seconds. */
export function piles(cells: readonly Cell[], { cover, every }: { cover: number; every: number }) {
  // the floor as a grid with a rim round it, so that whatever is beside a cell has a place in it as well
  const rim = Math.max(...SIZES.flat()), x0 = Math.min(...cells.map((c) => c.x)), z0 = Math.min(...cells.map((c) => c.z));
  const wide = cells.length ? Math.max(...cells.map((c) => c.x)) - x0 + 1 + rim : 0, deep = cells.length ? Math.max(...cells.map((c) => c.z)) - z0 + 1 + rim : 0;
  const high = new Float64Array(wide * deep), sky = new Float64Array(wide * deep), taken = new Uint8Array(wide * deep);
  for (const c of cells) { const i = (c.z - z0) * wide + c.x - x0; high[i] = c.high; sky[i] = c.sky; }
  const stacks: Stack[] = [];
  /** How many go up at the same time. */
  const many = Math.ceil(cells.length / 80);
  let drawn = 0, wait = 0, spare = 0, now = 0;
  const chance = () => hash(++drawn, 7, 3);
  const under = ({ x, z, w, d }: Pick<Stack, "x" | "z" | "w" | "d">) => Array.from({ length: w * d }, (_, i) => (z - z0 + Math.floor(i / w)) * wide + x - x0 + (i % w));
  const growing = () => stacks.filter((s) => s.sent < s.full);

  /** Finds a free place for one more stack. */
  const begin = () => {
    for (let tries = 0; tries < 12; tries++) {
      const { x, z } = cells[Math.floor(chance() * cells.length)], [w, d] = SIZES[Math.floor(chance() * SIZES.length)];
      const own = under({ x, z, w, d }), most = Math.min(...own.map((i) => (taken[i] ? 0 : high[i])));
      const full = Math.min(most, 0.5 + 3 * chance());
      if (full < 0.5) continue;
      for (const i of own) taken[i] = 1;
      stacks.push({ x, z, w, d, full, sent: 0, slabs: [], moving: 0, sinking: false });
      return;
    }
  };

  const drop = () => {
    if (growing().length < many) {
      const held = stacks.reduce((n, s) => n + (s.sinking ? 0 : s.w * s.d), 0);
      // they stand in the order they were begun in
      if (held > cover * cells.length) {
        const oldest = stacks.find((s) => !s.sinking && s.sent >= s.full && !s.moving);
        if (oldest) oldest.sinking = true;
      }
      begin();
    }
    const open = growing(), s = open[Math.floor(chance() * open.length)];
    if (!s) return;
    const last = s.slabs[s.slabs.length - 1], from = Math.max(...under(s).map((i) => sky[i]));
    // what would be left over for a sliver goes to this one
    let thick = Math.min(s.full - s.sent, 0.26 + 0.5 * chance());
    if (s.full - s.sent - thick < 0.26) thick = s.full - s.sent;
    s.sent = thick === s.full - s.sent ? s.full : s.sent + thick;
    s.slabs.push({ y: Math.max(from, last ? last.y + last.thick + 0.5 : 0), thick, speed: 0, since: -1, tone: chance() });
    s.moving++;
  };

  const fall = (s: Stack) => {
    // one comes to rest only on what lies still, so those that move are the topmost
    for (let i = s.slabs.length - s.moving; i < s.slabs.length; i++) {
      const b = s.slabs[i];
      b.y += b.speed * STEP - (PULL * STEP * STEP) / 2;
      b.speed -= PULL * STEP;
      const below = s.slabs[i - 1], ground = below ? below.y + below.thick : 0;
      if (b.y > ground) continue;
      b.y = ground;
      const meets = b.speed - (below?.speed ?? 0);
      if (meets >= 0) continue;
      if (below && below.since < 0) {
        // two in the air: the heavier one moves the other
        const back = ((1 + BOUNCE) * meets) / (b.thick + below.thick);
        b.speed -= back * below.thick;
        below.speed += back * b.thick;
      } else {
        b.speed *= -BOUNCE;
        if (b.speed < STILL) { b.speed = 0; b.since = now - STEP; s.moving--; }
      }
    }
  };

  return {
    stacks,
    /** How high a slab of a stack is by now, which is a little after the last step. */
    height({ slabs, sinking }: Stack, i: number) {
      const b = slabs[i];
      if (b.since >= 0) return sinking ? b.y - SINK * spare : b.y;
      const ground = i ? slabs[i - 1].y + slabs[i - 1].thick : 0;
      return Math.max(ground, b.y + b.speed * spare - (PULL * spare * spare) / 2);
    },
    /** Seconds a slab has lain still. */
    rest: (b: Slab) => (b.since < 0 ? 0 : now - b.since),
    step(dt: number) {
      if (!cells.length) return;
      for (spare += dt; spare >= STEP; spare -= STEP) {
        now += STEP;
        if ((wait -= STEP) <= 0) { drop(); wait += every * (0.4 + 1.2 * chance()); }
        for (let i = stacks.length - 1; i >= 0; i--) {
          const s = stacks[i];
          if (s.moving) fall(s);
          if (!s.sinking) continue;
          for (const b of s.slabs) b.y -= SINK * STEP;
          while (s.slabs.length && s.slabs[0].y + s.slabs[0].thick <= 0) s.slabs.shift();
          if (!s.slabs.length) { for (const c of under(s)) taken[c] = 0; stacks.splice(i, 1); }
        }
      }
    },
  };
}
