/** Ranks of concrete columns, each putting itself in order: what is taken out to be put back wears the accent, and leaves its way along the aisle on the floor. */
import { camera } from "./blocks";
import { concrete } from "./concrete";
import { hash } from "./noise";
import { TOP, places, rank, type Place } from "./sorting";
import type { MakeScene } from "./stage";
import { sunlit } from "./sunlit";

const look = camera(17, 42);
const STEP = 1 / 20;
/** Seconds until a print is gone. */
const FADES = 3.5;
/** The seconds that have gone by for a rank before anybody looks: each is somewhere else in its work. */
const BEFORE = 26;
/** How far the pointer is felt, in cells, and how much faster a rank goes under it. */
const REACH = 7, HURRY = 3;

export const ranks: MakeScene = (gl) => {
  const world = sunlit(gl, look, concrete, { top: TOP, sun: [-0.66, 0.6, 0.36] });
  let px = 32, all: (Place & ReturnType<typeof rank>)[] = [], count = 0;
  let grid = { x0: 0, z0: 0, nx: 0, nz: 0 }, told = new Float32Array(0), prints = new Float32Array(0);

  return {
    resize(v) {
      px = v.w < 720 ? 22 : v.h < 300 ? 27 : 36;
      grid = look.grid(v, px, TOP);
      const tall = TOP * px * look.U[1];
      const fits = (x: number, z: number) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([i, j]) => {
        const [sx, sy] = look.seen(v, px, x + i, z + j);
        return sx > -px && sx < v.w + px && sy > 0 && sy < v.h + tall && look.room(v, px, x + i, z + j) >= TOP;
      });
      all = places(grid, fits).map((p) => {
        const r = rank(p.n, p.x * 31 + p.z);
        for (let t = hash(p.x, p.z, 7) * BEFORE; t > 0; t -= STEP) r.step(STEP);
        return { ...p, ...r };
      });
      count = all.reduce((sum, r) => sum + r.n, 0);
      told = new Float32Array(count * world.fields);
      prints = new Float32Array(grid.nx * grid.nz * 2);
      world.resize(v, px, grid);
    },
    frame(v, dt) {
      const [px_, pz] = look.floor(v, px, v.pointer[0], v.pointer[1]);
      for (let i = 0; i < prints.length; i++) prints[i] = Math.max(0, prints[i] - dt / FADES);
      let i = 0;
      for (const r of all) {
        const off = Math.hypot(Math.max(r.x - px_, 0, px_ - r.x - r.n), r.z - pz);
        r.step(dt * (1 + HURRY * v.near * Math.max(0, 1 - off / REACH)));
        const c = r.out();
        if (c && c.out > 0.9) prints[((r.z + 1 - grid.z0) * grid.nx + r.x + Math.round(c.x) - grid.x0) * 2 + 1] = 1;
        for (const k of r.columns) told.set([r.x + k.x, r.z + k.out, 1, 1, k.h, 1, 0, 0, k.hot, k.tone], i++ * world.fields);
      }
      world.tell(told);
      world.draw(v, { count, prints });
    },
  };
};
