/**
 * The building site a section shows until it is built: a crane puts up the
 * mark's own tree, leaves first, the tree is judged, and falls down. Where
 * everything stands is worked out from the time alone, so the scene is one
 * function to draw and to test, and its end is its beginning.
 */

export const GROUND = 372;
export const JIB = 58;
export const MAST = 92;
/** where the pieces are picked up */
export const PALLET = { x: 545, y: GROUND - 8 };
/** from the hook's end to the top of what hangs on it */
const SLING = 9;

/* the mark, as `Logo` draws it, stood on the ground */
const SCALE = 2.7;
const CENTRE = 312;
const spot = (x: number, y: number, r: number) =>
  ({ x: CENTRE + (x - 50) * SCALE, y: GROUND - (98 - y) * SCALE, r: r * SCALE });

/** The tree in the order it goes up; `up` is the node above, which a beam reaches for once one has landed. */
export const TREE = [
  { ...spot(8, 90, 8), up: 4 },
  { ...spot(40, 90, 8), up: 4 },
  { ...spot(60, 90, 8), up: 5 },
  { ...spot(92, 90, 8), up: 5 },
  { ...spot(24, 54, 9), up: 6 },
  { ...spot(76, 54, 9), up: 6 },
  { ...spot(50, 14, 11), up: null },
];
const ROOT = TREE.length - 1;

/** What the judge says of each attempt, in turn. */
export const VERDICTS = [
  "wrong answer on test 2",
  "time limit exceeded on test 9",
  "runtime error on test 4",
  "wrong answer on test 31",
];

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** How far through `[from, from + for]` a time is, 0 to 1. */
const through = (t: number, from: number, long: number) => clamp((t - from) / long);
/** Starts and stops with no jolt: what hangs from the trolley would show one. */
const ease = (u: number) => u * u * u * (u * (6 * u - 15) + 10);
const settle = (u: number) => 1 - (1 - u) ** 3;
const mix = (a: number, b: number, u: number) => a + (b - a) * u;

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

  for (const n of TREE) {
    // back to the pallet, the cable let down on the way
    let long = travel(PALLET.x);
    trolley.push({ from: t, long, to: PALLET.x });
    cable.push({ from: t + long - 0.45, long: 0.6, to: reach(PALLET.y - n.r, n.r) });
    x = PALLET.x;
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
  }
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

/** The piece on the hook at a time, or -1. */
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
    const long = cableAt(t) + SLING + (load < 0 ? 0 : TREE[load].r) + 14;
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
const SIDE = [-150, -60, 70, 160, -110, 120, 45];
const HOP = [210, 260, 230, 190, 120, 90, 60];

/* ------------------------------------------------------------ the scene */

export type Node = { x: number; y: number; r: number; size: number; lit: number; shown: number };
export type Beam = { x1: number; y1: number; x2: number; y2: number; shown: number; spark: boolean };
export type Scene = {
  trolley: number;
  hook: { x: number; y: number; angle: number };
  nodes: Node[];
  beams: Beam[];
  /** a ring going out from each landing */
  rings: { x: number; y: number; r: number; shown: number }[];
  /** the test case, running down the finished tree */
  signals: { x: number; y: number }[];
  placed: number;
  phase: "building" | "judging" | "failed";
};

/** Everything on the site `t` seconds into an attempt. */
export function scene(t: number): Scene {
  const at = trolleyAt(t);
  const angle = angleAt(t);
  const long = cableAt(t);
  const hook = { x: at + long * Math.sin(angle), y: JIB + long * Math.cos(angle), angle };
  const load = carried(t);
  // it trembles once the verdict is in, and more and more until it goes
  const shake = t > verdict && t < fell ? Math.sin(t * 74) * 3.2 * through(t, verdict + 0.25, fell - verdict - 0.25) : 0;
  const down = Math.max(0, t - fell);
  const gone = 1 - through(t, fell + 1.3, 0.7);

  const nodes = TREE.map((n, i): Node => {
    const { r } = n;
    // the walk of the judge: the root, then each level under it
    const depth = i === ROOT ? 0 : i >= 4 ? 1 : 2;
    const walked = t >= judged && t < verdict
      ? [0, 0.85].reduce((lit, turn) => Math.max(lit, 1 - Math.abs(t - judged - turn - depth * 0.28 - 0.1) / 0.22), 0)
      : 0;
    if (t >= landed[i]) {
      const late = Math.max(0, down - depth * 0.05);
      return {
        r, size: 1, shown: gone,
        x: n.x + shake + SIDE[i] * settle(clamp(late / 1.7)) * 0.9,
        y: down ? GROUND - r - bounce(GROUND - r - n.y, HOP[i], late) : n.y,
        lit: Math.max(1 - through(t, landed[i], 0.5), walked, through(t, verdict, 0.12)),
      };
    }
    if (i === load) {
      const hang = SLING + r;
      return { r, size: 1, shown: 1, lit: 1, x: hook.x + hang * Math.sin(angle), y: hook.y + hang * Math.cos(angle) };
    }
    // the next one is put out once the last is on its way
    const out = i === 0 ? 0.1 : grabbed[i - 1] + 0.6;
    const size = settle(through(t, out, 0.35));
    return { r, size, shown: size && 1, lit: 0, x: PALLET.x, y: PALLET.y - r * size };
  });

  const beams = TREE.flatMap((n, i): Beam[] => {
    if (n.up === null || t < landed[i]) return [];
    const to = TREE[n.up];
    const grown = through(t, landed[i] + 0.1, 0.55);
    const reach = ease(grown);
    const x2 = mix(n.x, to.x, reach);
    const y2 = mix(n.y, to.y, reach);
    if (!down) return [{ x1: n.x + shake, y1: n.y, x2: x2 + shake, y2, shown: 1, spark: grown > 0 && grown < 1 }];
    // it lies down as it falls, whichever way it leaned
    const half = Math.hypot(to.x - n.x, to.y - n.y) / 2;
    const lean = Math.atan2(to.y - n.y, to.x - n.x);
    const flat = lean < -Math.PI / 2 ? -Math.PI : 0;
    const turn = mix(lean, flat, settle(clamp(down / 0.55)));
    const cx = (n.x + to.x) / 2 + SIDE[i] * 0.45 * settle(clamp(down / 1.7));
    const rest = half * Math.abs(Math.sin(turn)) + 8;
    const cy = GROUND - Math.max(rest, bounce(GROUND - (n.y + to.y) / 2 - 8, 0, down) + 8);
    const [dx, dy] = [half * Math.cos(turn), half * Math.sin(turn)];
    return [{ x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy, shown: gone, spark: false }];
  });

  const rings = TREE.flatMap((n, i) => {
    const u = (t - landed[i]) / 0.55;
    return u > 0 && u < 1 ? [{ x: n.x, y: n.y, r: n.r + 22 * settle(u), shown: 1 - u }] : [];
  });

  const signals = TREE.flatMap((n, i) => {
    if (n.up === null || t < judged) return [];
    const from = TREE[n.up];
    return [0, 0.85].flatMap((turn) => {
      const u = (t - judged - turn - 0.1 - (i >= 4 ? 0 : 0.28)) / 0.28;
      return u > 0 && u < 1 ? [{ x: mix(from.x, n.x, u), y: mix(from.y, n.y, u) }] : [];
    });
  });

  return {
    trolley: at, hook, nodes, beams, rings, signals,
    placed: landed.filter((l) => t >= l).length,
    phase: t < judged ? "building" : t < verdict ? "judging" : "failed",
  };
}
