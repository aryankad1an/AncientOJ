/** A solid mass is dug into a maze, the longest way through it is lit, and it closes again. */
import { FIELDS, blocks, camera, type Grid } from "./blocks";
import { maze } from "./maze";
import type { MakeScene } from "./stage";

const HEIGHT = 1.15;
const look = camera(40, 50);
/** Seconds to dig the whole of it, whatever its size, and to light the way. */
const DIGGING = 13, LIGHTING = 5;
/** Seconds the answer stands, and cells a second the closing travels. */
const STANDING = 7, CLOSING = 17;

export const labyrinth: MakeScene = (gl) => {
  const draw = blocks(gl, look, { top: 2, grain: 0 });
  let unit = 27, grid: Grid, usable = new Uint8Array(0), boxes = new Float32Array(0);
  /** for each cell: its height, where that is going, its accent, where that is going, and how long it waits */
  let h: Float32Array, to: Float32Array, hot: Float32Array, heat: Float32Array, wait: Float32Array;
  let dug: ReturnType<typeof maze>, phase: "dig" | "light" | "stand" | "close" = "dig";
  let since = 0, due = 0, lit = 0, path: number[] = [];

  const sink = (cells: number[]) => { for (const i of cells) { to[i] = 0; wait[i] = 0; heat[i] = 1; } };
  const light = (i: number) => { heat[i] = 1; to[i] = 0.28; };
  const go = (next: typeof phase) => { phase = next; since = 0; };
  const begin = () => {
    dug = maze({ nx: grid.nx, nz: grid.nz, usable });
    due = lit = 0;
    path = [];
    go("dig");
  };
  const finish = () => { sink(dug.join()); path = dug.longest(); };

  const advance = (dt: number) => {
    since += dt;
    if (phase === "dig") {
      for (due += (dt * dug.rooms.length) / dug.diggers / DIGGING; due >= 1; due--) {
        const cells = dug.step();
        sink(cells);
        if (!cells.length) { finish(); return go("light"); }
      }
    } else if (phase === "light") {
      const upto = Math.min(path.length, Math.floor(((since - 0.7) / LIGHTING) * path.length));
      for (; lit < upto; lit++) light(path[lit]);
      if (lit >= path.length) go("stand");
    } else if (phase === "stand" && since > STANDING) {
      const from = path[path.length - 1] ?? 0, far = (i: number) => Math.hypot((i % grid.nx) - (from % grid.nx), Math.floor(i / grid.nx) - Math.floor(from / grid.nx));
      dug.open.forEach((on, i) => { if (on) { to[i] = HEIGHT; heat[i] = 0; wait[i] = far(i) / CLOSING; } });
      go("close");
    } else if (phase === "close" && since > 1.5 && h.every((now, i) => now === to[i])) begin();
  };

  return {
    resize(v) {
      unit = v.w < 720 ? 20 : 27;
      grid = look.grid(v, unit, HEIGHT);
      const { x0, z0, nx, nz } = grid, n = nx * nz;
      [h, to, hot, heat, wait] = Array.from({ length: 5 }, () => new Float32Array(n));
      usable = new Uint8Array(n);
      boxes = new Float32Array(n * FIELDS);
      for (let i = 0; i < n; i++) {
        const x = (i % nx) + x0, z = Math.floor(i / nx) + z0, m = unit * 1.5;
        const [sx, sy] = look.seen(v, unit, x + 0.5, z + 0.5);
        const clear = sy < v.end && Math.min(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([p, q]) => look.room(v, unit, x + p, z + q))) > HEIGHT;
        usable[i] = clear && sx > -m && sx < v.w + m && sy > -m && sy < v.h + 2 * m ? 1 : 0;
        to[i] = clear ? HEIGHT : 0;
        boxes.set([x, z, 1, 1], i * FIELDS);
      }
      begin();
      // it opens on work already under way; for somebody who asked for no motion, on the answer
      if (v.still) {
        for (let cells = dug.step(); cells.length; cells = dug.step()) sink(cells);
        finish();
        heat.fill(0);
        path.forEach(light);
        hot.set(heat);
      } else advance(1.6);
      h.set(to);
    },
    frame(v, dt) {
      if (!v.still) advance(dt);
      const cooling = phase === "dig" || phase === "close" || lit === 0;
      for (let i = 0; i < h.length; i++) {
        if (wait[i] > 0) wait[i] -= dt;
        else if (h[i] !== to[i]) {
          const gap = to[i] - h[i];
          h[i] += Math.sign(gap) * Math.min(Math.abs(gap), Math.min(3.4, Math.abs(gap) * 9 + 0.05) * dt);
        }
        // where a digger has been cools behind it
        if (!v.still) {
          if (cooling && heat[i] > 0) heat[i] = Math.max(0, heat[i] - dt * 1.5);
          hot[i] += (heat[i] - hot[i]) * Math.min(1, dt * (phase === "close" ? 3 : 14));
        }
        boxes[i * FIELDS + 4] = h[i];
        boxes[i * FIELDS + 5] = hot[i];
      }
      draw(v, unit, grid, boxes);
    },
  };
};
