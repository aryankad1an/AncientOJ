import { expect, it } from "vitest";
import { EVERY, FORMS, arrangement, place } from "@/lib/backdrop/beams";
import { camera } from "@/lib/backdrop/blocks";

it("lets nothing stand in front of the words, and more the further off it is", () => {
  const look = camera(40, 50), v = { w: 1200, h: 800, words: [[100, 300, 500, 420], [900, 300, 1000, 340]] as const };
  const at = (x: number, y: number) => look.room(v, 27, ...look.floor(v, 27, x, y));
  expect([at(300, 360), at(950, 320), at(300, 440)]).toEqual([0, 0, 0]);
  // what stands below them rises towards them, and stops short
  const rise = Math.cos((50 * Math.PI) / 180) * 27;
  for (const y of [480, 560, 700]) expect(y - at(300, y) * rise).toBeGreaterThan(420);
  expect(at(300, 700)).toBeGreaterThan(at(300, 560));
});

const FRAME = 1 / 60, ROUND = EVERY * FORMS.length;
const moments = Array.from({ length: Math.ceil(ROUND / FRAME) + 2 }, (_, i) => arrangement(i * FRAME));

it("keeps the decks of beams apart, and the beams of a deck, all the way from one arrangement to the next", () => {
  for (const { decks } of moments) {
    decks.forEach((d, i) => {
      expect(d.wide * 2).toBeLessThan(d.every);
      if (i) expect(d.y - d.thick).toBeGreaterThan(decks[i - 1].y + decks[i - 1].thick - 1e-9);
    });
  }
});

it("goes through every arrangement and round again without a jump", () => {
  FORMS.forEach((form, i) => expect(arrangement(i * EVERY)).toMatchObject({ yaw: form.yaw, pitch: form.pitch, change: 0 }));
  // what a deck that is not there does is not seen
  const seen = (m: (typeof moments)[number], i: number) => Math.min(...m.decks[i].empty) < 1;
  for (let k = 1; k < moments.length; k++) {
    const a = moments[k - 1], b = moments[k];
    expect(Math.abs(b.yaw - a.yaw)).toBeLessThan(0.02);
    b.decks.forEach((d, i) => {
      if (!seen(a, i) || !seen(b, i)) return;
      expect(Math.abs(d.angle - a.decks[i].angle)).toBeLessThan(2.5);
      for (const n of ["y", "thick", "wide", "every", "cut", "gap"] as const) expect(Math.abs(d[n] - a.decks[i][n])).toBeLessThan(0.04);
    });
  }
});

it("lays the beams beside the words, or below them where nothing is left beside", () => {
  const FAR = 1e4, at = (w: number, words: readonly [number, number, number, number]) => place({ w, h: 700, words: [words] });
  for (const [w, right] of [[1280, 420], [900, 560], [375, 200]]) {
    const [x, y] = at(w, [-FAR, 20, right, 180]);
    expect(x).toBeGreaterThan(right);
    expect(x).toBeLessThan(w - 100);
    expect(y).toBeLessThan(0);
  }
  const [x, y] = at(375, [-FAR, 40, 375 + FAR, 420]);
  expect(x).toBeLessThan(0);
  expect(y).toBeGreaterThan(420);
});
