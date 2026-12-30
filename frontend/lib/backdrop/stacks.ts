/** Slabs of concrete that drop onto the squares of the floor, bounce, and make stacks of every size. What is moving wears the accent. */
import { camera } from "./blocks";
import { concrete } from "./concrete";
import { piles, type Cell } from "./piles";
import type { MakeScene } from "./stage";
import { sunlit } from "./sunlit";

const look = camera(36, 42);
/** What no stack is higher than, and the joint left around a slab. */
const TOP = 3.5, JOINT = 0.04;
/** Clear floor beside the words, in px, and seconds it has been going on when somebody comes. */
const MARGIN = 14, BEFORE = 130;

export const stacks: MakeScene = (gl) => {
  const world = sunlit(gl, look, concrete, { top: TOP, sun: [-0.66, 1.2, 0.36] });
  let heap = piles([], { cover: 0, every: 1 }), told = new Float32Array(0);

  return {
    resize(v) {
      const unit = v.w < 720 ? 14 : 26, up = unit * look.U[1], g = look.grid(v, unit, 2), cells: Cell[] = [];
      for (let z = g.z0; z < g.z0 + g.nz; z++) for (let x = g.x0; x < g.x0 + g.nx; x++) {
        const corners = [0, 1].flatMap((i) => [0, 1].map((j) => look.seen(v, unit, x + i, z + j)));
        // they come down from above, so what lies over a word or under one is no place for them
        const clear = corners.every(([sx, sy]) => sx > 0 && sx < v.w && sy < v.h - 4 && v.words.every(([l, , r]) => sx < l - MARGIN || sx > r + MARGIN));
        const far = corners.map(([, sy]) => sy / up), high = Math.min(...far) - 0.6;
        if (clear && high > 0.5) cells.push({ x, z, high, sky: Math.max(...far) + 0.2 });
      }
      heap = piles(cells, { cover: 0.27, every: Math.max(0.95, 90 / cells.length) });
      heap.step(BEFORE);
      // those on their way down are seen above their own cells
      world.resize(v, unit, g, cells.flatMap(({ x, z, sky }) => [[x, sky, z], [x + 1, sky, z], [x, sky, z + 1], [x + 1, sky, z + 1]]));
    },
    frame(v, dt) {
      heap.step(dt);
      let count = 0;
      for (const s of heap.stacks) count += s.slabs.length;
      if (told.length < count * world.fields) told = new Float32Array(count * 2 * world.fields);
      let o = 0;
      for (const s of heap.stacks) for (let i = 0; i < s.slabs.length; i++) {
        const b = s.slabs[i], y = heap.height(s, i), rest = heap.rest(b);
        told[o] = s.x + JOINT; told[o + 1] = s.z + JOINT; told[o + 2] = s.w - 2 * JOINT; told[o + 3] = s.d - 2 * JOINT;
        // what has gone into the floor is not drawn
        told[o + 4] = Math.max(0, b.thick + Math.min(0, y)); told[o + 10] = Math.max(0, y);
        told[o + 8] = rest ? Math.max(0, 1 - rest / 1.6) : 1; told[o + 9] = b.tone;
        o += world.fields;
      }
      world.draw(v, { told, count });
    },
  };
};
