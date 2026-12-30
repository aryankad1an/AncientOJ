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
      all = crowd(grid, look.rooms(v, px, grid));
      for (let t = 0; t < BEFORE; t += STEP) all.step(STEP, NOBODY);
      told = new Float32Array(all.blocks.length * world.fields);
      world.resize(v, px, grid);
    },
    frame(v, dt) {
      const [x, z] = look.floor(v, px, v.pointer[0], v.pointer[1]);
      all.step(dt, { x, z, near: v.near });
      // they were put down from the far side on, and what is near is to be drawn first
      let o = told.length;
      for (const b of all.blocks) {
        o -= world.fields;
        const [dx, dz] = WAYS[b.way];
        told[o] = b.x; told[o + 1] = b.z; told[o + 2] = b.w; told[o + 3] = b.d;
        told[o + 4] = b.h; told[o + 5] = dx; told[o + 6] = dz; told[o + 7] = (fall(b.over) * Math.PI) / 2;
        told[o + 8] = b.hot ? 1 : 0; told[o + 9] = b.tone;
      }
      world.draw(v, { told, count: all.blocks.length, prints: all.marks.take() });
    },
  };
};
