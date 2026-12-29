const frac = (n: number) => n - Math.floor(n);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A number from 0 to 1 that is always the same for a cell; `s` tells one use of it from another. */
export const hash = (x: number, y: number, s: number) => frac(Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453);

/** Smooth noise in three directions, 0 to 1. */
export function noise(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x - i), v = s(y - j);
  const layer = (q: number) => mix(mix(hash(i, j, q), hash(i + 1, j, q), u), mix(hash(i, j + 1, q), hash(i + 1, j + 1, q), u), v);
  return mix(layer(k), layer(k + 1), s(z - k));
}
