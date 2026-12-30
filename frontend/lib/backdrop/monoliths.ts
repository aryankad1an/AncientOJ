/** Concrete monoliths that topple end over end across an open floor, each leaving a print where it stood. */
import { camera } from "./blocks";
import { concrete } from "./concrete";
import { TOP, WAYS, crowd } from "./crowd";
import type { MakeScene } from "./stage";
import { sunlit } from "./sunlit";

const look = camera(30, 40);
/** Seconds that have gone by before anybody looks, so that there is something under way, and prints on the floor. */
const BEFORE = 12;
const STEP = 1 / 20;
const NOBODY = { x: 0, z: 0, near: 0 };
/** It is pushed over slowly, and falls the rest of the way. */
const fall = (k: number) => k * k * (0.35 + 0.65 * k);

export const monoliths: MakeScene = (gl) => {
  const world = sunlit(gl, look, concrete, { top: TOP, sun: [-0.66, 0.6, 0.36] });
  let px = 40, all: ReturnType<typeof crowd>, told = new Float32Array(0);

  return {
    resize(v) {
      px = v.w < 720 ? 28 : v.h < 300 ? 32 : 42;
      const grid = look.grid(v, px, TOP);
      // the corner of a cell that comes nearest the words settles how high something may stand in it
      all = crowd(grid, (x, z) => Math.min(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => look.room(v, px, x + i, z + j))));
      for (let t = 0; t < BEFORE; t += STEP) all.step(STEP, NOBODY);
      told = new Float32Array(all.blocks.length * world.fields);
      world.resize(v, px, grid);
    },
    frame(v, dt) {
      const [x, z] = look.floor(v, px, v.pointer[0], v.pointer[1]);
      all.step(dt, { x, z, near: v.near });
      all.blocks.forEach((b, i) => {
        const [dx, dz] = WAYS[b.way];
        told.set([b.x, b.z, b.w, b.d, b.h, dx, dz, (fall(b.over) * Math.PI) / 2, b.hot ? 1 : 0, b.tone], i * world.fields);
      });
      world.tell(told);
      world.draw(v, { count: all.blocks.length, prints: all.prints });
    },
  };
};
