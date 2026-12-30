import { expect, it } from "vitest";
import { camera } from "@/lib/backdrop/blocks";
import { FADES, after, crowd, reach, type Block } from "@/lib/backdrop/crowd";
import { ABOVE, BELOW, written } from "@/lib/backdrop/hand";
import { linesIn } from "@/lib/backdrop/script";
import { places, rank } from "@/lib/backdrop/sorting";

it("lets nothing stand in front of the words, and more the further off it is", () => {
  const look = camera(40, 50), v = { w: 1200, h: 800, words: [[100, 300, 500, 420], [900, 300, 1000, 340]] as const };
  const at = (x: number, y: number) => look.room(v, 27, ...look.floor(v, 27, x, y));
  expect([at(300, 360), at(950, 320), at(300, 440)]).toEqual([0, 0, 0]);
  // what stands below them rises towards them, and stops short
  const rise = Math.cos((50 * Math.PI) / 180) * 27;
  for (const y of [480, 560, 700]) expect(y - at(300, y) * rise).toBeGreaterThan(420);
  expect(at(300, 700)).toBeGreaterThan(at(300, 560));
});

const floor = { x0: -12, z0: -9, nx: 24, nz: 18 }, STEP = 1 / 20, NOBODY = { x: 0, z: 0, near: 0 };
/** What a block has to itself: where it stands, and where it is coming down. */
const held = (b: Block) => (b.over ? [b, after(b, b.way)] : [b]).flatMap((s) =>
  Array.from({ length: s.w * s.d }, (_, i) => [s.x + (i % s.w), s.z + Math.floor(i / s.w)] as const));

it("topples blocks into one another never, over the edge never, nor anywhere there is no room for them", () => {
  // the words are over one end, and what stands nearer to them has to be lower
  const room = (x: number) => Math.max(0, (x + 5) / 2);
  const { blocks, step } = crowd(floor, room);
  const size = (b: Block) => [b.w, b.h, b.d].sort().join();
  const sizes = blocks.map(size), gone = new Set<Block>();
  const inside = (x: number, z: number) => x >= floor.x0 && x < floor.x0 + floor.nx && z >= floor.z0 && z < floor.z0 + floor.nz;
  let shared = 0, outside = 0, cramped = 0;
  for (let t = 0; t < 120; t += STEP) {
    step(STEP, NOBODY);
    const taken = new Set<number>();
    for (const b of blocks) {
      if (b.over) gone.add(b);
      for (const [x, z] of held(b)) {
        const cell = x * 1000 + z;
        if (taken.has(cell)) shared++;
        taken.add(cell);
        if (!inside(x, z)) outside++;
        if (room(x) < (b.over ? reach(b, b.way) : b.h)) cramped++;
      }
    }
  }
  expect({ shared, outside, cramped }).toEqual({ shared: 0, outside: 0, cramped: 0 });
  expect(gone.size).toBeGreaterThan(blocks.length / 2);
  expect(blocks.map(size)).toEqual(sizes);
});

it("keeps the crowd spread out over the floor, however long it goes on", () => {
  const { blocks, step } = crowd(floor, () => Infinity);
  for (let t = 0; t < 400; t += STEP) step(STEP, NOBODY);
  for (const b of blocks) expect(Math.hypot(b.x + b.w / 2 - b.home[0], b.z + b.d / 2 - b.home[1])).toBeLessThan(11);
});

it("clears the floor around the pointer", () => {
  const { blocks, step } = crowd(floor, () => Infinity);
  const near = () => blocks.filter((b) => Math.hypot(b.x + b.w / 2, b.z + b.d / 2) < 3).length;
  const before = near();
  for (let t = 0; t < 12; t += STEP) step(STEP, { x: 0, z: 0, near: 1 });
  expect(before).toBeGreaterThan(1);
  expect(near()).toBeLessThan(before / 2);
});

it("leaves a print where a block stood, which fades away", () => {
  const { blocks, prints, step } = crowd(floor, () => Infinity);
  while (!blocks.some((b) => b.over)) step(STEP, NOBODY);
  const b = blocks.find((k) => k.over)!, at = ((b.z - floor.z0) * floor.nx + b.x - floor.x0) * 2 + (b.hot ? 1 : 0);
  expect(prints[at]).toBe(1);
  blocks.length = 0;
  step(FADES / 2, NOBODY);
  expect(prints[at]).toBeCloseTo(0.5);
  step(FADES, NOBODY);
  expect(prints[at]).toBe(0);
});

it("puts a rank in order, with no column ever going through another, then mixes it up and does it again", () => {
  const n = 11, { columns, done, step } = rank(n, 5);
  const along = () => [...columns].sort((a, b) => a.x - b.x).map((c) => c.full);
  const ordered = () => along().every((h, i, all) => !i || h >= all[i - 1]);
  const began = along();
  let through = 0, strayed = 0, rounds = 0, rested = false;
  expect(ordered()).toBe(false);
  for (let t = 0; t < 120; t += STEP) {
    step(STEP);
    columns.forEach((a, i) => {
      if (a.x < 0 || a.x > n - 1 || a.out < 0 || a.out > 1) strayed++;
      for (const b of columns.slice(i + 1)) if (1 - Math.abs(a.x - b.x) > 1e-6 && 1 - Math.abs(a.out - b.out) > 1e-6) through++;
    });
    if (done() && !rested) { rounds++; expect(ordered()).toBe(true); }
    rested = done();
  }
  expect({ through, strayed }).toEqual({ through: 0, strayed: 0 });
  expect(rounds).toBeGreaterThan(1);
  // it is still the same set of heights
  expect(along().sort()).toEqual(began.sort());
});

it("stands ranks only where a column and the aisle before it have room, and never one on another", () => {
  const fits = (x: number, z: number) => x > z / 2 && (x + z) % 9 !== 0;
  const all = places(floor, fits), taken = new Set<string>();
  expect(all.length).toBeGreaterThan(2);
  for (const { x, z, n } of all) for (let i = x; i < x + n; i++) for (const row of [z, z + 1]) {
    expect(fits(i, row)).toBe(true);
    expect(taken.has(`${i} ${row}`)).toBe(false);
    taken.add(`${i} ${row}`);
  }
});

it("writes lines that stay on the page and off the words, and fills them without running over", () => {
  const look = camera(-15, 48), v = { w: 1200, h: 220, words: [[-1e4, 20, 420, 190]] as const }, unit = 24;
  const lines = linesIn(v, unit, look.grid(v, unit, 2));
  expect(lines.length).toBeGreaterThan(2);
  for (const { z, from, to } of lines) for (const x of [from, to]) for (const up of [ABOVE, -BELOW]) {
    const [sx, sy] = look.seen(v, unit, x, z - up);
    expect(sx < 1200 && (sx > 420 || sy > 190 || sy < 20)).toBe(true);
  }
  for (let seed = 1; seed < 30; seed++) {
    const { words, takes } = written(seed, 22), points = words.flatMap((w) => w.points);
    expect(words.length).toBeGreaterThan(1);
    expect(Math.min(...points.map((p) => p[0]))).toBeGreaterThan(-0.5);
    expect(Math.max(...points.map((p) => p[0]))).toBeLessThan(22.5);
    expect(Math.max(...points.map((p) => p[1]))).toBeLessThanOrEqual(ABOVE);
    expect(Math.min(...points.map((p) => p[1]))).toBeGreaterThanOrEqual(-BELOW);
    // the pen goes one way through time, word after word
    expect(points.every((p, i) => !i || p[2] > points[i - 1][2])).toBe(true);
    expect(takes).toBeGreaterThan(points.at(-1)![2]);
  }
});
