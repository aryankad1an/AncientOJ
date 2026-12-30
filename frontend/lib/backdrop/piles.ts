/**
 * Slabs dropped straight down on the cells of a floor. Each stack has a footprint and a height of its own; a slab falls,
 * bounces lower each time and comes to lie on the one before. The floor takes the oldest stacks in, to make room for others.
 */
import { hash } from "./noise";

const PULL = 24, SINK = 0.5, STEP = 1 / 120;
/** How much of its speed a slab keeps when it bounces, and the speed below which it stays down. */
const BOUNCE = 0.4, STILL = 0.7;
/** Footprints, by width and depth in cells. */
const SIZES = [[1, 1], [2, 1], [1, 2], [2, 2], [2, 2], [3, 2], [2, 3], [3, 1], [1, 3]] as const;

export interface Slab {
  /** how high its underside is, how thick it is, and how fast it is going up */
  y: number;
  thick: number;
  speed: number;
  /** seconds it has lain still */
  rest: number;
  /** its own shade, 0 to 1 */
  tone: number;
}
export interface Stack {
  x: number; z: number; w: number; d: number;
  /** how high it is to be, and how much of that has been dropped */
  full: number;
  sent: number;
  /** from the bottom up */
  slabs: Slab[];
  sinking: boolean;
}
/** A cell of the floor: how high a stack may be there, and how high up a slab is out of sight. */
export interface Cell { x: number; z: number; high: number; sky: number }

/** Stacks lie on about `cover` of the floor, 0 to 1, and a slab comes every `every` seconds. */
export function piles(cells: readonly Cell[], { cover, every }: { cover: number; every: number }) {
  const at = new Map(cells.map((c) => [`${c.x},${c.z}`, c]));
  const stacks: Stack[] = [], taken = new Set<string>();
  /** How many go up at the same time. */
  const many = Math.ceil(cells.length / 45);
  let drawn = 0, wait = 0, spare = 0;
  const chance = () => hash(++drawn, 7, 3);
  const under = ({ x, z, w, d }: Pick<Stack, "x" | "z" | "w" | "d">) => Array.from({ length: w * d }, (_, i) => `${x + (i % w)},${z + Math.floor(i / w)}`);
  const growing = () => stacks.filter((s) => s.sent < s.full);

  /** Finds a free place for one more stack. */
  const begin = () => {
    for (let tries = 0; tries < 12; tries++) {
      const { x, z } = cells[Math.floor(chance() * cells.length)], [w, d] = SIZES[Math.floor(chance() * SIZES.length)];
      const own = under({ x, z, w, d }), high = Math.min(...own.map((c) => (taken.has(c) ? 0 : at.get(c)?.high ?? 0)));
      const full = Math.min(high, 0.5 + 3 * chance());
      if (full < 0.5) continue;
      own.forEach((c) => taken.add(c));
      stacks.push({ x, z, w, d, full, sent: 0, slabs: [], sinking: false });
      return;
    }
  };

  const drop = () => {
    if (growing().length < many) {
      const held = stacks.reduce((n, s) => n + (s.sinking ? 0 : s.w * s.d), 0);
      // they stand in the order they were begun in
      if (held > cover * cells.length) {
        const oldest = stacks.find((s) => !s.sinking && s.sent >= s.full && s.slabs.every((b) => b.rest));
        if (oldest) oldest.sinking = true;
      }
      begin();
    }
    const open = growing(), s = open[Math.floor(chance() * open.length)];
    if (!s) return;
    const last = s.slabs[s.slabs.length - 1], sky = Math.max(...under(s).map((c) => at.get(c)!.sky));
    // what would be left over for a sliver goes to this one
    let thick = Math.min(s.full - s.sent, 0.26 + 0.5 * chance());
    if (s.full - s.sent - thick < 0.26) thick = s.full - s.sent;
    s.sent = thick === s.full - s.sent ? s.full : s.sent + thick;
    s.slabs.push({ y: Math.max(sky, last ? last.y + last.thick + 0.5 : 0), thick, speed: 0, rest: 0, tone: chance() });
  };

  const fall = (s: Stack) => {
    s.slabs.forEach((b, i) => {
      if (b.rest) { b.rest += STEP; return; }
      b.y += b.speed * STEP - (PULL * STEP * STEP) / 2;
      b.speed -= PULL * STEP;
      const below = s.slabs[i - 1], ground = below ? below.y + below.thick : 0;
      if (b.y > ground) return;
      b.y = ground;
      const meets = b.speed - (below?.speed ?? 0);
      if (meets >= 0) return;
      if (below && !below.rest) {
        // two in the air: the heavier one moves the other
        const back = ((1 + BOUNCE) * meets) / (b.thick + below.thick);
        b.speed -= back * below.thick;
        below.speed += back * b.thick;
      } else {
        b.speed *= -BOUNCE;
        if (b.speed < STILL) { b.speed = 0; b.rest = STEP; }
      }
    });
  };

  return {
    stacks,
    step(dt: number) {
      if (!cells.length) return;
      for (spare += dt; spare >= STEP; spare -= STEP) {
        if ((wait -= STEP) <= 0) { drop(); wait += every * (0.4 + 1.2 * chance()); }
        for (let i = stacks.length - 1; i >= 0; i--) {
          const s = stacks[i];
          if (!s.sinking) { fall(s); continue; }
          for (const b of s.slabs) { b.y -= SINK * STEP; b.rest += STEP; }
          s.slabs = s.slabs.filter((b) => b.y + b.thick > 0);
          if (!s.slabs.length) { under(s).forEach((c) => taken.delete(c)); stacks.splice(i, 1); }
        }
      }
    },
  };
}
