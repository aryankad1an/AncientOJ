/** Concrete slabs of uneven size, pushed up out of the page and let down again. */
import { FIELDS, SUN, blocks, camera } from "./blocks";
import { hash, noise } from "./noise";
import type { MakeScene, View } from "./stage";

const TOP = 7;
const look = camera(38, 36);

/** Where one is and how large; its middle, in cells and in the noise; how high it is and may be, how lively it is, and whether it wears the accent. */
interface Slab { x: number; z: number; w: number; d: number; mx: number; mz: number; h: number; room: number; own: number; hot: boolean }

/** Whether something in a place could be seen, or its shadow, were it as high as anything gets. */
const matters = (v: View, unit: number, x: number, z: number, w: number, d: number) => {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  const [sx, sz] = [(SUN[0] / SUN[1]) * TOP, (SUN[2] / SUN[1]) * TOP];
  for (const px of [x, x + w]) for (const pz of [z, z + d]) for (const [qx, qz, up] of [[px, pz, 0], [px, pz, TOP], [px - sx, pz - sz, 0]]) {
    const [ax, ay] = look.seen(v, unit, qx, qz), y = ay - up * look.U[1] * unit;
    [l, r, t, b] = [Math.min(l, ax), Math.max(r, ax), Math.min(t, y), Math.max(b, y)];
  }
  return r > 0 && l < v.w && b > 0 && t < v.h;
};

export const slabs: MakeScene = (gl) => {
  const floor = blocks(gl, look, { grain: 1 });
  let unit = 40, all: Slab[] = [], boxes = new Float32Array(0), fresh = true;

  return {
    resize(v) {
      unit = v.w < 720 ? 28 : 40;
      const grid = look.grid(v, unit, TOP), { x0, z0, nx, nz } = grid, taken = new Uint8Array(nx * nz);
      all = [];
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        if (taken[j * nx + i]) continue;
        const x = i + x0, z = j + z0;
        let w = Math.min([1, 1, 2, 2, 3, 4][Math.floor(hash(x, z, 1) * 6)], nx - i);
        const d = Math.min([1, 2, 2, 3][Math.floor(hash(x, z, 2) * 4)], nz - j);
        for (let k = 1; k < w; k++) if (taken[j * nx + i + k]) w = k;
        for (let q = 0; q < d; q++) taken.fill(1, (j + q) * nx + i, (j + q) * nx + i + w);
        if (!matters(v, unit, x, z, w, d)) continue;
        // the part of the slab that comes nearest the words settles how high it may go
        const room = Math.min(...[[0, 0], [w, 0], [0, d], [w, d], [w / 2, d / 2]].map(([p, q]) => look.room(v, unit, x + p, z + q)));
        all.push({ x, z, w, d, mx: x + w / 2, mz: z + d / 2, h: 0, room, own: hash(x, z, 3), hot: hash(x, z, 4) > 0.975 });
      }
      // the nearest first: what is behind them is not worked out
      const near = (s: Slab) => (s.x + s.w) * look.V[0] + (s.z + s.d) * look.V[2];
      all.sort((a, b) => near(b) - near(a));
      boxes = new Float32Array(all.length * FIELDS);
      all.forEach((s, i) => boxes.set([s.x, s.z, s.w, s.d], i * FIELDS));
      floor.resize(unit, grid);
      fresh = true;
    },
    frame(v, dt) {
      const [px, pz] = look.floor(v, unit, v.pointer[0], v.pointer[1]);
      const near = v.near > 0.01, [ax, az, at] = [v.t * 0.035, v.t * 0.02, v.t * 0.075], step = 1.9 * dt;
      for (let i = 0; i < all.length; i++) {
        const s = all[i], n = noise(s.mx * 0.085 + ax, s.mz * 0.085 - az, at);
        // most of the floor stays down; what rises does so by whole and half storeys
        let to = n > 0.36 ? Math.round((n - 0.36) * 13 * (0.3 + s.own * 1.1) * 2) / 2 : 0;
        if (near) to += 2.4 * v.near * Math.max(0, 1 - Math.hypot(s.mx - px, s.mz - pz) / 5.5) ** 2;
        to = Math.min(to, s.room < 0.5 ? 0 : s.room, TOP);
        if (fresh) s.h = to;
        else if (to === s.h) continue;
        // a press: it moves at one speed, and eases home
        else { const gap = Math.abs(to - s.h); s.h += Math.sign(to - s.h) * Math.min(gap, step, gap * 2.6 * dt); }
        boxes[i * FIELDS + 4] = s.h;
        boxes[i * FIELDS + 5] = s.hot ? Math.min(1, s.h * 2) : 0;
      }
      fresh = false;
      floor.draw(v, boxes);
    },
  };
};
