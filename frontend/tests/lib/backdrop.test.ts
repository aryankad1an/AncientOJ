import { expect, it } from "vitest";
import { camera } from "@/lib/backdrop/blocks";
import { site } from "@/lib/backdrop/tower";

it("lets nothing stand in front of the words, and more the further off it is", () => {
  const look = camera(40, 50), v = { w: 1200, h: 800, words: [[100, 300, 500, 420], [900, 300, 1000, 340]] as const };
  const at = (x: number, y: number) => look.room(v, 27, ...look.floor(v, 27, x, y));
  expect([at(300, 360), at(950, 320), at(300, 440)]).toEqual([0, 0, 0]);
  // what stands below them rises towards them, and stops short
  const rise = Math.cos((50 * Math.PI) / 180) * 27;
  for (const y of [480, 560, 700]) expect(y - at(300, y) * rise).toBeGreaterThan(420);
  expect(at(300, 700)).toBeGreaterThan(at(300, 560));
});

/** The widest plate, seen corner on, and the depth of the top one, in units of the tower. */
const REACH = 1.05, DEPTH = 0.47, FAR = 1e4;

it("stands the tower beside the words, whole, wherever there is room", () => {
  for (const [w, h, right] of [[1280, 210, 420], [2200, 210, 420], [900, 700, 560], [375, 250, 200]]) {
    const on = site({ w, h, words: [[-FAR, 20, right, 180]] });
    expect(on.x - on.unit * REACH).toBeGreaterThan(right);
    expect(on.x + on.unit * REACH).toBeLessThan(w);
  }
});

it("lights only the plates that show, where the header is too low for the whole tower", () => {
  const words = [[-FAR, 20, 420, 180]] as const;
  expect(site({ w: 1280, h: 210, words }).seen).toBeLessThan(16);
  expect(site({ w: 1280, h: 900, words }).seen).toBeGreaterThan(20);
});

it("puts the tower under words as wide as the page, and leaves it out where nothing is left", () => {
  const on = site({ w: 375, h: 760, words: [[-FAR, 40, 375 + FAR, 420]] });
  const top = on.y - (on.storeys * 0.118 * Math.cos(0.46) + DEPTH) * on.unit;
  expect(on.storeys).toBeGreaterThan(3);
  expect(top).toBeGreaterThan(420);
  expect(site({ w: 375, h: 430, words: [[-FAR, 40, 375 + FAR, 420]] }).storeys).toBe(0);
});
