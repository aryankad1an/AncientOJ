/** Boxes standing on a grid, seen from a corner with no perspective, in one hard light that casts real shadows. */
import { build } from "./program";
import type { View } from "./stage";

/** Towards the light. */
export const SUN = [-0.62, 0.62, 0.34] as const;

const VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec4 rect;   // x, z, width, depth
layout(location=1) in vec2 kind;   // height, how much of the accent
uniform vec3 R, U, V; uniform vec2 size; uniform float unit;
out vec3 world; out vec2 uv; flat out vec2 span; flat out int face; flat out vec2 info;
const vec2 Q[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1));
void main() {
  face = gl_VertexID / 6;
  vec2 q = Q[gl_VertexID % 6];
  vec3 dim = vec3(rect.z, kind.x, rect.w), p;
  if (face == 0) { p = vec3(q.x, 1, q.y); span = dim.xz; }
  else if (face == 1) { p = vec3(1, q.y, q.x); span = dim.zy; }
  else { p = vec3(q.x, q.y, 1); span = dim.xy; }
  world = vec3(rect.x, 0, rect.y) + p * dim;
  uv = q * span; info = kind;
  gl_Position = vec4(dot(world, R) * unit * 2. / size.x, dot(world, U) * unit * 2. / size.y, -dot(world, V) / 1000., 1);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D heights;
uniform vec2 origin; uniform vec3 paper, ink, accent; uniform float dark, top, grain;
in vec3 world; in vec2 uv; flat in vec2 span; flat in int face; flat in vec2 info;
out vec4 o;
const vec3 L = normalize(vec3(${SUN.join(", ")}));
float high(ivec2 c) {
  ivec2 s = textureSize(heights, 0);
  return any(lessThan(c, ivec2(0))) || any(greaterThanEqual(c, s)) ? 0. : texelFetch(heights, c, 0).r;
}
/* from cell to cell towards the light, until something stands in the way */
float lit(vec3 p) {
  vec2 g = p.xz - origin, d = L.xz;
  ivec2 c = ivec2(floor(g)), s = ivec2(sign(d));
  vec2 inv = 1. / abs(d), t = (vec2(d.x > 0. ? 1. - fract(g.x) : fract(g.x), d.y > 0. ? 1. - fract(g.y) : fract(g.y))) * inv;
  for (int i = 0; i < 22; i++) {
    float at; if (t.x < t.y) { at = t.x; t.x += inv.x; c.x += s.x; } else { at = t.y; t.y += inv.y; c.y += s.y; }
    float y = p.y + at * L.y;
    if (y > top) break;
    if (high(c) > y + .004) return 0.;
  }
  return 1.;
}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  float h = info.x, up = clamp(h / .5, 0., 1.);
  vec3 n = face == 0 ? vec3(0,1,0) : face == 1 ? vec3(1,0,0) : vec3(0,0,1);
  float sun = face == 1 ? 0. : lit(world + n * .002);
  vec3 lightTop = mix(paper, vec3(1), .55 * up), darkTop = mix(paper, ink, up * (.07 + .13 * min(h / 4., 1.)));
  vec3 col;
  if (face == 0) col = mix(mix(lightTop, ink, .34), lightTop, sun) * (1. - dark) + mix(paper * .58, darkTop, sun) * dark;
  else if (face == 2) col = mix(mix(paper, ink, .62), mix(paper, ink, .2), sun) * (1. - dark) + mix(paper * .5, mix(paper, ink, .44), sun) * dark;
  else col = mix(mix(paper, ink, .93), paper * .3, dark);

  if (info.y > 0.) {
    vec3 a = face == 0 ? accent * mix(.62, 1., sun) : face == 2 ? accent * mix(.5, .8, sun) : accent * .3;
    col = mix(col, a, info.y);
  }

  vec2 fw = fwidth(uv);
  if (face != 0) {
    /* the marks the boards left, and the holes of the ties */
    float drop = span.y - uv.y;
    float seam = smoothstep(.5 - 2.2 * fw.y, .5, abs(fract(drop * 2.) - .5)) * step(.2, drop);
    vec2 tie = vec2(fract(uv.x) - .5, fract(drop) - .5);
    float hole = 1. - smoothstep(.055, .055 + fw.x * 1.4, length(tie));
    col = mix(col, face == 1 ? mix(col, paper, .16) : mix(col, ink * (1. - dark), .3), max(seam * .7, hole) * grain);
  }
  col *= 1. + (hash(floor(world.xz * 14.) + floor(world.y * 14.) * 7.1) - .5) * .035 * up;

  /* every edge is drawn; on what lies flat it is no more than a joint in the floor */
  vec2 e = min(uv, span - uv) / max(fw, vec2(1e-5));
  float edge = 1. - smoothstep(.4, 1.3, min(e.x, e.y));
  vec3 line = dark > .5 ? mix(paper, ink, face == 0 ? .5 : .16) : ink;
  col = mix(col, line, edge * mix(.1, face == 0 ? .85 : .55, up));
  o = vec4(col, 1);
}`;

export interface Grid { x0: number; z0: number; nx: number; nz: number }

/** What a box is told by: x, z, width, depth, height, and how much of the accent it wears. */
export const FIELDS = 6;

/** Clear floor kept around the words, in px. */
const MARGIN = 22;

/** Where the floor is looked at from: `yaw` and `pitch` in degrees. */
export function camera(yaw: number, pitch: number) {
  const a = (yaw * Math.PI) / 180, e = (pitch * Math.PI) / 180;
  const R = [Math.cos(a), 0, -Math.sin(a)];
  const U = [-Math.sin(e) * Math.sin(a), Math.cos(e), -Math.sin(e) * Math.cos(a)];
  const V = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
  type Seen = Pick<View, "w" | "h">;

  /** Where on the page a point of the floor is seen. */
  const seen = (v: Seen, unit: number, x: number, z: number) =>
    [v.w / 2 + (R[0] * x + R[2] * z) * unit, v.h / 2 - (U[0] * x + U[2] * z) * unit] as const;
  /** The point of the floor seen at a place on the page. */
  const floor = (v: Seen, unit: number, sx: number, sy: number) => {
    const r = (sx - v.w / 2) / unit, f = (v.h / 2 - sy) / unit / Math.sin(e);
    return [R[0] * r - Math.sin(a) * f, R[2] * r - Math.cos(a) * f] as const;
  };
  /** How high something may stand at a point of the floor and still be clear of every word. */
  const room = (v: Seen & Pick<View, "words">, unit: number, x: number, z: number) => {
    const [sx, sy] = seen(v, unit, x, z), m = MARGIN + unit * 0.8;
    let least = Infinity;
    for (const [l, t, r, b] of v.words) least = Math.min(least, Math.max(0, l - m - sx, sx - r - m, t - m - sy, sy - b - m) / (unit * Math.cos(e)));
    return least;
  };
  return {
    R, U, V, seen, floor, room,
    /** The same for a whole cell, whose corner nearest the words settles it. */
    rooms(v: Seen & Pick<View, "words">, unit: number, { x0, z0, nx, nz }: Grid) {
      const wide = nx + 1, at = Float64Array.from({ length: wide * (nz + 1) }, (_, i) => room(v, unit, x0 + (i % wide), z0 + Math.floor(i / wide)));
      return (x: number, z: number) => { const i = (z - z0) * wide + x - x0; return Math.min(at[i], at[i + 1], at[i + wide], at[i + wide + 1]); };
    },
    /** The cells in view, with room below for what stands up into it. */
    grid(v: Seen, unit: number, top: number): Grid {
      const more = top * unit * Math.cos(e) + unit;
      const corners = [[0, -unit], [v.w, -unit], [0, v.h + more], [v.w, v.h + more]].map(([x, y]) => floor(v, unit, x, y));
      const [x0, z0] = [0, 1].map((k) => Math.floor(Math.min(...corners.map((c) => c[k]))) - 2);
      const [x1, z1] = [0, 1].map((k) => Math.ceil(Math.max(...corners.map((c) => c[k]))) + 2);
      return { x0, z0, nx: x1 - x0, nz: z1 - z0 };
    },
  };
}

/** `grain` is how plainly the casting shows on the sides. */
export function blocks(gl: WebGL2RenderingContext, look: ReturnType<typeof camera>, { grain }: { grain: number }) {
  const [program] = build(gl, [VERTEX, FRAGMENT]);
  const at = Object.fromEntries(["R", "U", "V", "size", "unit", "origin", "paper", "ink", "accent", "dark", "top", "grain"].map((n) => [n, gl.getUniformLocation(program, n)]));

  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (const [i, n, from] of [[0, 4, 0], [1, 2, 16]]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, FIELDS * 4, from);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  gl.enable(gl.DEPTH_TEST);
  gl.useProgram(program);

  let g: Grid = { x0: 0, z0: 0, nx: 0, nz: 0 }, px = 1, heights = new Float32Array(0), painted: View["paper"] | undefined;
  return {
    resize(unit: number, grid: Grid) {
      [px, g, painted] = [unit, grid, undefined];
      heights = new Float32Array(g.nx * g.nz);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, g.nx, g.nz, 0, gl.RED, gl.FLOAT, heights);
    },
    draw(v: View, boxes: Float32Array) {
      let moved = false, top = 0;
      for (let o = 0; o < boxes.length; o += FIELDS) {
        const first = (boxes[o + 1] - g.z0) * g.nx + boxes[o] - g.x0, h = boxes[o + 4];
        if (h > top) top = h;
        if (heights[first] === h) continue;
        moved = true;
        for (let dz = 0; dz < boxes[o + 3]; dz++) heights.fill(h, first + dz * g.nx, first + dz * g.nx + boxes[o + 2]);
      }
      // the picture there is stays until there is another
      if (!moved && painted === v.paper) return;
      if (painted !== v.paper) {
        painted = v.paper;
        for (const [n, value] of Object.entries({ R: look.R, U: look.U, V: look.V, paper: v.paper, ink: v.ink, accent: v.accent })) gl.uniform3fv(at[n], value);
        gl.uniform2f(at.size, v.w, v.h);
        gl.uniform2f(at.origin, g.x0, g.z0);
        for (const [n, value] of Object.entries({ unit: px, grain, dark: v.dark ? 1 : 0 })) gl.uniform1f(at[n], value);
        gl.clearColor(v.paper[0], v.paper[1], v.paper[2], 1);
      }
      // the way to the light is followed no higher than anything stands
      gl.uniform1f(at.top, top);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, g.nx, g.nz, gl.RED, gl.FLOAT, heights);
      gl.bufferData(gl.ARRAY_BUFFER, boxes, gl.STREAM_DRAW);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 18, boxes.length / FIELDS);
    },
  };
}
