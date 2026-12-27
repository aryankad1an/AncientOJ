/**
 * What the reel's problems are drawn with. A problem is a list of steps, and a
 * step is a list of shapes, the same ones in the same order each time; what is
 * between two steps is worked out by moving every number from one to the other.
 */
export type Shape = {
  k: "rect" | "box" | "dot" | "ring" | "line" | "curve" | "poly" | "text";
  /**
   * rect and box: x, y, w, h; dot and ring: x, y, r; line: x1, y1, x2, y2, width;
   * curve: x1, y1, the point it bends to, x2, y2; poly: its corners; text: x, y, size
   */
  n: number[];
  /** opacity */
  o: number;
  /** 0 is ink, 1 the accent */
  hot: number;
  t?: string;
  /** what is behind it is not seen through it */
  solid?: boolean;
} & Manner;

/** How a shape gets to a step, where that is not straight there with the others. */
export type Manner = {
  /** seconds it waits for its turn */
  after?: number;
  /** how high it jumps on the way */
  hop?: number;
  /** faster and faster, as rain does, and not easing to a stop */
  falls?: boolean;
  /** how much hotter, and how much plainer, it is half-way */
  glow?: number;
  show?: number;
};

export const rect = (x: number, y: number, w: number, h: number, o = 0.18, hot = 0): Shape => ({ k: "rect", n: [x, y, w, h], o, hot });
export const box = (x: number, y: number, w: number, h: number, o = 0.6, hot = 0): Shape => ({ k: "box", n: [x, y, w, h], o, hot });
export const dot = (x: number, y: number, r: number, o = 1, hot = 0): Shape => ({ k: "dot", n: [x, y, r], o, hot, solid: true });
export const ring = (x: number, y: number, r: number, o = 0, hot = 1): Shape => ({ k: "ring", n: [x, y, r], o, hot });
export const line = (x1: number, y1: number, x2: number, y2: number, o = 0.3, hot = 0, w = 1.5): Shape => ({ k: "line", n: [x1, y1, x2, y2, w], o, hot });
/** An arch from one place to another on the same level, `high` at its top. */
export const arch = (x1: number, x2: number, y: number, high: number, o = 0.5, hot = 0): Shape => ({ k: "curve", n: [x1, y, (x1 + x2) / 2, y - 2 * high, x2, y], o, hot });
export const poly = (corners: number[][], o = 1, hot = 0): Shape => ({ k: "poly", n: corners.flat(), o, hot });
export const text = (x: number, y: number, t: string | number, o = 0.8, hot = 0, size = 12): Shape => ({ k: "text", n: [x, y, size], o, hot, t: String(t) });

/** One moment of a problem being solved, and the seconds taken to get to it. */
export type Step = { takes: number; shapes: Shape[] };

/** The longest a shape is on the move in one step. */
export const MOVE = 0.6;

/** The drawing's size: every problem is drawn to fill it, most of them on the same floor. */
export const WIDTH = 348;
export const HEIGHT = 208;
export const FLOOR = 196;

export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Where the `i`th of `n` things as wide as `w` starts, set in the middle with `gap` between. */
export const across = (i: number, n: number, w: number, gap: number) => (WIDTH - n * w - (n - 1) * gap) / 2 + i * (w + gap);
