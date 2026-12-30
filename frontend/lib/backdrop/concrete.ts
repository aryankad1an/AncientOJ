/** A block cast in concrete, which may be part of the way over one of its bottom edges. */
import type { Solid } from "./sunlit";

/** Told by x, z, width, depth; height, which way it is going in x and z, how far round; how much of the accent it wears, its own shade, and how far off the floor it is. */
export const concrete: Solid = {
  inputs: [4, 4, 3],
  points: 36,
  shape: `
layout(location=0) in vec4 stand;
layout(location=1) in vec4 going;
layout(location=2) in vec3 kind;
vec3 turned(vec3 p) {
  vec3 d = vec3(going.y, 0, going.z); float a = dot(p, d), c = cos(going.w), s = sin(going.w);
  return p - d * a + d * (a * c + p.y * s) + vec3(0, p.y * c - a * s - p.y, 0);
}
vec3 placed(out vec3 n, out vec3 face, out vec2 uv, out vec2 span, out vec2 info) {
  int f = gl_VertexID / 6; vec2 q = Q[gl_VertexID % 6]; float end = float(f % 2);
  vec3 dim = vec3(stand.z, going.x, stand.w), p;
  if (f < 2) { p = vec3(end, q.y, q.x); n = vec3(1, 0, 0); span = dim.zy; }
  else if (f < 4) { p = vec3(q.x, end, q.y); n = vec3(0, 1, 0); span = dim.xz; }
  else { p = vec3(q.x, q.y, end); n = vec3(0, 0, 1); span = dim.xy; }
  uv = q * span; info = kind.xy; n = face = turned(n * (end * 2. - 1.));
  vec3 edge = vec3(going.y > 0. ? dim.x : 0., 0, going.z > 0. ? dim.z : 0.);
  return vec3(stand.x, kind.z, stand.y) + edge + turned(p * dim - edge);
}`,
  surface: `
vec3 shade(vec3 n, vec2 uv, vec2 span, vec2 info, float s) {
  vec3 k = n * n;
  /* the shade of a side is told by where it faces, so it goes from one to the next as the block turns */
  vec3 top = mix(mix(mix(paper, vec3(1), .55), ink, .34 * (1. - s)), mix(paper * .58, mix(paper, ink, .13 + .07 * info.y), s), dark);
  vec3 front = mix(mix(paper, ink, mix(.62, .17 + .07 * info.y, s)), mix(paper * .5, mix(paper, ink, .40 + .08 * info.y), s), dark);
  vec3 side = mix(mix(paper, ink, .93), paper * .3, dark);
  vec3 c = top * k.y + (n.z > 0. ? front : side) * k.z + (n.x > 0. ? side : front) * k.x;
  vec3 hot = accent * (mix(.6, 1., s) * k.y + (n.z > 0. ? mix(.5, .8, s) : .3) * k.z + (n.x > 0. ? .3 : mix(.5, .8, s)) * k.x);
  c = mix(c, hot, info.x);

  /* the joints of the casting and the holes of the ties: the same whichever way up it stands */
  vec2 fw = max(fwidth(uv), vec2(1e-5)), cell = abs(fract(uv + .5) - .5) / fw, e = min(uv, span - uv) / fw;
  float inner = step(2., min(e.x, e.y)), joint = (1. - smoothstep(.4, 1.2, min(cell.x, cell.y))) * inner;
  float hole = 1. - smoothstep(.055, .055 + fw.x * 1.4, length(fract(uv) - .5));
  vec3 mark = n.x > .7 ? mix(c, paper, .16) : mix(c, ink * (1. - dark), .3);
  c = mix(c, mark, max(joint * .7, hole));

  float edge = 1. - smoothstep(.4, 1.3, min(e.x, e.y));
  return mix(c, dark > .5 ? mix(paper, ink, mix(.16, .5, k.y)) : ink, edge * mix(.55, .85, k.y));
}`,
};
