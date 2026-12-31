/** Runs a drawing behind a part of the page: its size, the words it keeps clear of, the theme, the pointer and the clock. */

/** left, top, right, bottom, in px of the backdrop */
export type Box = readonly [number, number, number, number];
type Colour = readonly [number, number, number];

export interface View {
  w: number;
  h: number;
  /** what is written over it, and has to stay readable */
  words: readonly Box[];
  pointer: readonly [number, number];
  /** where it is right now, while it is over the drawing; `pointer` comes after it at its ease */
  hand?: readonly [number, number];
  /** 0 to 1, as the pointer comes and goes */
  near: number;
  /** seconds it has been looked at */
  t: number;
  /** for somebody who asked for no motion: one picture */
  still: boolean;
  dark: boolean;
  paper: Colour;
  ink: Colour;
  accent: Colour;
}

export interface Scene {
  resize(v: View): void;
  /** True once nothing on it moves any more until the pointer does. */
  frame(v: View, dt: number): boolean | void;
}
/** One that is `flat` has no sides to smooth and nothing in front of anything else. */
export type MakeScene = ((gl: WebGL2RenderingContext) => Scene) & { flat?: boolean };

/** Milliseconds without a change after which a size is taken to have settled; it has faded by then. */
const SETTLES = 180;
/** No screen needs more points than this. */
const MOST_POINTS = 6e6;
/** Words this near the edge have nothing drawn in the margin, where it would be a sliver. */
const EDGE = 64;
const FAR = 1e4;
/** On a touch screen: milliseconds to the first stroke, and the least and the most from the end of one to the next. */
export const STROKES = { first: 700, least: 500, most: 2000 };

/** A way across a drawing that nobody's hand took, for a screen that nothing points at. */
interface Stroke { from: readonly [number, number]; over: readonly [number, number]; to: readonly [number, number]; lasts: number; t: number }

const between = (a: number, b: number) => a + Math.random() * (b - a);
/** Some way or other across: from one side to about the other, bent on the way. */
function stroke(w: number, h: number): Stroke {
  const y = () => between(0.1, 0.9) * h, ends = [between(0.03, 0.3) * w, between(0.7, 0.97) * w];
  if (Math.random() < 0.5) ends.reverse();
  return { from: [ends[0], y()], over: [between(0.3, 0.7) * w, y()], to: [ends[1], y()], lasts: between(0.7, 1.5), t: 0 };
}
/** Where it has come to; it sets off and arrives gently. */
function reached({ from, over, to, lasts, t }: Stroke): [number, number] {
  const k = (1 - Math.cos(Math.PI * Math.min(1, t / lasts))) / 2;
  const at = (i: 0 | 1) => (1 - k) ** 2 * from[i] + 2 * k * (1 - k) * over[i] + k * k * to[i];
  return [at(0), at(1)];
}

const colour = (css: CSSStyleDeclaration, name: string): Colour => {
  const v = css.getPropertyValue(`--${name}`).trim();
  return [1, 3, 5].map((i) => (parseInt(v.slice(i, i + 2), 16) || 0) / 255) as unknown as Colour;
};

/** The box around what is written in an element, or can be pressed in it; not the empty rest of its column. */
export function wordsOf(el: Element, from: DOMRect, width: number): Box | null {
  const rects: DOMRect[] = [];
  const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (text.nextNode()) {
    if (!text.currentNode.textContent?.trim() || text.currentNode.parentElement?.closest(".sr-only, .pop__panel")) continue;
    const range = document.createRange();
    range.selectNodeContents(text.currentNode);
    rects.push(...range.getClientRects());
  }
  for (const control of el.querySelectorAll("a, button, input")) if (!control.closest(".pop__panel")) rects.push(control.getBoundingClientRect());
  if (!rects.length) return null;
  const l = Math.min(...rects.map((r) => r.left)) - from.left, r = Math.max(...rects.map((r) => r.right)) - from.left;
  return [
    l < EDGE ? -FAR : l, Math.min(...rects.map((r) => r.top)) - from.top,
    r > width - EDGE ? width + FAR : r, Math.max(...rects.map((r) => r.bottom)) - from.top,
  ];
}

/** Draws a scene in `host`, which lies under everything else in its parent. Returns what takes it away. */
export function stage(host: HTMLElement, make: MakeScene): () => void {
  const over = host.parentElement!;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: !make.flat, depth: !make.flat, powerPreference: "low-power" });
  // decoration: a browser that cannot draw it shows the plain page
  if (!gl) return () => {};
  host.append(canvas);

  const quiet = window.matchMedia("(prefers-reduced-motion: reduce)");
  const v: View = {
    w: 0, h: 0, words: [], pointer: [-FAR, -FAR], near: 0, t: 0, still: quiet.matches,
    dark: false, paper: [0, 0, 0], ink: [0, 0, 0], accent: [0, 0, 0],
  };
  const aim = { x: -FAR, y: -FAR, on: false };
  /** Where the pointer went in the window, until a frame has made use of it. */
  let went: readonly [number, number] | undefined, inSight = true;
  /** The timer that runs while the size is still changing. */
  let settling = 0;
  /** What crosses it by itself on a touch screen, and the timer until the next. One that moves anyway needs none. */
  const touch = window.matchMedia("(pointer: coarse)");
  let crossing: Stroke | undefined, waiting = 0;
  let scene: Scene | null = make(gl);
  let fitted = "", asked = 0, last: number | undefined;

  const colours = () => {
    const css = getComputedStyle(document.documentElement);
    Object.assign(v, { paper: colour(css, "paper"), ink: colour(css, "ink"), accent: colour(css, "accent") });
    v.dark = document.documentElement.dataset.theme === "dark";
  };

  /** Whether there is more to come. */
  const draw = (dt: number) => {
    if (went) {
      const at = canvas.getBoundingClientRect();
      Object.assign(aim, { x: went[0] - at.left, y: went[1] - at.top, on: went[0] >= at.left && went[0] < at.right && went[1] >= at.top && went[1] < at.bottom });
      went = undefined;
    }
    if (crossing) {
      crossing.t += dt;
      const [x, y] = reached(crossing);
      Object.assign(aim, { x, y, on: crossing.t < crossing.lasts });
      if (!aim.on) {
        crossing = undefined;
        rest(between(STROKES.least, STROKES.most));
      }
    }
    const k = 1 - Math.exp(-dt * 7);
    v.pointer = v.near < 0.01 ? [aim.x, aim.y] : [v.pointer[0] + (aim.x - v.pointer[0]) * k, v.pointer[1] + (aim.y - v.pointer[1]) * k];
    const to = aim.on ? 1 : 0;
    v.near += (to - v.near) * (1 - Math.exp(-dt * 4));
    // near enough is there
    if (Math.abs(to - v.near) < 0.004) v.near = to;
    if (Math.hypot(aim.x - v.pointer[0], aim.y - v.pointer[1]) < 0.2) v.pointer = [aim.x, aim.y];
    const there = v.near === to && (!to || (v.pointer[0] === aim.x && v.pointer[1] === aim.y));
    v.hand = aim.on ? [aim.x, aim.y] : undefined;
    return !scene?.frame(v, dt) || !there || !!crossing;
  };

  const measure = () => {
    const at = over.getBoundingClientRect(), w = Math.round(at.width), h = Math.round(at.height);
    const words = [...over.querySelectorAll("[data-clear]")].map((el) => wordsOf(el, at, w)).filter((b) => b !== null);
    return { w, h, words, now: w && h ? JSON.stringify([w, h, words.map((b) => b.map(Math.round)), v.still]) : fitted };
  };

  const fit = () => {
    const { w, h, words, now } = measure();
    if (now === fitted) return;
    fitted = now;
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MOST_POINTS / (w * h)));
    Object.assign(v, { w, h, words });
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    gl.viewport(0, 0, canvas.width, canvas.height);
    scene?.resize(v);
    draw(0);
  };

  const tick = (now: number) => {
    const dt = last === undefined ? 0 : Math.min(now - last, 50) / 1000;
    last = now;
    v.t += dt;
    asked = draw(dt) ? requestAnimationFrame(tick) : 0;
  };
  const run = () => {
    cancelAnimationFrame(asked);
    [asked, last] = [0, undefined];
    if (!v.still && inSight && !settling) asked = requestAnimationFrame(tick);
  };
  /** Lets it be for so long, and then has something cross it, where nothing can point at it. */
  const rest = (ms: number) => {
    clearTimeout(waiting);
    if (!touch.matches || !make.flat || v.still || !inSight) return;
    waiting = window.setTimeout(() => {
      crossing = stroke(v.w, v.h);
      if (!asked) run();
    }, ms);
  };
  /** Made to fit again out of sight: it fades, waits until the size has settled, and comes back. */
  const refit = () => {
    if (v.still || !fitted) { fit(); return; }
    if (!settling && measure().now === fitted) return;
    canvas.dataset.away = "";
    clearTimeout(settling);
    settling = window.setTimeout(() => {
      settling = 0;
      fit();
      delete canvas.dataset.away;
      run();
    }, SETTLES);
    run();
  };

  const gone = new AbortController(), { signal } = gone;
  const sized = new ResizeObserver(refit);
  sized.observe(over);
  // scrolled past, it waits
  const watched = new IntersectionObserver((all) => {
    const now = all[all.length - 1].isIntersecting;
    if (now === inSight) return;
    inSight = now;
    if (!crossing) rest(STROKES.first);
    run();
  });
  watched.observe(over);
  const themed = new MutationObserver(() => { colours(); draw(0); });
  themed.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  // the words are where they will be once their own type is here
  document.fonts?.ready.then(() => { if (!signal.aborted) refit(); });
  quiet.addEventListener("change", () => { v.still = quiet.matches; crossing = undefined; aim.on = false; fit(); rest(STROKES.first); run(); }, { signal });
  touch.addEventListener("change", () => { if (!crossing) rest(STROKES.first); }, { signal });
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); scene = null; }, { signal });
  canvas.addEventListener("webglcontextrestored", () => { scene = make(gl); fitted = ""; fit(); }, { signal });
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    // a mouse on such a screen has it to itself for as long as it moves
    crossing = undefined;
    rest(STROKES.most);
    went = [e.clientX, e.clientY];
    if (!asked) run();
  }, { passive: true, signal });
  document.documentElement.addEventListener("pointerleave", () => { went = undefined; aim.on = false; if (!asked) run(); }, { signal });

  colours();
  fit();
  rest(STROKES.first);
  run();
  return () => {
    gone.abort();
    cancelAnimationFrame(asked);
    clearTimeout(settling);
    clearTimeout(waiting);
    sized.disconnect();
    watched.disconnect();
    themed.disconnect();
    canvas.remove();
    // a browser keeps only so many of these; it is not left to be collected
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
