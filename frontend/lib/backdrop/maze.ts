/** A low maze with no end to it, and a block in the accent that is always on its way through, leaving a line of dots. Now and then some of the walls change places. */
import { camera, type Grid } from "./blocks";
import { concrete } from "./concrete";
import { hash } from "./noise";
import { paths, type Cell } from "./paths";
import type { MakeScene } from "./stage";
import { sunlit } from "./sunlit";

const look = camera(24, 56);
/** How high the walls are and half how thick, and the size of what goes through. */
const HIGH = 0.46, HALF = 0.11, BLOCK = 0.42;
/** Cells in a second, and seconds until a dot has faded; there are two of them to a cell. */
const PACE = 4.5, FADES = 5;
/** Walls that change places at a time, seconds from one time to the next, and how fast they go up and down. */
const CHANGES = 4, EVERY = 3.2, MOVES = 1.6;
/** Seconds it has been under way when somebody comes. */
const BEFORE = 6;

/** A place for a wall, along x or z from a corner of the cells; the cells on its two sides, and how much of it is up. */
interface Wall { x: number; z: number; flat: boolean; a: number; b: number; up: number }

export const maze: MakeScene = (gl) => {
  const world = sunlit(gl, look, concrete, { top: BLOCK, sun: [-0.45, 0.7, 0.4], dotted: true });
  let grid: Grid = { x0: 0, z0: 0, nx: 0, nz: 0 }, unit = 1, drawn = 0;
  let cells: Cell[] = [], ways = paths([], () => 0), walls: Wall[] = [], seen = new Set<number>();
  /** The cell it comes from, the one it goes to, and how much of the way is behind it; the one it was pointed to last, until it gets there. */
  let from = 0, to = 0, gone = 0, pointed: number | undefined, wanted: number | undefined;
  /** By its own clock: when it was in each cell last, and when the walls change next. */
  let now = 0, been = new Float64Array(0), turn = 0;
  /** The dots there are, the oldest first: x, z and when each was made; and what is told of them. */
  let dots: number[] = [];
  const spots = new Float32Array(3 * Math.ceil(FADES * PACE * 2 + 4));
  /** The walls on their way up or down. */
  let moving: Wall[] = [];
  /** What is told of the walls that are up, first of all, and how many that takes; none, once they are others. */
  let told = new Float32Array(0), standing: number | undefined;
  const chance = () => hash(++drawn, 4, 7);
  const stands = ({ a, b }: Wall) => !ways.joined(a, b);
  const put = (i: number, x: number, z: number, w: number, d: number, h: number, hot = 0) => {
    const o = i * world.fields;
    told[o] = x; told[o + 1] = z; told[o + 2] = w; told[o + 3] = d; told[o + 4] = h; told[o + 8] = hot; told[o + 9] = 0.5;
    return i + 1;
  };

  /** Where it goes from a cell: to where it was pointed, or else on to where it has not been for longest, and never through a wall that is on its way. */
  const onward = (at: number) => {
    if (at === wanted) wanted = undefined;
    // out of sight, it comes back
    if (wanted === undefined && !seen.has(at)) wanted = [...seen][Math.floor(chance() * seen.size)];
    const free = [...ways.from(at)].filter((n) => !moving.some((w) => (w.a === at && w.b === n) || (w.a === n && w.b === at)));
    const there = wanted === undefined ? undefined : ways.way(at, wanted)[1];
    if (there !== undefined && free.includes(there)) return there;
    let best = from, least = Infinity;
    for (const n of free) {
      if (n === from) continue;
      const when = been[n] + 4 * chance() + (seen.has(n) ? 0 : 1e9);
      if (when < least) [best, least] = [n, when];
    }
    return best;
  };
  const spot = (t: number) => {
    const [ax, az] = cells[from], [bx, bz] = cells[to];
    return [ax + (bx - ax) * t + 0.5, az + (bz - az) * t + 0.5] as const;
  };

  const step = (dt: number) => {
    now += dt;
    if (moving.length) {
      for (const w of moving) {
        const was = w.up;
        w.up = Math.min(1, Math.max(0, was + (stands(w) ? dt : -dt) * MOVES));
        if ((was === 1) !== (w.up === 1)) standing = undefined;
      }
      moving = moving.filter((w) => w.up !== (stands(w) ? 1 : 0));
    }
    if (!seen.size) return;
    if (now > turn) {
      for (let i = 0; i < CHANGES; i++) ways.change([from, to]);
      moving = walls.filter((w) => w.up !== (stands(w) ? 1 : 0));
      turn = now + EVERY;
    }
    const was = gone;
    gone += dt * PACE;
    if (was < 0.5 && gone >= 0.5) dots.push(...spot(0.5), now);
    if (gone >= 1) {
      dots.push(...spot(1), now);
      been[to] = now;
      const next = onward(to);
      [from, to, gone] = [to, next, gone - 1];
    }
    while (dots.length && now - dots[2] > FADES) dots.splice(0, 3);
  };

  /** Casts the walls that are up: those in a line in one piece, and those across it stop at its side. */
  const cast = () => {
    const wide = grid.nx + 2, at = (x: number, z: number) => (z - grid.z0) * wide + x - grid.x0, size = wide * (grid.nz + 2);
    const along = new Uint8Array(size), across = new Uint8Array(size), corners = new Uint8Array(size);
    for (const w of walls) if (w.up === 1) (w.flat ? along : across)[at(w.x, w.z)] = 1;
    let count = 0;
    for (const { x, z, flat, up } of walls) {
      let i = at(x, z), n = 0;
      if (!flat || up !== 1 || along[i - 1]) continue;
      for (; along[i]; i++, n++) corners[i] = 1;
      corners[i] = 1;
      count = put(count, x - HALF, z - HALF, n + 2 * HALF, 2 * HALF, HIGH);
    }
    for (const { x, z, flat, up } of walls) {
      const first = at(x, z);
      if (flat || up !== 1 || across[first - wide]) continue;
      let n = 1;
      while (across[first + n * wide]) n++;
      for (let i = 0, from = 0; i <= n; i++) {
        const met = corners[first + i * wide];
        if (!met && i < n) continue;
        const a = z + from + (corners[first + from * wide] ? HALF : -HALF), b = z + i + (met ? -HALF : HALF);
        if (b > a) count = put(count, x - HALF, a, 2 * HALF, b - a, HIGH);
        from = i;
      }
    }
    return count;
  };

  return {
    resize(v) {
      unit = v.w < 720 ? 22 : 30;
      grid = look.grid(v, unit, BLOCK);
      cells = [];
      const room = look.rooms(v, unit, grid);
      for (let z = grid.z0; z < grid.z0 + grid.nz; z++) for (let x = grid.x0; x < grid.x0 + grid.nx; x++) {
        const [sx, sy] = look.seen(v, unit, x + 0.5, z + 0.5);
        if (sx < -unit || sx > v.w + unit || sy < -unit || sy > v.h + unit) continue;
        if (room(x, z) > HIGH) cells.push([x, z]);
      }
      seen = new Set([...cells.keys()].filter((n) => {
        const [sx, sy] = look.seen(v, unit, cells[n][0] + 0.5, cells[n][1] + 0.5);
        return sx > unit && sx < v.w - unit && sy > unit && sy < v.h - unit;
      }));
      // nor is it to go where there is only the way back
      const at = new Map(cells.map(([x, z], n) => [`${x} ${z}`, n]));
      const ends = (n: number) => { const [x, z] = cells[n]; return [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]].filter(([p, q]) => seen.has(at.get(`${p} ${q}`) ?? -1)).length < 2; };
      for (let was = -1; was !== seen.size;) { was = seen.size; for (const n of seen) if (ends(n)) seen.delete(n); }
      ways = paths(cells, chance, seen);
      const own = new Set(ways.inside);
      for (const n of seen) if (!own.has(n)) seen.delete(n);
      walls = [];
      // it has none round the outside: it goes on past what is seen of it
      for (const n of ways.inside) for (const flat of [true, false]) {
        const [x, z] = cells[n], b = flat ? ways.find(x, z - 1) : ways.find(x - 1, z);
        if (b !== undefined && own.has(b)) walls.push({ x, z, flat, a: n, b, up: ways.joined(n, b) ? 0 : 1 });
      }
      // no wall is cast in more pieces than one, and the last is what goes through them
      told = new Float32Array((walls.length + 1) * world.fields);
      [moving, standing, dots, pointed, wanted] = [[], undefined, [], undefined, undefined];
      [now, turn, gone, been] = [0, EVERY, 0, new Float64Array(cells.length)];
      const all = [...seen];
      if (all.length) {
        from = all[all.length >> 1];
        [to] = ways.from(from);
        for (let t = 0; t < BEFORE; t += 0.05) step(0.05);
      }
      world.resize(v, unit, grid);
    },
    frame(v, dt) {
      const [px, pz] = look.floor(v, unit, ...v.pointer), under = v.near > 0.5 ? ways.find(Math.floor(px), Math.floor(pz)) : undefined;
      // it comes once to where it is pointed, and then goes on
      if (under !== pointed) { pointed = under; wanted = under !== undefined && seen.has(under) ? under : undefined; }
      step(dt);

      let count = (standing ??= cast());
      for (const { x, z, flat, up } of moving) if (up > 0) {
        const h = HIGH * up * up * (3 - 2 * up), long = 1 - 2 * HALF;
        count = put(count, flat ? x + HALF : x - HALF, flat ? z - HALF : z + HALF, flat ? long : 2 * HALF, flat ? 2 * HALF : long, h);
      }
      if (!seen.size) { world.draw(v, { told, count }); return; }
      const [x, z] = spot(gone);
      count = put(count, x - BLOCK / 2, z - BLOCK / 2, BLOCK, BLOCK, BLOCK, 1);
      for (let i = 0; i < dots.length; i += 3) {
        spots[i] = dots[i]; spots[i + 1] = dots[i + 1]; spots[i + 2] = 1 - (now - dots[i + 2]) / FADES;
      }
      world.draw(v, { told, count, dots: { told: spots, count: dots.length / 3 } });
    },
  };
};
