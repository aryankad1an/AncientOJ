/** One row of concrete slabs across the page. A slow wave goes along it: each leans over and stands up again, and wears the accent while it is down. */
import { camera } from "./blocks";
import { concrete } from "./concrete";
import type { MakeScene } from "./stage";
import { sunlit } from "./sunlit";

const look = camera(-34, 44);
/** How thick, wide and high a slab is, and how far it is on the page from one to the next, in cells. */
const THICK = 0.3, WIDE = 3, HIGH = 3, APART = 1.5;
/** How far one leans, in radians, and how much further by the pointer. */
const LEAN = 0.95, PUSH = 0.35;
/** Slabs from one wave to the next, and seconds between them. */
const LONG = 17, EVERY = 9;

/** How far over a slab is, 0 to 1. */
const lean = (n: number, t: number) => (0.5 + 0.5 * Math.cos(2 * Math.PI * (n / LONG - t / EVERY))) ** 3;

export const leaves: MakeScene = (gl) => {
  const world = sunlit(gl, look, concrete, { top: HIGH, sun: [-0.5, 0.72, 0.3] });
  let unit = 1, row: { n: number; x: number; z: number; sx: number }[] = [], told = new Float32Array(0);

  return {
    resize(v) {
      unit = v.w < 720 ? 20 : 27;
      row = [];
      // its middle is in the middle of the page, whichever way the floor lies
      const down = v.h / 2 + (HIGH * look.U[1] * unit) / 2;
      for (let n = 0, sx = v.w + 2 * unit; sx > 0; n--, sx -= APART * unit) {
        const [x, mid] = look.floor(v, unit, sx, down), z = mid - WIDE / 2;
        if ([0, WIDE].some((d) => look.room(v, unit, x, z + d) < HIGH)) break;
        row.push({ n, x, z, sx });
      }
      told = new Float32Array(row.length * world.fields);
      world.resize(v, unit, look.grid(v, unit, HIGH));
    },
    frame(v) {
      row.forEach(({ n, x, z, sx }, i) => {
        const over = lean(n, v.t), by = v.near * Math.exp(-(((sx - v.pointer[0]) / (5 * unit)) ** 2));
        told.set([x, z, THICK, WIDE, HIGH, 1, 0, LEAN * over + PUSH * by * (1 - over), Math.max(0, over - 0.55) / 0.45, 0.5], i * world.fields);
      });
      world.tell(told);
      world.draw(v, { count: row.length });
    },
  };
};
