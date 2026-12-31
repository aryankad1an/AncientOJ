import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { Backdrop } from "@/components/ui";
import { STROKES } from "@/lib/backdrop/stage";
import { media, wait } from "../things";

/** A drawing surface that takes every call; how many times something was drawn on it, and whether it was given back. */
function surface() {
  const said = { drawn: 0, lost: 0 };
  const gl = new Proxy({} as Record<string, unknown>, {
    get: (_, name) =>
      name === "drawArraysInstanced" || name === "drawArrays" ? () => void said.drawn++
        : name === "getExtension" ? () => ({ loseContext: () => void said.lost++ })
          : /^[A-Z]/.test(String(name)) ? 1 : () => ({}),
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(gl as never);
  return said;
}

const motion = (less: boolean) => media(() => less);

let grown: () => void;
let seen: (now: boolean) => void;
let size: { width: number; height: number };
let frames: FrameRequestCallback[];
let now: number;
/** Lets a scene go on until it asks for no more; how often it drew. */
const settle = (said: { drawn: number }) => {
  const before = said.drawn, from = now;
  while (frames.length && now - from < 20000) frames.shift()!((now += 16));
  expect(frames).toEqual([]);
  return said.drawn - before;
};
const point = (clientX: number, clientY: number) =>
  window.dispatchEvent(Object.assign(new MouseEvent("pointermove", { clientX, clientY }), { pointerType: "mouse" }));

beforeEach(() => {
  now = 0;
  size = { width: 900, height: 600 };
  frames = [];
  vi.stubGlobal("ResizeObserver", class { constructor(f: () => void) { grown = f; } observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(f: (all: { isIntersecting: boolean }[]) => void) { seen = (now) => f([{ isIntersecting: now }]); }
    observe() {} disconnect() {}
  });
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() =>
    ({ left: 0, top: 0, right: size.width, bottom: size.height, ...size }) as DOMRect);
});

it("moves, and is given back when it goes", () => {
  motion(false);
  const said = surface();
  const { unmount, container } = render(<main><Backdrop scene="slabs" /></main>);
  const before = said.drawn;
  // what does not move is not drawn again, so it is given a while
  for (let t = 0; t < 8000; t += 40) frames.shift()!(t);
  expect(said.drawn).toBeGreaterThan(before);
  expect(frames).toHaveLength(1);
  unmount();
  expect(frames).toEqual([]);
  expect(said.lost).toBe(1);
  expect(container.querySelector("canvas")).toBeNull();
});

it.each(["slabs", "squares", "swell", "rules"] as const)("%s is one picture for somebody who asked for no motion", (scene) => {
  motion(true);
  const said = surface();
  render(<main><Backdrop scene={scene} /></main>);
  expect(said.drawn).toBeGreaterThan(0);
  expect(frames).toEqual([]);
});

it("is drawn at the size of what it lies behind, and again when that changes", () => {
  motion(true);
  const said = surface();
  const { container } = render(<main><Backdrop scene="slabs" /></main>);
  const canvas = container.querySelector("canvas")!, first = said.drawn;
  act(() => grown());
  expect([canvas.style.height, said.drawn]).toEqual(["600px", first]);
  size = { width: 900, height: 420 };
  act(() => grown());
  expect(canvas.style.height).toBe("420px");
  expect(said.drawn).toBeGreaterThan(first);
});

it("asks for no frames while it is out of sight", () => {
  motion(false);
  surface();
  render(<main><Backdrop scene="slabs" /></main>);
  act(() => seen(false));
  expect(frames).toEqual([]);
  act(() => seen(true));
  expect(frames).toHaveLength(1);
});

it("is made to fit once a changing size has settled, unseen until then", () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  motion(false);
  surface();
  size = { width: 900, height: 600 };
  const { container } = render(<main><Backdrop scene="slabs" /></main>);
  const canvas = container.querySelector("canvas")!, looks = () => [canvas.style.height, "away" in canvas.dataset, frames.length];
  for (const height of [500, 420]) {
    size = { width: 900, height };
    act(() => grown());
    wait(100);
    expect(looks()).toEqual(["600px", true, 0]);
  }
  wait(200);
  expect(looks()).toEqual(["420px", false, 1]);
});

it.each(["squares", "swell", "rules"] as const)("%s asks for frames only while the pointer has something moving", (scene) => {
  motion(false);
  const said = surface();
  render(<main><Backdrop scene={scene} /></main>);
  settle(said);
  point(400, 900);
  expect(settle(said)).toBe(0);
  point(400, 300);
  expect(settle(said)).toBeGreaterThan(10);
  point(400, 900);
  expect(settle(said)).toBeGreaterThan(10);
});

it.each([["is crossed by itself again and again on a touch screen", false], ["is left alone there for somebody who asked for no motion", true]])("%s", (_, less) => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  media((q) => q.includes("coarse") || less);
  const said = surface();
  const { unmount } = render(<main><Backdrop scene="rules" /></main>);
  const crossed = () => {
    if (less) expect(settle(said)).toBe(0);
    else expect(settle(said)).toBeGreaterThan(10);
  };
  settle(said);
  for (const ms of [STROKES.first, STROKES.most, STROKES.most]) {
    wait(ms);
    crossed();
  }
  // a mouse there has it to itself while it moves, and then it goes on
  point(400, 900);
  settle(said);
  wait(STROKES.most - 1);
  expect(settle(said)).toBe(0);
  wait(1);
  crossed();
  // nor does one come once it is out of sight, or gone
  act(() => seen(false));
  wait(STROKES.most);
  expect(frames).toEqual([]);
  act(() => seen(true));
  unmount();
  wait(STROKES.most);
  expect(frames).toEqual([]);
});
