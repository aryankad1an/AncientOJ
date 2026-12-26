import { expect, it } from "vitest";
import { FINISHED, GROUND, HALF, LOOP, TREE, bounce, exposure, sag, scene, smearPiece, TIP, MAST } from "@/lib/site";

const FRAME = 1 / 60;
const frames = Array.from({ length: Math.floor(LOOP / FRAME) }, (_, i) => scene(i * FRAME));

it("moves everything on the site without a jump, and ends an attempt where the next begins", () => {
  for (let i = 1; i < frames.length; i++) {
    const [was, now] = [frames[i - 1], frames[i]];
    expect(Math.hypot(now.hook.x - was.hook.x, now.hook.y - was.hook.y)).toBeLessThan(20);
    now.pieces.forEach((n, k) => {
      const before = was.pieces[k];
      const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
      if (n.shown && before.shown) {
        expect(far(n, before)).toBeLessThan(20);
        n.legs.forEach((leg, l) => expect(far(leg, before.legs[l])).toBeLessThan(28));
      }
      // a piece that is out stays out until it has fallen
      if (before.shown === 1 && now.phase !== "failed") expect(n.shown).toBe(1);
    });
  }
  const [end, start] = [scene(LOOP - 1e-6), scene(0)];
  expect(end.hook.x).toBeCloseTo(start.hook.x, 0);
  expect(end.hook.y).toBeCloseTo(start.hook.y, 0);
  expect(end.pieces.every((n) => n.shown < 0.01)).toBe(true);
});

it("puts up the whole tree, each parent on the nodes under it, before it is judged", () => {
  const finished = scene(FINISHED);
  expect(finished.phase).toBe("building");
  finished.pieces.forEach((n, i) => {
    expect([n.x, n.y, n.shown]).toEqual([TREE[i].x, TREE[i].y, 1]);
    n.legs.forEach((leg, k) => {
      const under = TREE[TREE[i].under[k]];
      expect(Math.hypot(leg.x - under.x, leg.y - under.y)).toBeLessThan(0.01);
    });
  });
});

it("keeps every leg on its node and as long as it was made, carried, standing or fallen, and off the ground's far side", () => {
  for (const f of frames)
    f.pieces.forEach((n, i) => {
      expect(n.y + n.r).toBeLessThanOrEqual(GROUND + 0.01);
      n.legs.forEach((leg, k) => {
        const under = TREE[TREE[i].under[k]];
        expect(Math.hypot(leg.x - n.x, leg.y - n.y)).toBeCloseTo(Math.hypot(under.x - TREE[i].x, under.y - TREE[i].y), 3);
        expect(leg.y).toBeLessThan(GROUND - HALF + 0.5);
      });
    });
  expect(bounce(100, 0, 0)).toBe(100);
  expect(bounce(100, 0, 20)).toBe(0);
});

it("blurs what moves by how far it goes, and leaves what stands sharp", () => {
  expect(smearPiece(exposure(FINISHED), 0)).toHaveLength(1);
  let widest = 0;
  for (let t = 0; t < LOOP; t += FRAME)
    TREE.forEach((_, i) => {
      const looks = smearPiece(exposure(t), i);
      const [first, last] = [looks[0].at, looks[looks.length - 1].at];
      if (looks.length > 1 && first.shown) widest = Math.max(widest, Math.hypot(first.x - last.x, first.y - last.y));
      // laid over one another, the looks are as good as solid where they all are
      if (looks.length > 1) expect(1 - looks.reduce((gap, l) => gap * (1 - l.solid), 1)).toBeGreaterThan(0.99);
    });
  expect(widest).toBeGreaterThan(15);
  expect(widest).toBeLessThan(45);
});

it("dips the jib under a load and lets it spring back, never with a jolt", () => {
  const ends = frames.map((f) => f.end);
  expect(Math.max(...ends)).toBeGreaterThan(3);
  expect(Math.min(...ends)).toBeLessThan(0);
  ends.forEach((end, i) => i && expect(Math.abs(end - ends[i - 1])).toBeLessThan(0.8));
  expect([sag(MAST, 6), sag(TIP, 6)]).toEqual([0, 6]);
});
