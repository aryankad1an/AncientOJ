import { expect, it } from "vitest";
import { camera } from "@/lib/backdrop/blocks";
import { FADES, after, crowd, reach, type Block } from "@/lib/backdrop/crowd";
import { hash } from "@/lib/backdrop/noise";
import { paths } from "@/lib/backdrop/paths";
import { THIN, piles, type Slab } from "@/lib/backdrop/piles";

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

it("keeps one way, and only one, between any two cells of the maze, however often its walls change", () => {
  let n = 0;
  const chance = () => hash(++n, 2, 3);
  // a hole in the middle, and a piece on its own that is left out
  const cells = Array.from({ length: 63 }, (_, i) => [i % 9, Math.floor(i / 9)] as const).filter(([x, z]) => !(x > 3 && x < 6 && z === 3));
  const maze = paths([[20, 20], ...cells, [21, 20]], chance);
  const joins = () => maze.inside.flatMap((a) => maze.inside.filter((b) => a < b && maze.joined(a, b)).map((b) => `${a} ${b}`));
  expect(maze.inside).toHaveLength(cells.length);
  const began = joins();
  for (let i = 0; i < 200; i++) {
    maze.change();
    // as many ways through as a tree has, and all of it can be reached: then no two ways go to one place
    expect(joins()).toHaveLength(cells.length - 1);
    for (const to of maze.inside) expect(maze.way(maze.inside[0], to).at(-1)).toBe(to);
  }
  expect(joins()).not.toEqual(began);
  const line = maze.way(maze.find(0, 0)!, maze.find(8, 6)!);
  expect(line.every((c, i) => !i || maze.joined(line[i - 1], c))).toBe(true);
});

it("piles slabs up and topples them without one ever going through another", () => {
  const spots = Array.from({ length: 48 }, (_, i) => [i % 12, Math.floor(i / 12)] as const);
  const { squares, step } = piles(spots, { most: 40, every: 0.5 });
  let through = 0, most = 0, high = 0;
  const went = new Set<Slab>();
  for (let t = 0; t < 180; t += 1 / 60) {
    step(1 / 60);
    for (const { pile } of squares) {
      high = Math.max(high, pile.filter((b) => b.rest).length);
      pile.forEach((b, i) => {
        if (b.over) went.add(b);
        // one on its way over reaches down below the edge it turns on
        const under = b.over ? b.y - THIN : b.y;
        if (i && under < pile[i - 1].y + THIN - 1e-6) through++;
        // for the first half of the way it is over the pile it comes from as well
        const from = b.over && b.over.angle < Math.PI / 2 ? b.over.from.pile : undefined;
        if (from?.length && b.y < from[from.length - 1].y + THIN - 0.02) through++;
      });
    }
    most = Math.max(most, squares.reduce((n, s) => n + s.pile.length, 0));
  }
  expect(through).toBe(0);
  expect(went.size).toBeGreaterThan(20);
  expect(high).toBeGreaterThan(2);
  expect(most).toBeLessThan(60);
});
