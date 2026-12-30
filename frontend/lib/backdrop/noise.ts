const frac = (n: number) => n - Math.floor(n);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** A number from 0 to 1 that is always the same for a cell; `s` tells one use of it from another. */
export const hash = (x: number, y: number, s: number) => frac(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453);

/** The numbers asked for last, each in a place of its own: neighbours ask for the same ones over and over. */
const SIDE = 32, LAYERS = 4;
const kept = new Float64Array(SIDE * SIDE * LAYERS), whose = new Int32Array(kept.length * 3).fill(1 << 30);
function corner(x: number, y: number, s: number) {
  const i = (x & (SIDE - 1)) + SIDE * ((y & (SIDE - 1)) + SIDE * (s & (LAYERS - 1))), k = i * 3;
  if (whose[k] !== x || whose[k + 1] !== y || whose[k + 2] !== s) {
    whose[k] = x; whose[k + 1] = y; whose[k + 2] = s;
    kept[i] = hash(x, y, s);
  }
  return kept[i];
}

/** Smooth noise in three directions, 0 to 1. */
export function noise(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = smooth(x - i), v = smooth(y - j);
  const low = mix(mix(corner(i, j, k), corner(i + 1, j, k), u), mix(corner(i, j + 1, k), corner(i + 1, j + 1, k), u), v);
  const high = mix(mix(corner(i, j, k + 1), corner(i + 1, j, k + 1), u), mix(corner(i, j + 1, k + 1), corner(i + 1, j + 1, k + 1), u), v);
  return mix(low, high, smooth(z - k));
}
