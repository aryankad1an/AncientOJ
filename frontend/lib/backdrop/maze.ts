/** A low maze, and a block in the accent that finds its way through it. Where it arrives, some of the walls change places. */
import { camera, type Grid } from "./blocks";
import { concrete } from "./concrete";
import { hash } from "./noise";
import { paths, type Cell } from "./paths";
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
  let cells: Cell[] = [], ways = paths([], () => 0), walls: Wall[] = [], prints = new Float32Array(0), seen: number[] = [];
  let route: number[] = [], gone = 0, rest = 0;
  const chance = () => hash(++drawn, 4, 7);
  const stands = ({ a, b }: Wall) => a === undefined || b === undefined || !ways.joined(a, b);
  const print = (n: number) => { prints[((cells[n][1] - grid.z0) * grid.nx + cells[n][0] - grid.x0) * 2 + 1] = 1; };

  /** Somewhere else in sight, a good way off. */
  const onward = (from: number) => {
    let best = [from];
    for (let i = 0; i < 24 && best.length <= FAR && seen.length; i++) {
      const line = ways.way(from, seen[Math.floor(chance() * seen.length)]);
      if (line.length > best.length) best = line;
    }
    return best;
  };

  const step = (dt: number, wanted: number | undefined) => {
    for (let i = 0; i < prints.length; i++) prints[i] = Math.max(0, prints[i] - dt / FADES);
    for (const w of walls) w.up = Math.min(1, Math.max(0, w.up + (stands(w) ? dt : -dt) * MOVES));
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
      if (gone === last && wanted === undefined) for (let i = 0; i < CHANGES; i++) ways.change();
    } else if (wanted === undefined && (rest += dt) > REST) [route, gone, rest] = [onward(route[last]), 0, 0];
    print(route[Math.floor(gone)]);
  };

  return {
    resize(v) {
      unit = v.w < 720 ? 22 : 30;
      grid = look.grid(v, unit, BLOCK);
      cells = [];
      for (let z = grid.z0; z < grid.z0 + grid.nz; z++) for (let x = grid.x0; x < grid.x0 + grid.nx; x++) {
        const [sx, sy] = look.seen(v, unit, x + 0.5, z + 0.5);
        if (sx < -unit || sx > v.w + unit || sy < -unit || sy > v.h + unit) continue;
        if ([0, 1].every((dx) => [0, 1].every((dz) => look.room(v, unit, x + dx, z + dz) > HIGH))) cells.push([x, z]);
      }
      ways = paths(cells, chance);
      seen = ways.inside.filter((n) => {
        const [sx, sy] = look.seen(v, unit, cells[n][0] + 0.5, cells[n][1] + 0.5);
        return sx > unit && sx < v.w - unit && sy > unit && sy < v.h - unit;
      });
      walls = [];
      const own = new Set(ways.inside);
      for (const n of ways.inside) {
        const [x, z] = cells[n], beside = (dx: number, dz: number) => { const m = ways.find(x + dx, z + dz); return m !== undefined && own.has(m) ? m : undefined; };
        walls.push({ x, z, flat: true, a: n, b: beside(0, -1), up: 0 }, { x, z, flat: false, a: n, b: beside(-1, 0), up: 0 });
        if (beside(0, 1) === undefined) walls.push({ x, z: z + 1, flat: true, a: n, up: 0 });
        if (beside(1, 0) === undefined) walls.push({ x: x + 1, z, flat: false, a: n, up: 0 });
      }
      for (const w of walls) w.up = stands(w) ? 1 : 0;
      prints = new Float32Array(grid.nx * grid.nz * 2);
      [route, gone, rest] = [seen.length ? onward(seen[seen.length >> 1]) : [], 0, 0];
      // it is on its way already
      const under = Math.max(0, (route.length - 1) / PACE) * 0.6;
      for (let t = 0; t < under; t += 0.05) step(0.05, undefined);
      world.resize(v, unit, grid);
    },
    frame(v, dt) {
      const [px, pz] = look.floor(v, unit, ...v.pointer), under = v.near > 0.5 ? ways.find(Math.floor(px), Math.floor(pz)) : undefined;
      step(dt, under !== undefined && seen.includes(under) ? under : undefined);

      const told: number[] = [], full = new Map<string, Wall>(), corners = new Set<string>();
      const put = (x: number, z: number, w: number, d: number, h: number, hot = 0) => told.push(x, z, w, d, h, 0, 0, 0, hot, 0.5, 0);
      for (const w of walls) if (w.up === 1) full.set(`${w.x} ${w.z} ${w.flat}`, w);
      // walls in a line are cast in one piece, and those across it stop at its side
      for (const flat of [true, false]) for (const w of full.values()) {
        const [dx, dz] = flat ? [1, 0] : [0, 1];
        if (w.flat !== flat || full.has(`${w.x - dx} ${w.z - dz} ${flat}`)) continue;
        let n = 1;
        while (full.has(`${w.x + n * dx} ${w.z + n * dz} ${flat}`)) n++;
        if (flat) {
          for (let i = 0; i <= n; i++) corners.add(`${w.x + i} ${w.z}`);
          put(w.x - HALF, w.z - HALF, n + 2 * HALF, 2 * HALF, HIGH);
        } else for (let i = 0, from = 0; i <= n; i++) {
          const met = corners.has(`${w.x} ${w.z + i}`);
          if (!met && i < n) continue;
          const a = w.z + from + (corners.has(`${w.x} ${w.z + from}`) ? HALF : -HALF), b = w.z + i + (met ? -HALF : HALF);
          if (b > a) put(w.x - HALF, a, 2 * HALF, b - a, HIGH);
          from = i;
        }
      }
      for (const { x, z, flat, up } of walls) if (up > 0 && up < 1) {
        const h = HIGH * up * up * (3 - 2 * up), long = 1 - 2 * HALF;
        put(flat ? x + HALF : x - HALF, flat ? z - HALF : z + HALF, flat ? long : 2 * HALF, flat ? 2 * HALF : long, h);
      }
      if (route.length) {
        const i = Math.floor(gone), t = gone - i, a = cells[route[i]], b = cells[route[Math.min(i + 1, route.length - 1)]], mid = (1 - BLOCK) / 2;
        put(a[0] + (b[0] - a[0]) * t + mid, a[1] + (b[1] - a[1]) * t + mid, BLOCK, BLOCK, BLOCK, 1);
      }
      world.tell(Float32Array.from(told));
      world.draw(v, { count: told.length / world.fields, prints });
    },
  };
};
