/**
 * Blocks on a floor of cells, which get about by toppling over one of their bottom edges.
 * A block that topples stays within the cells it leaves and the ones it comes down on, so as long as it has both to itself it runs into nothing.
 */
import type { Grid } from "./blocks";
import { hash, noise } from "./noise";

/** Where a block stands, and its size along each side; all whole cells. */
export interface Stand { x: number; z: number; w: number; h: number; d: number }
export interface Block extends Stand {
  /** where it was put down first, which it never strays far from */
  readonly home: readonly [number, number];
  readonly tone: number;
  readonly hot: boolean;
  /** the way it is toppling, as an index into `WAYS`, or the last way it went */
  way: number;
  /** how far over it is, 0 to 1; standing still, it is 0 */
  over: number;
  /** seconds until it goes again */
  wait: number;
}

export const WAYS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const SIZES = [[1, 1, 1], [1, 1, 2], [1, 1, 2], [1, 1, 3], [1, 1, 3], [1, 2, 2], [1, 2, 3], [2, 2, 1], [2, 2, 3], [1, 1, 4]] as const;
/** Nothing reaches higher than this, not even on its corner. */
export const TOP = 4.3;
/** Of the empty cells, how many a block is put on. */
const CROWDED = 0.13;
/** How far from home a block may get, in cells, and how near the pointer it minds. */
const LEASH = 6;
const SHY = 5.5;
/** Seconds until a print is gone. */
export const FADES = 9;

/** How a block stands once it has gone over that way. */
export function after({ x, z, w, h, d }: Stand, way: number): Stand {
  const [dx, dz] = WAYS[way];
  return dx ? { x: dx > 0 ? x + w : x - h, z, w: h, h: w, d } : { x, z: dz > 0 ? z + d : z - h, w, h: d, d: h };
}
/** How high its corner comes on the way over. */
export const reach = (b: Stand, way: number) => Math.hypot(b.h, WAYS[way][0] ? b.w : b.d);

export interface Pointer { x: number; z: number; near: number }

/** `room` tells how high something may stand in a cell. */
export function crowd({ x0, z0, nx, nz }: Grid, room: (x: number, z: number) => number) {
  const high = Float32Array.from({ length: nx * nz }, (_, i) => room(x0 + (i % nx), z0 + Math.floor(i / nx)));
  const taken = new Uint8Array(nx * nz);
  /** for each cell, how fresh the print on it is, and how fresh one of the accent */
  const prints = new Float32Array(nx * nz * 2);
  const blocks: Block[] = [];
  let turns = 0, t = 0;
  const chance = () => hash(++turns, nx, nz);

  const cells = (s: Stand, f: (i: number) => void) => {
    for (let z = s.z; z < s.z + s.d; z++) for (let x = s.x; x < s.x + s.w; x++) f((z - z0) * nx + x - x0);
  };
  const free = (s: Stand, top: number) => {
    if (s.x < x0 || s.z < z0 || s.x + s.w > x0 + nx || s.z + s.d > z0 + nz) return false;
    let ok = true;
    cells(s, (i) => { ok &&= !taken[i] && high[i] >= top; });
    return ok;
  };

  for (let z = z0; z < z0 + nz; z++) for (let x = x0; x < x0 + nx; x++) {
    if (hash(x, z, 1) > CROWDED) continue;
    const size = SIZES[Math.floor(hash(x, z, 2) * SIZES.length)], turned = Math.floor(hash(x, z, 3) * 3);
    const [w, h, d] = [0, 1, 2].map((i) => size[(i + turned) % 3]);
    const s = { x, z, w, h, d };
    if (!free(s, h)) continue;
    cells(s, (i) => { taken[i] = 1; });
    blocks.push({ ...s, home: [x + w / 2, z + d / 2], tone: hash(x, z, 4), hot: hash(x, z, 5) > 0.95, way: 0, over: 0, wait: hash(x, z, 6) * 7 });
  }

  /** The way a block would go: with the others around it, not too far from home, and away from the pointer. */
  const choose = (b: Block, p: Pointer) => {
    const cx = b.x + b.w / 2, cz = b.z + b.d / 2, drift = noise(cx * 0.07, cz * 0.07, t * 0.05) * 4 * Math.PI;
    const px = cx - p.x, pz = cz - p.z, off = Math.hypot(px, pz) || 1, shy = p.near * Math.max(0, 1 - off / SHY) * 6;
    let best = -1, most = -Infinity;
    WAYS.forEach(([dx, dz], way) => {
      const to = after(b, way), hx = b.home[0] - to.x - to.w / 2, hz = b.home[1] - to.z - to.d / 2, far = Math.hypot(hx, hz);
      const likes = Math.cos(drift) * dx + Math.sin(drift) * dz + chance() * 1.2 + (shy * (px * dx + pz * dz)) / off
        - (far > LEASH ? 4 * (far - LEASH) : 0) - (way === (b.way + 2) % 4 ? 0.8 : 0);
      if (likes <= most) return;
      const top = reach(b, way);
      let clear = free(to, top);
      cells(b, (i) => { clear &&= high[i] >= top; });
      if (clear) { best = way; most = likes; }
    });
    return best;
  };

  return {
    blocks, prints,
    step(dt: number, p: Pointer) {
      t += dt;
      for (let i = 0; i < prints.length; i++) prints[i] = Math.max(0, prints[i] - dt / FADES);
      for (const b of blocks) {
        if (b.over > 0) {
          // the taller it is, the longer it takes
          b.over += dt / (0.55 + 0.22 * reach(b, b.way));
          if (b.over < 1) continue;
          cells(b, (i) => { taken[i] = 0; });
          Object.assign(b, after(b, b.way), { over: 0, wait: 0.6 + chance() ** 2 * 9 });
          continue;
        }
        const near = p.near * Math.max(0, 1 - Math.hypot(b.x + b.w / 2 - p.x, b.z + b.d / 2 - p.z) / SHY);
        b.wait -= dt * (1 + near * 12);
        if (b.wait > 0) continue;
        const way = choose(b, p);
        if (way < 0) { b.wait = 0.5 + chance(); continue; }
        b.way = way;
        b.over = 1e-6;
        cells(after(b, way), (i) => { taken[i] = 1; });
        // what it stood on shows as it lifts off
        cells(b, (i) => { prints[i * 2 + (b.hot ? 1 : 0)] = 1; });
      }
    },
  };
}
