/** Concrete slabs of uneven size, pushed up out of the page and let down again. */
import { FIELDS, blocks, camera, type Grid } from "./blocks";
import type { MakeScene } from "./stage";

const TOP = 7;
const look = camera(38, 36);

const frac = (n: number) => n - Math.floor(n);
const hash = (x: number, y: number, s: number) => frac(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Smooth noise in three directions, 0 to 1. */
function noise(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x - i), v = s(y - j);
  const layer = (q: number) => mix(mix(hash(i, j, q), hash(i + 1, j, q), u), mix(hash(i, j + 1, q), hash(i + 1, j + 1, q), u), v);
  return mix(layer(k), layer(k + 1), s(z - k));
}

interface Slab { x: number; z: number; w: number; d: number; h: number; room: number; own: number; hot: boolean }

export const slabs: MakeScene = (gl) => {
  const draw = blocks(gl, look, { top: TOP, grain: 1 });
  let unit = 40, grid: Grid, all: Slab[] = [], boxes = new Float32Array(0), fresh = true;

  return {
    resize(v) {
      unit = v.w < 720 ? 28 : 40;
      grid = look.grid(v, unit, TOP);
      const { x0, z0, nx, nz } = grid, taken = new Uint8Array(nx * nz);
      all = [];
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        if (taken[j * nx + i]) continue;
        const x = i + x0, z = j + z0;
        let w = Math.min([1, 1, 2, 2, 3, 4][Math.floor(hash(x, z, 1) * 6)], nx - i);
        const d = Math.min([1, 2, 2, 3][Math.floor(hash(x, z, 2) * 4)], nz - j);
        for (let k = 1; k < w; k++) if (taken[j * nx + i + k]) w = k;
        for (let q = 0; q < d; q++) taken.fill(1, (j + q) * nx + i, (j + q) * nx + i + w);
        // the part of the slab that comes nearest the words settles how high it may go
        const room = Math.min(...[[0, 0], [w, 0], [0, d], [w, d], [w / 2, d / 2]].map(([p, q]) => look.room(v, unit, x + p, z + q)));
        all.push({ x, z, w, d, h: 0, room, own: hash(x, z, 3), hot: hash(x, z, 4) > 0.975 });
      }
      boxes = new Float32Array(all.length * FIELDS);
      fresh = true;
    },
    frame(v, dt) {
      const [px, pz] = look.floor(v, unit, v.pointer[0], v.pointer[1]);
      all.forEach((s, i) => {
        const x = s.x + s.w / 2, z = s.z + s.d / 2;
        const n = noise(x * 0.085 + v.t * 0.035, z * 0.085 - v.t * 0.02, v.t * 0.075);
        // most of the floor stays down; what rises does so by whole and half storeys
        let to = Math.round(Math.max(0, (n - 0.36) * 13) * (0.3 + s.own * 1.1) * 2) / 2;
        if (v.near > 0.01) to += 2.4 * v.near * Math.max(0, 1 - Math.hypot(x - px, z - pz) / 5.5) ** 2;
        to = Math.min(to, s.room < 0.5 ? 0 : s.room, TOP);
        // a press: it moves at one speed, and eases home
        const gap = Math.abs(to - s.h);
        s.h = fresh ? to : s.h + Math.sign(to - s.h) * Math.min(gap, Math.min(1.9, gap * 2.6) * dt);
        boxes.set([s.x, s.z, s.w, s.d, s.h, s.hot ? Math.min(1, s.h * 2) : 0], i * FIELDS);
      });
      fresh = false;
      draw(v, unit, grid, boxes);
    },
  };
};
