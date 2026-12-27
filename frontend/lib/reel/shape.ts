/**
 * What the reel's problems are drawn with. A problem is a list of steps, and a
 * step is a list of shapes, the same ones in the same order each time; what is
 * between two steps is worked out by moving every number from one to the other.
 */
export type Shape = {
  k: "rect" | "box" | "dot" | "line" | "text";
  /** rect and box: x, y, w, h; dot: x, y, r; line: x1, y1, x2, y2, width; text: x, y, size */
  n: number[];
  /** opacity */
  o: number;
  /** 0 is ink, 1 the accent */
  hot: number;
  t?: string;
};

export const rect = (x: number, y: number, w: number, h: number, o = 0.18, hot = 0): Shape => ({ k: "rect", n: [x, y, w, h], o, hot });
export const box = (x: number, y: number, w: number, h: number, o = 0.6, hot = 0): Shape => ({ k: "box", n: [x, y, w, h], o, hot });
export const dot = (x: number, y: number, r: number, o = 1, hot = 0): Shape => ({ k: "dot", n: [x, y, r], o, hot });
export const line = (x1: number, y1: number, x2: number, y2: number, o = 0.3, hot = 0, w = 1.5): Shape => ({ k: "line", n: [x1, y1, x2, y2, w], o, hot });
export const text = (x: number, y: number, t: string | number, o = 0.8, hot = 0, size = 12): Shape => ({ k: "text", n: [x, y, size], o, hot, t: String(t) });

/** One moment of a problem being solved, and what is said of it. */
export type Step = { shapes: Shape[]; says: string };

export type Problem = {
  title: string;
  /** what is asked, in a line */
  asks: string;
  /** seconds from one step to the next */
  pace: number;
  steps: Step[];
};

/** The drawing's size: every problem is drawn to fill it, on the same floor. */
export const WIDTH = 348;
export const HEIGHT = 190;
export const FLOOR = 172;

export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Where the `i`th of `n` things as wide as `w` starts, set in the middle with `gap` between. */
export const across = (i: number, n: number, w: number, gap: number) => (WIDTH - n * w - (n - 1) * gap) / 2 + i * (w + gap);
