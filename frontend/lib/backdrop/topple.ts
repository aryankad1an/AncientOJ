/** Square slabs of concrete, dropped on the squares of the floor until their piles topple over. What is moving wears the accent. */
import { camera } from "./blocks";
import { concrete } from "./concrete";
import { DROP, THIN, piles } from "./piles";
import type { MakeScene } from "./stage";
import { sunlit } from "./sunlit";

const look = camera(36, 42);
/** How wide a slab is, in cells of the floor, and the joint left around it. */
const WIDE = 2, JOINT = 0.05;
/** Clear floor beside the words, in px, and seconds it has been going on when somebody comes. */
const MARGIN = 16, BEFORE = 45;

export const topple: MakeScene = (gl) => {
  const world = sunlit(gl, look, concrete, { top: DROP + THIN, sun: [-0.66, 0.6, 0.36] });
  let heap = piles([], { most: 0, every: 1 });

  return {
    resize(v) {
      const unit = v.w < 720 ? 13 : 25, g = look.grid(v, unit, 2), spots: [number, number][] = [];
      for (let z = Math.floor(g.z0 / WIDE); z * WIDE < g.z0 + g.nz; z++) for (let x = Math.floor(g.x0 / WIDE); x * WIDE < g.x0 + g.nx; x++) {
        const corners = [0, 1].flatMap((i) => [0, 1].map((j) => look.seen(v, unit, (x + i) * WIDE, (z + j) * WIDE)));
        // they come down from above, so what lies over a word or under one is no place for them
        const clear = corners.every(([sx, sy]) => sx > 0 && sx < v.w && sy > unit && sy < v.h && v.words.every(([l, , r]) => sx < l - MARGIN || sx > r + MARGIN));
        if (clear) spots.push([x, z]);
      }
      heap = piles(spots, { most: spots.length * 1.3, every: Math.max(0.42, 11 / spots.length) });
      for (let t = 0; t < BEFORE; t += 1 / 30) heap.step(1 / 30);
      world.resize(v, unit, g);
    },
    frame(v, dt) {
      heap.step(dt);
      const told: number[] = [];
      for (const s of heap.squares) for (const b of s.pile) {
        const { x, z } = b.over?.from ?? s, low = Math.max(0, b.y), side = WIDE - 2 * JOINT, hot = b.rest ? Math.max(0, 1 - b.rest / 1.6) : 1;
        // what has gone into the floor is not drawn
        told.push(x * WIDE + JOINT, z * WIDE + JOINT, side, side, THIN + Math.min(0, b.y), b.over?.dx ?? 0, b.over?.dz ?? 0, b.over?.angle ?? 0, hot, b.tone, low);
      }
      world.tell(new Float32Array(told));
      world.draw(v, { count: told.length / world.fields });
    },
  };
};
