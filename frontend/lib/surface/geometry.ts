/**
 * Where text is on screen, and what is under a point. The browser is asked
 * only for the boxes of characters it has drawn, never where a caret should
 * go: browsers differ on that, and Safari's answers are wrong beside anything
 * that is not text.
 */
import { stops } from "./text";

/** Elements drawn in place of source characters, and how many each stands for. */
const STANDS = new WeakMap<Node, number>();

/** `el` is drawn in place of the next `n` characters of the source: a set formula, or marks not shown. */
export function stand<E extends HTMLElement>(el: E, n: number): E {
  STANDS.set(el, n);
  if (el.childNodes.length) el.contentEditable = "false";
  return el;
}

/** A piece of a drawn row, and the characters of the row it holds or stands for. */
type Piece = { node: Text | HTMLElement; text: boolean; from: number; to: number };

function piecesOf(el: Node): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  const walk = (n: Node) => {
    const stands = STANDS.get(n);
    const text = n.nodeType === Node.TEXT_NODE;
    if (stands === undefined && !text) return n.childNodes.forEach(walk);
    const from = at;
    at += stands ?? (n as Text).data.length;
    out.push({ node: n as Text | HTMLElement, text: stands === undefined, from, to: at });
  };
  walk(el);
  return out;
}

const sizeOf = (n: Node) => piecesOf(n).at(-1)?.to ?? 0;

/** How many characters of the row `el` are before the DOM point (`node`, `offset`). */
export function charsBefore(el: Node, node: Node, offset: number): number {
  let count = 0;
  const walk = (n: Node): boolean => {
    const stands = STANDS.get(n);
    if (stands !== undefined) {
      count += stands;
      return n.contains(node);
    }
    if (n === node) {
      if (n.nodeType === Node.TEXT_NODE) count += Math.min(offset, (n as Text).data.length);
      else for (let i = 0; i < offset && i < n.childNodes.length; i++) count += sizeOf(n.childNodes[i]);
      return true;
    }
    if (n.nodeType === Node.TEXT_NODE) count += (n as Text).data.length;
    else for (const c of Array.from(n.childNodes)) if (walk(c)) return true;
    return false;
  };
  walk(el);
  return count;
}

/** The DOM point for character `at` of the row `el`: in the text after it, where there is some on both sides. */
export function pointIn(el: HTMLElement, at: number): [Node, number] {
  const texts = piecesOf(el).filter((p) => p.text);
  const on = texts.find((p) => p.from <= at && at < p.to) ?? texts.find((p) => p.to === at) ?? texts.find((p) => p.from > at) ?? texts.at(-1);
  return on ? [on.node, Math.max(0, Math.min(at, on.to) - on.from)] : [el, 0];
}

export type Box = { left: number; right: number; top: number; bottom: number };

const rectsOf = (node: Node, a: number, b: number): Box[] => {
  const r = document.createRange();
  r.setStart(node, a);
  r.setEnd(node, b);
  // nothing is laid out outside a browser
  return r.getClientRects ? Array.from(r.getClientRects()) : [];
};

/** A character's box. At the end of a wrapped line Safari gives an empty one there first. */
const charBox = (node: Node, a: number, b: number): Box | undefined => {
  const all = rectsOf(node, a, b);
  return all.findLast((r) => r.right > r.left) ?? all.at(-1);
};

type Line = Box & { parts: (Box & { piece: Piece })[] };

/** The lines a row is wrapped into, top to bottom. */
export function linesIn(el: HTMLElement): Line[] {
  const out: Line[] = [];
  for (const piece of piecesOf(el)) {
    const boxes = piece.text ? rectsOf(piece.node, 0, piece.to - piece.from) : [(piece.node as HTMLElement).getBoundingClientRect()];
    for (const { left, right, top, bottom } of boxes) {
      if (right <= left) continue;
      const mid = (top + bottom) / 2;
      const last = out.at(-1);
      const part = { left, right, top, bottom, piece };
      if (last && ((mid > last.top && mid < last.bottom) || ((last.top + last.bottom) / 2 > top && (last.top + last.bottom) / 2 < bottom))) {
        last.parts.push(part);
        last.left = Math.min(last.left, left);
        last.right = Math.max(last.right, right);
        last.top = Math.min(last.top, top);
        last.bottom = Math.max(last.bottom, bottom);
      } else out.push({ left, right, top, bottom, parts: [part] });
    }
  }
  return out;
}

const away = (v: number, a: number, b: number) => (v < a ? a - v : v > b ? v - b : 0);

export const nearestLine = (lines: Line[], y: number) =>
  lines.reduce<Line | undefined>((best, l) => (best && away(y, best.top, best.bottom) <= away(y, l.top, l.bottom) ? best : l), undefined);

/**
 * The character edge nearest `x` on one line of a row. `side` says which way
 * the caret leans where a line wraps: -1 stays at this line's end, 1 goes to
 * the next one's start.
 */
export function nearestIn(line: Line, x: number): { at: number; side: 1 | -1 } {
  const part = line.parts.reduce((best, p) => (away(x, best.left, best.right) <= away(x, p.left, p.right) ? best : p));
  const { piece } = part;
  if (!piece.text) return x < (part.left + part.right) / 2 ? { at: piece.from, side: 1 } : { at: piece.to, side: -1 };

  const marks = stops((piece.node as Text).data);
  let best = { at: piece.from, side: 1 as 1 | -1 };
  let least = Infinity;
  for (let i = 0; i + 1 < marks.length; i++) {
    const b = charBox(piece.node, marks[i], marks[i + 1]);
    if (!b || (b.top + b.bottom) / 2 < part.top || (b.top + b.bottom) / 2 > part.bottom) continue;
    if (Math.abs(x - b.left) < least) [least, best] = [Math.abs(x - b.left), { at: piece.from + marks[i], side: 1 }];
    if (Math.abs(x - b.right) < least) [least, best] = [Math.abs(x - b.right), { at: piece.from + marks[i + 1], side: -1 }];
  }
  return best;
}

/** Where a caret at character `at` of the row `el` is drawn. */
export function caretIn(el: HTMLElement, at: number, side: 1 | -1): Box {
  const pieces = piecesOf(el);
  const after = () => {
    const p = pieces.find((q) => q.from <= at && at < q.to && (q.text || (q.node as HTMLElement).offsetWidth > 0));
    if (!p) return;
    if (!p.text) return (p.node as HTMLElement).getBoundingClientRect();
    const data = (p.node as Text).data;
    return charBox(p.node, at - p.from, stops(data).find((s) => s > at - p.from) ?? data.length);
  };
  const before = () => {
    const p = pieces.findLast((q) => q.from < at && at <= q.to && (q.text || (q.node as HTMLElement).offsetWidth > 0));
    if (!p) return;
    if (!p.text) return (p.node as HTMLElement).getBoundingClientRect();
    return charBox(p.node, stops((p.node as Text).data).findLast((s) => s < at - p.from) ?? 0, at - p.from);
  };
  const next = side > 0 ? after() : undefined;
  if (next) return { left: next.left, right: next.left, top: next.top, bottom: next.bottom };
  const prev = before();
  if (prev) return { left: prev.right, right: prev.right, top: prev.top, bottom: prev.bottom };
  const only = after();
  if (only) return { left: only.left, right: only.left, top: only.top, bottom: only.bottom };

  // a row with nothing on it: its line break has the place and height of the letters to come
  const end = el.querySelector("br")?.getBoundingClientRect();
  if (end && end.height > 0) return { left: end.left, right: end.left, top: end.top, bottom: end.bottom };
  const box = el.getBoundingClientRect();
  const css = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  const left = box.left + px(css.borderLeftWidth) + px(css.paddingLeft);
  const top = box.top + px(css.borderTopWidth) + px(css.paddingTop);
  const bottom = box.bottom - px(css.borderBottomWidth) - px(css.paddingBottom);
  const tall = Math.min(bottom - top, px(css.fontSize) * 1.25);
  return { left, right: left, top: (top + bottom - tall) / 2, bottom: (top + bottom + tall) / 2 };
}
