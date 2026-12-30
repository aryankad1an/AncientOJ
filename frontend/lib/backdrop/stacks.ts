/** Slabs of concrete that drop onto the squares of the floor, bounce, and make stacks of every size. What is moving wears the accent. */
import { camera } from "./blocks";
import { concrete } from "./concrete";
import { piles, type Cell } from "./piles";
import type { MakeScene } from "./stage";
import { sunlit } from "./sunlit";

const look = camera(36, 42);
/** How high up there is still something to see, in cells of the floor, and the joint left around a slab. */
const TOP = 13, JOINT = 0.04;
/** Clear floor beside the words, in px, and seconds it has been going on when somebody comes. */
const MARGIN = 14, BEFORE = 40;

export const stacks: MakeScene = (gl) => {
  const world = sunlit(gl, look, concrete, { top: TOP, sun: [-0.66, 0.6, 0.36] });
  let heap = piles([], { cover: 0, every: 1 });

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
      heap = piles(cells, { cover: 0.27, every: Math.max(0.3, 26 / cells.length) });
      heap.step(BEFORE);
      world.resize(v, unit, g);
    },
    frame(v, dt) {
      heap.step(dt);
      const told: number[] = [];
      for (const s of heap.stacks) for (const b of s.slabs) {
        // what has gone into the floor is not drawn
        told.push(s.x + JOINT, s.z + JOINT, s.w - 2 * JOINT, s.d - 2 * JOINT, b.thick + Math.min(0, b.y), 0, 0, 0, b.rest ? Math.max(0, 1 - b.rest / 1.6) : 1, b.tone, Math.max(0, b.y));
      }
      world.tell(new Float32Array(told));
      world.draw(v, { count: told.length / world.fields });
    },
  };
};
