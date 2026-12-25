import { expect, it } from "vitest";
import { FINISHED, GROUND, LOOP, TREE, bounce, scene } from "@/lib/site";

const FRAME = 1 / 60;
const frames = Array.from({ length: Math.floor(LOOP / FRAME) }, (_, i) => scene(i * FRAME));

it("moves everything on the site without a jump, and ends an attempt where the next begins", () => {
  for (let i = 1; i < frames.length; i++) {
    const [was, now] = [frames[i - 1], frames[i]];
    expect(Math.abs(now.hook.angle)).toBeLessThan(0.6);
    expect(Math.hypot(now.hook.x - was.hook.x, now.hook.y - was.hook.y)).toBeLessThan(20);
    now.nodes.forEach((n, k) => {
      const before = was.nodes[k];
      if (n.shown && before.shown) expect(Math.hypot(n.x - before.x, n.y - before.y)).toBeLessThan(20);
      // a piece that is out stays out until it has fallen
      if (before.size === 1 && before.shown === 1 && now.phase !== "failed") expect(n.size * n.shown).toBe(1);
    });
  }
  const [end, start] = [scene(LOOP - 1e-6), scene(0)];
  expect(end.hook.x).toBeCloseTo(start.hook.x, 0);
  expect(end.hook.y).toBeCloseTo(start.hook.y, 0);
  expect([...end.nodes, ...end.beams].every((n) => n.shown < 0.01)).toBe(true);
});

it("puts up the whole tree before it is judged, a node only on what holds it", () => {
  const finished = scene(FINISHED);
  expect(finished.placed).toBe(TREE.length);
  finished.nodes.forEach((n, i) => expect([n.x, n.y]).toEqual([TREE[i].x, TREE[i].y]));
  TREE.forEach((n, i) => {
    const landing = frames.findIndex((f) => f.placed > i);
    TREE.forEach((under, k) => {
      if (under.up !== i) return;
      const beam = frames[landing].beams[k];
      expect(Math.hypot(beam.x2 - n.x, beam.y2 - n.y)).toBeLessThan(1);
    });
  });
});

it("lets nothing fall through the ground", () => {
  for (const f of frames.filter((f) => f.phase === "failed"))
    f.nodes.forEach((n) => expect(n.y + n.r).toBeLessThanOrEqual(GROUND + 0.01));
  expect(bounce(100, 0, 0)).toBe(100);
  expect(bounce(100, 0, 20)).toBe(0);
});
