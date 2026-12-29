import { describe, expect, it } from "vitest";
import { camera } from "@/lib/backdrop/blocks";
import { maze } from "@/lib/backdrop/maze";

/** The same numbers every time. */
const chance = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A field with a hole in it where words stand, and a strip on the right cut off from the rest. */
function field(nx = 61, nz = 41) {
  const usable = new Uint8Array(nx * nz).fill(1);
  for (let z = 10; z < 22; z++) usable.fill(0, z * nx + 4, z * nx + 30);
  for (let z = 0; z < nz; z++) usable[z * nx + 50] = 0;
  return { nx, nz, usable };
}

describe("maze", () => {
  const ground = field();
  const dug = maze(ground, chance(7));
  while (dug.step().length);
  dug.join();
  const { nx } = ground;
  const doors = (i: number) => [1, -1, nx, -nx].filter((d) => dug.open[i + d]);

  it("reaches every room, and digs nothing it may not", () => {
    expect(dug.rooms.filter((i) => !dug.open[i])).toEqual([]);
    expect([...dug.open].filter((on, i) => on && !ground.usable[i])).toEqual([]);
  });

  it("leaves one way, and only one, between any two rooms of a part", () => {
    // two parts with no loop in either: two doors fewer than there are rooms
    const walls = [...dug.open.keys()].filter((i) => dug.open[i] && !dug.rooms.includes(i));
    expect(walls).toHaveLength(dug.rooms.length - 2);
  });

  it("finds a way that goes from dead end to dead end through what is dug", () => {
    const path = dug.longest();
    expect(new Set(path).size).toBe(path.length);
    expect(path.every((i) => dug.open[i])).toBe(true);
    path.slice(1).forEach((i, k) => expect([1, nx]).toContain(Math.abs(i - path[k])));
    // it could not be longer at either end
    expect([doors(path[0]), doors(path[path.length - 1])].map((d) => d.length)).toEqual([1, 1]);
    // and it is in the larger part, left of the cut
    expect(path.every((i) => i % nx < 50)).toBe(true);
  });
});

it("lets nothing stand in front of the words, and more the further off it is", () => {
  const look = camera(40, 50), v = { w: 1200, h: 800, words: [[100, 300, 500, 420], [900, 300, 1000, 340]] as const };
  const at = (x: number, y: number) => look.room(v, 27, ...look.floor(v, 27, x, y));
  expect([at(300, 360), at(950, 320), at(300, 440)]).toEqual([0, 0, 0]);
  // what stands below them rises towards them, and stops short
  const rise = Math.cos((50 * Math.PI) / 180) * 27;
  for (const y of [480, 560, 700]) expect(y - at(300, y) * rise).toBeGreaterThan(420);
  expect(at(300, 700)).toBeGreaterThan(at(300, 560));
});
