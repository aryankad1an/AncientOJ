import { expect, it } from "vitest";
import { camera } from "@/lib/backdrop/blocks";
import { FADES, trail } from "@/lib/backdrop/grids";

it("lets nothing stand in front of the words, and more the further off it is", () => {
  const look = camera(40, 50), v = { w: 1200, h: 800, words: [[100, 300, 500, 420], [900, 300, 1000, 340]] as const };
  const at = (x: number, y: number) => look.room(v, 27, ...look.floor(v, 27, x, y));
  expect([at(300, 360), at(950, 320), at(300, 440)]).toEqual([0, 0, 0]);
  // what stands below them rises towards them, and stops short
  const rise = Math.cos((50 * Math.PI) / 180) * 27;
  for (const y of [480, 560, 700]) expect(y - at(300, y) * rise).toBeGreaterThan(420);
  expect(at(300, 700)).toBeGreaterThan(at(300, 560));
});

it("warms every square the pointer goes over, and lets them cool behind it", () => {
  const { resize, step, values } = trail();
  resize({ x0: -2, z0: -1, nx: 12, nz: 3 });
  const row = () => [...values().slice(12, 24)];
  step(1 / 60, [-1.5, 0.5]);
  // in one go, and past the edge of the floor
  for (let t = 0; t < 0.4; t += 1 / 60) step(1 / 60, [20.5, 0.5]);
  expect(row().slice(1).every((w) => w > 0.7)).toBe(true);
  expect([...values()].filter(Boolean)).toHaveLength(12);
  for (let t = 0; t < 0.4; t += 1 / 60) step(1 / 60, [0.5, 0.5]);
  expect(row()[2]).toBe(1);
  expect(step(1 / 60, [0.5, 0.5])).toBe(true);
  for (let t = 0; t < FADES + 0.2; t += 1 / 60) step(1 / 60, [0.5, 0.5]);
  // where it stays it is warm, and there is no more to see change
  expect(row().map((w) => Math.ceil(w))).toEqual([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  expect(step(1 / 60, [0.5, 0.5])).toBe(false);
});
