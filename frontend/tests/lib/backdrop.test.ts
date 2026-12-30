import { expect, it } from "vitest";
import { camera } from "@/lib/backdrop/blocks";
import { FADES, after, crowd, reach, type Block } from "@/lib/backdrop/crowd";
import { hash } from "@/lib/backdrop/noise";
import { paths } from "@/lib/backdrop/paths";
import { piles, type Slab } from "@/lib/backdrop/piles";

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
  const { blocks, marks, step } = crowd(floor, () => Infinity), prints = marks.cells;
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
  const seen = new Set([10, 11, 12, 13, 19, 20, 21, 22, 28, 29, 30, 31]);
  const maze = paths([[20, 20], ...cells, [21, 20]], chance, seen);
  const joins = () => maze.inside.flatMap((a) => maze.inside.filter((b) => a < b && maze.joined(a, b)).map((b) => `${a} ${b}`));
  expect(maze.inside).toHaveLength(cells.length);
  const began = joins();
  for (let i = 0; i < 200; i++) {
    const kept = [maze.inside[i % 40], [...maze.from(maze.inside[i % 40])][0]] as const;
    maze.change(kept);
    // it never comes to an end, all of it can be reached, and the way somebody is on stays
    expect(Math.min(...maze.inside.map((n) => maze.from(n).size))).toBeGreaterThan(1);
    expect(maze.joined(...kept)).toBe(true);
    // and nobody has to go out of sight to go on
    expect(Math.min(...[...seen].map((n) => [...maze.from(n)].filter((m) => seen.has(m)).length))).toBeGreaterThan(1);
    for (const to of maze.inside) expect(maze.way(maze.inside[0], to).at(-1)).toBe(to);
  }
  expect(joins()).not.toEqual(began);
  const line = maze.way(maze.find(0, 0)!, maze.find(8, 6)!);
  expect(line.every((c, i) => !i || maze.joined(line[i - 1], c))).toBe(true);
});

it("drops slabs that bounce lower each time, on stacks that never meet nor leave the floor", () => {
  const cells = Array.from({ length: 160 }, (_, i) => ({ x: i % 20, z: Math.floor(i / 20), high: 4, sky: 9 }));
  const { stacks, step } = piles(cells, { cover: 0.4, every: 0.3 });
  let through = 0, shared = 0, most = 0, bounced = 0, higher = 0;
  const tops = new Map<Slab, { was: number; peak: number }>();
  for (let t = 0; t < 120; t += 1 / 60) {
    step(1 / 60);
    const taken = new Set<number>();
    for (const s of stacks) {
      for (let i = 0; i < s.w * s.d; i++) {
        const x = s.x + (i % s.w), z = s.z + Math.floor(i / s.w);
        if (taken.has(z * 20 + x) || x >= 20 || z >= 8) shared++;
        taken.add(z * 20 + x);
      }
      s.slabs.forEach((b, i) => {
        if (i && b.y < s.slabs[i - 1].y + s.slabs[i - 1].thick - 1e-6) through++;
        // one that another comes down on may be sent back up higher
        if (s.slabs.length > 1 || s.sinking) return;
        const seen = tops.get(b) ?? { was: 0, peak: Infinity };
        if (seen.was > 0 && b.speed <= 0) {
          bounced++;
          if (b.y > seen.peak) higher++;
          seen.peak = b.y;
        }
        tops.set(b, { ...seen, was: b.speed });
      });
    }
    most = Math.max(most, taken.size);
  }
  expect([through, shared, higher]).toEqual([0, 0, 0]);
  expect(bounced).toBeGreaterThan(20);
  expect(most).toBeLessThan(110);
});

it("lets a slab fall evenly however often it is looked at", () => {
  const { stacks, step, height } = piles([{ x: 0, z: 0, high: 4, sky: 9 }], { cover: 1, every: 9 });
  const dt = 1 / 144, seen: number[] = [];
  while (!stacks.length) step(dt);
  while (stacks[0].slabs[0].speed <= 0 && stacks[0].slabs[0].since < 0) { seen.push(height(stacks[0], 0)); step(dt); }
  // each time it has gone further than the time before, and always by as much
  const gone = seen.slice(1).map((y, i) => seen[i] - y), more = gone.slice(1).map((d, i) => d - gone[i]).slice(1, -2);
  expect(more.length).toBeGreaterThan(50);
  expect(Math.max(...more) - Math.min(...more)).toBeLessThan(1e-9);
});
