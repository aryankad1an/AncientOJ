/** A few blocks of concrete in a row. One slow swell goes along them, and the one it lifts wears the accent. */
import { camera } from "./blocks";
import { concrete } from "./concrete";
import type { MakeScene } from "./stage";
import { sunlit } from "./sunlit";

const look = camera(36, 42);
/** How wide a block is, how high it stands at rest and lifted, and how far it is on the page from one to the next, in cells. */
const WIDE = 2, REST = 0.6, HIGH = 2.6, APART = 4.6;
/** Blocks from one swell to the next, and seconds between them. */
const LONG = 7, EVERY = 16;

/** How far a block is lifted, 0 to 1. */
const lift = (n: number, t: number) => (0.5 + 0.5 * Math.cos(2 * Math.PI * (n / LONG - t / EVERY))) ** 3;

export const swell: MakeScene = (gl) => {
  const world = sunlit(gl, look, concrete, { top: HIGH, sun: [-0.66, 0.6, 0.36] });
  let row: { n: number; x: number; z: number }[] = [], told = new Float32Array(0);

  return {
    resize(v) {
      const unit = v.w < 720 ? 13 : 28;
      row = [];
      // their feet are a little below the middle of the page, whichever way the floor lies
      const down = v.h / 2 + 0.7 * unit;
      for (let n = 0, sx = v.w - 2.6 * unit; sx > 0; n--, sx -= APART * unit) {
        const [mx, mz] = look.floor(v, unit, sx, down), x = mx - WIDE / 2, z = mz - WIDE / 2;
        if ([0, WIDE].some((i) => [0, WIDE].some((j) => look.room(v, unit, x + i, z + j) < HIGH))) break;
        row.push({ n, x, z });
      }
      told = new Float32Array(row.length * world.fields);
      world.resize(v, unit, look.grid(v, unit, HIGH));
    },
    frame(v) {
      row.forEach(({ n, x, z }, i) => {
        // the first swell is under way when somebody comes
        const up = lift(n + 3, v.t);
        told.set([x, z, WIDE, WIDE, REST + (HIGH - REST) * up, 0, 0, 0, Math.max(0, up - 0.35) / 0.65, 0.5], i * world.fields);
      });
      world.tell(told);
      world.draw(v, { count: row.length });
    },
  };
};
