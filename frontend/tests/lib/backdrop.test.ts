import { expect, it } from "vitest";
import { camera } from "@/lib/backdrop/blocks";
import { FINE, KEPT, SLIPS, sheet, strings } from "@/lib/backdrop/waves";

it("lets nothing stand in front of the words, and more the further off it is", () => {
  const look = camera(40, 50), v = { w: 1200, h: 800, words: [[100, 300, 500, 420], [900, 300, 1000, 340]] as const };
  const at = (x: number, y: number) => look.room(v, 27, ...look.floor(v, 27, x, y));
  expect([at(300, 360), at(950, 320), at(300, 440)]).toEqual([0, 0, 0]);
  // what stands below them rises towards them, and stops short
  const rise = Math.cos((50 * Math.PI) / 180) * 27;
  for (const y of [480, 560, 700]) expect(y - at(300, y) * rise).toBeGreaterThan(420);
  expect(at(300, 700)).toBeGreaterThan(at(300, 560));
});

const FRAME = 1 / 60;

it("sends a wave over the sheet from the pointer, and has it flat again once that has gone", () => {
  const { step, values } = sheet(41, 41, { speed: 9, drag: 2, pull: 20, reach: 1.5, push: 400 });
  const high = (x: number, y: number) => values[(y * 41 + x) * KEPT];
  let near = 0, far = 0, most = 0;
  for (let t = 0; t < 3; t += FRAME) {
    step(FRAME, [20, 20]);
    if (!near && high(23, 20) > 0.02) near = t;
    if (!far && high(29, 20) > 0.02) far = t;
    most = Math.max(most, ...values);
  }
  // it gets to what is further off later, and as far off one way as the other
  expect(near).toBeGreaterThan(0);
  expect(far).toBeGreaterThan(near + 0.3);
  expect(high(24, 20)).toBeCloseTo(high(20, 16), 5);
  expect(most).toBeLessThan(1.5);
  let t = 0;
  while (step(FRAME, undefined) && t < 20) t += FRAME;
  expect(t).toBeLessThan(6);
  expect(values.every((n) => n === 0)).toBe(true);
});

it("draws a string aside with the pointer until it slips off, and lets it swing out", () => {
  const { size: [long], step, values } = strings(12, 10);
  const aside = (n: number, along: number) => values[(n * long + along * FINE) * KEPT];
  step(FRAME, [4.8, 5]);
  // over string 5, slowly
  for (let x = 4.8; x < 5.2; x += 0.02) step(FRAME, [x, 5]);
  expect(aside(5, 5)).toBeCloseTo(0.18, 1);
  expect([aside(4, 5), aside(6, 5)]).toEqual([0, 0]);
  // held where it is, it lies still
  let t = 0;
  while (step(FRAME, [5.2, 5]) && t < 20) t += FRAME;
  expect(t).toBeLessThan(6);
  expect(aside(5, 5)).toBeGreaterThan(0.12);
  let back = 0;
  for (let i = 0; i < 40; i++) { step(FRAME, [5.7, 5]); back = Math.min(back, aside(5, 5)); }
  expect(back).toBeLessThan(-0.03);
  // however fast it goes, none is missed, nor drawn into the next
  step(FRAME, [10.5, 5]);
  for (const n of [6, 7, 8, 9, 10]) expect(aside(n, 5)).toBeGreaterThan(0.03);
  expect(Math.max(...values.filter((_, i) => i % KEPT === 0).map(Math.abs))).toBeLessThanOrEqual(SLIPS);
  for (t = 0; step(FRAME, undefined) && t < 20;) t += FRAME;
  expect(t).toBeLessThan(6);
  expect(values.every((n) => n === 0)).toBe(true);
});
