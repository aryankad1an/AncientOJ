/** Lines written in a hand that says nothing: humps, loops and tails, joined up into words. */
import { hash } from "./noise";

/** A point of a word: along the line, above the line, seconds since the line was begun, and how far along the stroke. */
export type Point = readonly [x: number, y: number, t: number, s: number];
export interface Word {
  points: Point[];
  /** it keeps the accent, as a link does */
  marked: boolean;
}

/** How far a letter goes above the line and below it; a small letter is about 1 high. */
export const ABOVE = 2.3, BELOW = 1.25;
/** From one line to the next. */
export const PITCH = 3.7;
const SLANT = 0.3;
const SPACE = 1.15;
/** Points in a letter. */
const FINE = 26;
/** How much the turns at the top and at the line are flattened, so that none is too sharp for a wall to follow. */
const ROUND = 0.06;

/** Seconds for a letter, for each unit of its way, and to lift the pen over a space. */
const LETTER = 0.13, UNIT = 0.055, LIFT = 0.22;

/** `wide` along the line, `up` from it, and how far it `turns` back on itself. */
interface Letter { wide: number; up: number; turns: number }

/** Words to fill a line of a length, and the seconds it takes to write them. */
export function written(seed: number, length: number): { words: Word[]; takes: number } {
  let turns = 0, t = 0, x = 0;
  const chance = () => hash(++turns, seed, 3);
  const letter = (first: boolean, last: string): [string, Letter] => {
    const k = chance(), v = chance();
    if (k < 0.2 && last !== "tall") return ["tall", { wide: 0.8, up: 1.95 + v * 0.35, turns: 0.34 }];
    if (k < 0.32 && !first && last === "small") return ["tail", { wide: 0.95, up: -0.95 - v * 0.3, turns: 0.33 }];
    if (k < 0.66) return ["small", { wide: 0.86, up: 0.85 + v * 0.25, turns: 0.3 }];
    return ["small", { wide: 0.74 + v * 0.2, up: 0.8 + v * 0.3, turns: 0 }];
  };

  const words: Word[] = [];
  for (;;) {
    const letters: Letter[] = [];
    let wide = 0, last = "";
    for (let n = 2 + Math.floor(chance() * 7); n > 0; n--) {
      const [kind, l] = letter(!letters.length, last);
      if (x + wide + l.wide + 0.8 > length) break;
      letters.push(l);
      wide += l.wide;
      last = kind;
    }
    if (letters.length < 2) return { words, takes: t };

    const points: [number, number, number, number][] = [];
    let s = 0;
    for (const { wide: w, up, turns: r } of letters) {
      for (let i = points.length ? 1 : 0; i <= FINE; i++) {
        const a = (i / FINE) * 2 * Math.PI, y = (up / 2) * (1 - (Math.cos(a) - ROUND * Math.cos(3 * a)) / (1 - ROUND));
        const px = x + (w * i) / FINE + r * Math.sin(a) + SLANT * y, from = points.at(-1);
        const step = from ? Math.hypot(px - from[0], y - from[1]) : 0;
        s += step;
        t += from ? LETTER / FINE + step * UNIT : 0;
        points.push([px, y, t, s]);
      }
      x += w;
    }
    words.push({ points, marked: chance() < 0.1 });
    x += SPACE;
    t += LIFT;
  }
}
