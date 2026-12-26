/**
 * The building site a section shows until it is built: a crane puts up the
 * mark's own tree, leaves first, the tree is judged, and falls down. A parent
 * comes with the two legs it stands on, as one piece, so no edge is ever there
 * without the node it hangs from. Where everything stands is worked out from
 * the time alone, so the scene is one function to draw and to test, and its
 * end is its beginning.
 */

import { clamp, ease, mix, settle, through } from "./clock";

export const GROUND = 372;
export const JIB = 40;
export const MAST = 92;
/** the far end of the jib */
export const TIP = 604;
/** where the pieces are picked up */
const SUPPLY = 545;
/** from the cable's end to the top of what hangs on it */
const SLING = 6;

/* the mark, as `Logo` draws it, stood on the ground */
const SCALE = 2.7;
const CENTRE = 312;
/** half the width of an edge: how high off the ground the end of one lies */
export const HALF = 3 * SCALE;
const spot = (x: number, y: number, r: number, under: number[] = []) =>
  ({ x: CENTRE + (x - 50) * SCALE, y: GROUND - (98 - y) * SCALE, r: r * SCALE, under });

/** The tree in the order it goes up; `under` are the nodes a parent stands on. */
export const TREE = [
  spot(8, 90, 8),
  spot(40, 90, 8),
  spot(60, 90, 8),
  spot(92, 90, 8),
  spot(24, 54, 9, [0, 1]),
  spot(76, 54, 9, [2, 3]),
  spot(50, 14, 11, [4, 5]),
];
const ROOT = TREE.length - 1;
/** From each node to the ends of its legs, while it is whole and upright. */
const LEGS = TREE.map((n) => n.under.map((k) => ({ x: TREE[k].x - n.x, y: TREE[k].y - n.y })));
/** How high a piece stands on the ground: on its legs, if it has them. */
const STANDS = TREE.map((n, i) => (LEGS[i].length ? GROUND - HALF - LEGS[i][0].y : GROUND - n.r));

/** What the judge says of each attempt, in turn. */
export const VERDICTS = [
  "wrong answer on test 2",
  "time limit exceeded on test 9",
  "runtime error on test 4",
  "wrong answer on test 31",
];

/* ------------------------------------------------------------- the plan */

/** One move of the trolley, or of the cable. */
type Move = { from: number; long: number; to: number };
const PARK = 190;
const RAISED = 20;

function plan() {
  const trolley: Move[] = [];
  const cable: Move[] = [];
  const grabbed: number[] = [];
  const landed: number[] = [];
  let x = PARK;
  let t = 0.5;
  const travel = (to: number) => 0.5 + Math.abs(to - x) / 640;
  const reach = (y: number, r: number) => y - r - SLING - JIB;

  TREE.forEach((n, i) => {
    // back to the supply, the cable let down on the way
    let long = travel(SUPPLY);
    trolley.push({ from: t, long, to: SUPPLY });
    cable.push({ from: t + long - 0.45, long: 0.6, to: reach(STANDS[i], n.r) });
    x = SUPPLY;
    t += long + 0.2;
    grabbed.push(t);
    // up, across, and down onto its place
    cable.push({ from: t + 0.05, long: 0.6, to: RAISED });
    long = travel(n.x);
    trolley.push({ from: t + 0.35, long, to: n.x });
    x = n.x;
    t += 0.35 + long - 0.1;
    const drop = 0.32 + (n.y - JIB) / 1000;
    cable.push({ from: t, long: drop, to: reach(n.y, n.r) });
    t += drop;
    landed.push(t);
    cable.push({ from: t + 0.12, long: 0.45, to: RAISED });
    t += 0.35;
  });
  trolley.push({ from: t, long: travel(PARK), to: PARK });

  const judged = landed[ROOT] + 0.7;
  const verdict = judged + 1.9;
  const fell = verdict + 1.1;
  return { trolley, cable, grabbed, landed, judged, verdict, fell, loop: fell + 2.3 };
}

const { trolley, cable, grabbed, landed, judged, verdict, fell, loop } = plan();
/** How long one attempt takes, in seconds. */
export const LOOP = loop;
/** The tree just finished: what is shown to somebody who asked for no motion. */
export const FINISHED = judged - 0.01;

const along = (moves: Move[], start: number, t: number) => {
  let at = start;
  for (const m of moves) {
    if (t < m.from) break;
    at = mix(at, m.to, ease(through(t, m.from, m.long)));
  }
  return at;
};
const trolleyAt = (t: number) => along(trolley, PARK, t);
const cableAt = (t: number) => along(cable, RAISED, t);

/** The piece on the cable at a time, or -1. */
const carried = (t: number) => grabbed.findIndex((g, i) => t >= g && t < landed[i]);

/* ------------------------------------------------------------ the swing */

const STEP = 1 / 240;
const GRAVITY = 5200;
const DRAG = 4;

/** The angle of the cable all through an attempt: a pendulum, driven by the trolley it hangs from. */
const swing = (() => {
  const out = new Float32Array(Math.ceil(LOOP / STEP) + 2);
  let angle = 0;
  let speed = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i * STEP;
    out[i] = angle;
    const load = carried(t);
    // what stands on legs hangs from lower down
    const long = cableAt(t) + SLING + 14 + (load < 0 ? 0 : TREE[load].r + (LEGS[load][0]?.y ?? 0) / 3);
    const push = (trolleyAt(t + STEP) - 2 * trolleyAt(t) + trolleyAt(t - STEP)) / STEP ** 2;
    speed += ((-GRAVITY * Math.sin(angle) - push * Math.cos(angle)) / long - DRAG * speed) * STEP;
    angle += speed * STEP;
  }
  return out;
})();

/** A hand steadies it as it is hooked on and as it is set down, so it meets its place square. */
const steady = (t: number) =>
  [...grabbed, ...landed].reduce((least, at) => Math.min(least, ease(clamp(Math.abs(t - at) / 0.5))), 1);

const angleAt = (t: number) => {
  const at = clamp(t, 0, LOOP) / STEP;
  const i = Math.floor(at);
  return mix(swing[i], swing[i + 1], at - i) * steady(t);
};

/* -------------------------------------------------------------- the jib */

/** How far down the end of the jib goes with the heaviest piece out at the end of it. */
const GIVE = 7;
const HEAVIEST = TREE[ROOT].r;

/** How far the end of the jib is down: it takes a load up gently, and springs once it is let go. */
function bend(t: number) {
  const i = grabbed.findLastIndex((g) => t >= g);
  if (i < 0) return 0;
  const since = t - landed[i];
  const pull = since < 0 ? ease(through(t, grabbed[i], 0.4)) : Math.exp(-5 * since) * Math.cos(15 * since);
  const heft = (TREE[i].r / HEAVIEST) * (LEGS[i].length ? 1 : 0.6);
  return GIVE * heft * pull * ((trolleyAt(t) - MAST) / (TIP - MAST));
}
/** How far down the jib is at `x`, when its end is down by `end`: straight at the mast, and bending more and more. */
export const sag = (x: number, end: number) => end * (Math.max(0, x - MAST) / (TIP - MAST)) ** 2;

/* ------------------------------------------------------------- the fall */

const FALL = 1500;
const SPRING = 0.38;

/** Height above the floor of something let go `t` seconds ago at `up`, thrown at `v`, as it bounces to rest. */
export function bounce(up: number, v: number, t: number) {
  for (let hop = 0; hop < 6; hop++) {
    const down = (v + Math.sqrt(v * v + 2 * FALL * up)) / FALL;
    if (t <= down) return Math.max(0, up + v * t - (FALL * t * t) / 2);
    t -= down;
    v = (FALL * down - v) * SPRING;
    up = 0;
  }
  return 0;
}

/** Nothing here is random: each piece goes its own way, and the same way each time. */
const SIDE = [-150, -60, 70, 160, -50, 50, 12];
const HOP = [210, 260, 230, 190, 0, 0, 0];

/** The end of a leg whose node is at `x`, `y`: once it meets the ground it slides out, as long as it ever was. */
function splayed(x: number, y: number, leg: Point): Point {
  const above = GROUND - HALF - y;
  if (above >= leg.y) return { x: x + leg.x, y: y + leg.y };
  return { x: x + Math.sign(leg.x) * Math.sqrt(leg.x ** 2 + leg.y ** 2 - above ** 2), y: GROUND - HALF };
}

/* ------------------------------------------------------------ the scene */

type Point = { x: number; y: number };
/** A node, and where the legs it stands on end. */
export type Piece = Point & { r: number; legs: Point[]; lit: number; shown: number };
export type Scene = {
  trolley: number;
  /** how far down the end of the jib is */
  end: number;
  /** where the cable ends, and how it leans, in radians */
  hook: Point & { angle: number };
  pieces: Piece[];
  phase: "building" | "judging" | "failed";
};

/** Everything on the site `t` seconds into an attempt. */
export function scene(t: number): Scene {
  const at = trolleyAt(t);
  const angle = angleAt(t);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const long = cableAt(t);
  const hook = { x: at + long * sin, y: JIB + long * cos, angle };
  const load = carried(t);
  // it trembles once the verdict is in, and more and more until it goes
  const shake = t > verdict && t < fell ? Math.sin(t * 74) * 3.2 * through(t, verdict + 0.25, fell - verdict - 0.25) : 0;
  const down = Math.max(0, t - fell);

  const pieces = TREE.map((n, i): Piece => {
    const { r } = n;
    const upright = (x: number, y: number) => LEGS[i].map((leg) => ({ x: x + leg.x, y: y + leg.y }));
    if (t >= landed[i]) {
      // the walk of the judge: the root, then each level under it
      const depth = i === ROOT ? 0 : i >= 4 ? 1 : 2;
      const walked = t >= judged && t < verdict
        ? [0, 0.85].reduce((lit, turn) => Math.max(lit, 1 - Math.abs(t - judged - turn - depth * 0.28 - 0.1) / 0.22), 0)
        : 0;
      const lit = Math.max(1 - through(t, landed[i], 0.5), walked, through(t, verdict, 0.12));
      const x = n.x + shake + SIDE[i] * settle(clamp(down / 1.7)) * 0.9;
      if (!down) return { r, lit, shown: 1, x, y: n.y, legs: upright(x, n.y) };
      const y = GROUND - r - bounce(GROUND - r - n.y, HOP[i], down);
      return { r, lit, shown: 1 - through(t, fell + 1.3, 0.7), x, y, legs: LEGS[i].map((leg) => splayed(x, y, leg)) };
    }
    if (i === load) {
      const hang = SLING + r;
      const [x, y] = [hook.x + hang * sin, hook.y + hang * cos];
      // node and legs are one piece, and turn as one
      const legs = LEGS[i].map((leg) => ({ x: x + leg.x * cos + leg.y * sin, y: y - leg.x * sin + leg.y * cos }));
      return { r, lit: 1, shown: 1, x, y, legs };
    }
    // the next one is brought in once the last is on its way
    const come = through(t, i === 0 ? 0.1 : grabbed[i - 1] + 0.6, 0.55);
    const x = SUPPLY + 80 * (1 - settle(come));
    return { r, lit: 0, shown: come, x, y: STANDS[i], legs: upright(x, STANDS[i]) };
  });

  return { trolley: at, end: bend(t), hook, pieces, phase: t < judged ? "building" : t < verdict ? "judging" : "failed" };
}

/* ------------------------------------------------------------- the blur */

/** How long the shutter is open, in seconds, and how many times it looks. */
const SHUTTER = 0.045;
const LOOKS = 16;
/** What moves less than this while it is open is drawn once, sharp. */
const STILL = 0.4;

/** The scene as a camera has it: `t` last, and the moments just before it while the shutter was open. */
export const exposure = (t: number): Scene[] =>
  Array.from({ length: LOOKS }, (_, k) => scene(Math.max(0, t - SHUTTER * (1 - k / (LOOKS - 1)))));

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const moved = (a: Piece, b: Piece) => Math.max(apart(a, b), ...a.legs.map((l, k) => apart(l, b.legs[k])));

/**
 * Each look at one thing in a scene, and how solid to draw it. Laid over one
 * another they are solid where the thing was all along, and thin out towards
 * where it was only for a moment.
 */
export function smear<T>(looks: T[], far: (a: T, b: T) => number): { at: T; solid: number }[] {
  const now = looks[looks.length - 1];
  if (looks.every((l) => far(l, now) < STILL)) return [{ at: now, solid: 1 }];
  return looks.map((at) => ({ at, solid: 0.26 }));
}
export const smearPiece = (shots: Scene[], i: number) => smear(shots.map((s) => s.pieces[i]), moved);
export const smearRig = (shots: Scene[]) =>
  smear(shots, (a, b) => Math.max(Math.abs(a.trolley - b.trolley), apart(a.hook, b.hook)));
