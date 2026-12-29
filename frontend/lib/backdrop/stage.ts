/** Runs a drawing behind a part of the page: its size, the words it keeps clear of, the theme, the pointer and the clock. */

/** left, top, right, bottom, in px of the backdrop */
export type Box = readonly [number, number, number, number];
type Colour = readonly [number, number, number];

export interface View {
  w: number;
  h: number;
  /** what is written over it, and has to stay readable */
  words: readonly Box[];
  /** nothing stands past here: the drawing stops before the page does */
  end: number;
  pointer: readonly [number, number];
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
  frame(v: View, dt: number): void;
}
export type MakeScene = (gl: WebGL2RenderingContext) => Scene;

/** A long page is not drawn on all the way down, and no screen needs more points than this. */
export const DEEPEST = 1800;
const MOST_POINTS = 6e6;
/** Words this near the edge have nothing drawn in the margin, where it would be a sliver. */
const EDGE = 64;
const FAR = 1e4;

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
  for (const control of el.querySelectorAll("button, input")) if (!control.closest(".pop__panel")) rects.push(control.getBoundingClientRect());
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
  const gl = canvas.getContext("webgl2", { alpha: false, powerPreference: "low-power" });
  // decoration: a browser that cannot draw it shows the plain page
  if (!gl) return () => {};
  host.append(canvas);

  const quiet = window.matchMedia("(prefers-reduced-motion: reduce)");
  const v: View = {
    w: 0, h: 0, words: [], end: 0, pointer: [-FAR, -FAR], near: 0, t: 0, still: quiet.matches,
    dark: false, paper: [0, 0, 0], ink: [0, 0, 0], accent: [0, 0, 0],
  };
  const aim = { x: -FAR, y: -FAR, on: false };
  let scene: Scene | null = make(gl);
  let fitted = "", asked = 0, last: number | undefined;

  const colours = () => {
    const css = getComputedStyle(document.documentElement);
    Object.assign(v, { paper: colour(css, "paper"), ink: colour(css, "ink"), accent: colour(css, "accent") });
    v.dark = document.documentElement.dataset.theme === "dark";
  };

  const draw = (dt: number) => {
    const k = 1 - Math.exp(-dt * 7);
    v.pointer = v.near < 0.01 ? [aim.x, aim.y] : [v.pointer[0] + (aim.x - v.pointer[0]) * k, v.pointer[1] + (aim.y - v.pointer[1]) * k];
    v.near += ((aim.on ? 1 : 0) - v.near) * (1 - Math.exp(-dt * 4));
    scene?.frame(v, dt);
  };

  const fit = () => {
    const at = over.getBoundingClientRect(), w = Math.round(at.width);
    if (!w) return;
    // a list that gets shorter leaves the drawing as it is, under the end of the page; only one that outgrows it is a new one
    const need = Math.min(DEEPEST, Math.round(at.height)), h = w === v.w ? Math.max(need, v.h) : need;
    const words = [...over.querySelectorAll("[data-clear]")].map((el) => wordsOf(el, at, w)).filter((b) => b !== null);
    const now = JSON.stringify([w, h, words.map((b) => b.map(Math.round)), v.still]);
    if (now === fitted) return;
    fitted = now;
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MOST_POINTS / (w * h)));
    Object.assign(v, { w, h, words, end: h < DEEPEST ? Infinity : h - 90 });
    host.toggleAttribute("data-cut", h >= DEEPEST);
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
    // scrolled past, it waits
    if (canvas.getBoundingClientRect().bottom > 0) { v.t += dt; draw(dt); }
    asked = requestAnimationFrame(tick);
  };
  const run = () => {
    cancelAnimationFrame(asked);
    last = undefined;
    if (!v.still) asked = requestAnimationFrame(tick);
  };

  const gone = new AbortController(), { signal } = gone;
  const sized = new ResizeObserver(fit);
  sized.observe(over);
  const themed = new MutationObserver(() => { colours(); draw(0); });
  themed.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  // the words are where they will be once their own type is here
  document.fonts?.ready.then(() => { if (!signal.aborted) fit(); });
  quiet.addEventListener("change", () => { v.still = quiet.matches; fit(); run(); }, { signal });
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); scene = null; }, { signal });
  canvas.addEventListener("webglcontextrestored", () => { scene = make(gl); fitted = ""; fit(); }, { signal });
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const at = canvas.getBoundingClientRect();
    Object.assign(aim, { x: e.clientX - at.left, y: e.clientY - at.top, on: e.clientY > at.top });
  }, { passive: true, signal });
  document.documentElement.addEventListener("pointerleave", () => { aim.on = false; }, { signal });

  colours();
  fit();
  run();
  return () => {
    gone.abort();
    cancelAnimationFrame(asked);
    sized.disconnect();
    themed.disconnect();
    canvas.remove();
    // a browser keeps only so many of these; it is not left to be collected
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
