/** A low maze, and a block in the accent that finds its way through it. Where it arrives, some of the walls change places. */
import { camera, type Grid } from "./blocks";
import { concrete } from "./concrete";
import { hash } from "./noise";
import { paths, type Cell } from "./paths";
import { prints } from "./prints";
import type { MakeScene } from "./stage";
import { sunlit } from "./sunlit";

const look = camera(24, 56);
/** How high the walls are and half how thick, and the size of what goes through. */
const HIGH = 0.46, HALF = 0.11, BLOCK = 0.42;
/** Cells in a second, seconds to look around on arriving, and until a print has faded. */
const PACE = 5.5, REST = 1.1, FADES = 5;
/** Walls that change places at a time, and how fast they go up and down. */
const CHANGES = 5, MOVES = 1.6;
/** Cells to go at the least, where there are any that far. */
const FAR = 14;

/** A place for a wall, along x or z from a corner of the cells; the cells on its two sides, and how much of it is up. */
interface Wall { x: number; z: number; flat: boolean; a?: number; b?: number; up: number }

export const maze: MakeScene = (gl) => {
  const world = sunlit(gl, look, concrete, { top: BLOCK, sun: [-0.45, 0.7, 0.4] });
  let grid: Grid = { x0: 0, z0: 0, nx: 0, nz: 0 }, unit = 1, drawn = 0;
  let cells: Cell[] = [], ways = paths([], () => 0), walls: Wall[] = [], marks = prints(grid, FADES), seen = new Set<number>(), targets: number[] = [];
  /** The walls on their way up or down, and whether any was told to go since they were looked for. */
  let moving: Wall[] = [], changed = false;
  /** What is told of the walls that are up, first of all, and how many that takes; none, once they are others. */
  let told = new Float32Array(0), standing: number | undefined;
  let route: number[] = [], gone = 0, rest = 0;
  const chance = () => hash(++drawn, 4, 7);
  const stands = ({ a, b }: Wall) => a === undefined || b === undefined || !ways.joined(a, b);
  const put = (i: number, x: number, z: number, w: number, d: number, h: number, hot = 0) => {
    const o = i * world.fields;
    told[o] = x; told[o + 1] = z; told[o + 2] = w; told[o + 3] = d; told[o + 4] = h; told[o + 8] = hot; told[o + 9] = 0.5;
    return i + 1;
  };

  /** Somewhere else in sight, a good way off. */
  const onward = (from: number) => {
    const { steps, home } = ways.flood(from);
    let best = from;
    for (let i = 0; i < 24 && steps(best) < FAR && targets.length; i++) {
      const to = targets[Math.floor(chance() * targets.length)];
      if (steps(to) > steps(best)) best = to;
    }
    return home(best).reverse();
  };

  const step = (dt: number, wanted: number | undefined) => {
    marks.fade(dt);
    if (changed) { moving = walls.filter((w) => w.up !== (stands(w) ? 1 : 0)); changed = false; }
    if (moving.length) {
      for (const w of moving) {
        const was = w.up, up = stands(w);
        w.up = Math.min(1, Math.max(0, was + (up ? dt : -dt) * MOVES));
        if ((was === 1) !== (w.up === 1)) standing = undefined;
      }
      moving = moving.filter((w) => w.up !== (stands(w) ? 1 : 0));
    }
    if (!route.length) return;
    // it goes where it is pointed, from the cell it is coming to
    if (wanted !== undefined && wanted !== route.at(-1)) {
      const on = Math.min(route.length - 1, Math.ceil(gone));
      route = [...route.slice(Math.max(0, on - 1), on), ...ways.way(route[on], wanted)];
      gone = on ? gone - on + 1 : 0;
      rest = 0;
    }
    const last = route.length - 1;
    if (gone < last) {
      gone = Math.min(last, gone + dt * PACE);
      if (gone === last && wanted === undefined) { for (let i = 0; i < CHANGES; i++) ways.change(); changed = true; }
    } else if (wanted === undefined && (rest += dt) > REST) [route, gone, rest] = [onward(route[last]), 0, 0];
    const [x, z] = cells[route[Math.floor(gone)]];
    marks.put((z - grid.z0) * grid.nx + x - grid.x0, true);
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
      ways = paths(cells, chance);
      targets = ways.inside.filter((n) => {
        const [sx, sy] = look.seen(v, unit, cells[n][0] + 0.5, cells[n][1] + 0.5);
        return sx > unit && sx < v.w - unit && sy > unit && sy < v.h - unit;
      });
      seen = new Set(targets);
      walls = [];
      const own = new Set(ways.inside);
      for (const n of ways.inside) {
        const [x, z] = cells[n], beside = (dx: number, dz: number) => { const m = ways.find(x + dx, z + dz); return m !== undefined && own.has(m) ? m : undefined; };
        walls.push({ x, z, flat: true, a: n, b: beside(0, -1), up: 0 }, { x, z, flat: false, a: n, b: beside(-1, 0), up: 0 });
        if (beside(0, 1) === undefined) walls.push({ x, z: z + 1, flat: true, a: n, up: 0 });
        if (beside(1, 0) === undefined) walls.push({ x: x + 1, z, flat: false, a: n, up: 0 });
      }
      for (const w of walls) w.up = stands(w) ? 1 : 0;
      [moving, changed, standing] = [[], false, undefined];
      // no wall is cast in more pieces than one, and the last is what goes through them
      told = new Float32Array((walls.length + 1) * world.fields);
      marks = prints(grid, FADES);
      [route, gone, rest] = [targets.length ? onward(targets[targets.length >> 1]) : [], 0, 0];
      // it is on its way already
      const under = Math.max(0, (route.length - 1) / PACE) * 0.6;
      for (let t = 0; t < under; t += 0.05) step(0.05, undefined);
      world.resize(v, unit, grid);
    },
    frame(v, dt) {
      const [px, pz] = look.floor(v, unit, ...v.pointer), under = v.near > 0.5 ? ways.find(Math.floor(px), Math.floor(pz)) : undefined;
      step(dt, under !== undefined && seen.has(under) ? under : undefined);

      let count = (standing ??= cast());
      for (const { x, z, flat, up } of moving) if (up > 0) {
        const h = HIGH * up * up * (3 - 2 * up), long = 1 - 2 * HALF;
        count = put(count, flat ? x + HALF : x - HALF, flat ? z - HALF : z + HALF, flat ? long : 2 * HALF, flat ? 2 * HALF : long, h);
      }
      if (route.length) {
        const i = Math.floor(gone), t = gone - i, a = cells[route[i]], b = cells[route[Math.min(i + 1, route.length - 1)]], mid = (1 - BLOCK) / 2;
        count = put(count, a[0] + (b[0] - a[0]) * t + mid, a[1] + (b[1] - a[1]) * t + mid, BLOCK, BLOCK, BLOCK, 1);
      }
      world.draw(v, { told, count, prints: marks.take() });
    },
  };
};
