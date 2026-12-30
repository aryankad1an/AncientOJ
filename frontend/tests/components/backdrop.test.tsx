import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { Backdrop } from "@/components/ui";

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

const motion = (less: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches: less, addEventListener() {}, removeEventListener() {} }));

let grown: () => void;
let size: { width: number; height: number };
let frames: FrameRequestCallback[];
beforeEach(() => {
  size = { width: 900, height: 600 };
  frames = [];
  vi.stubGlobal("ResizeObserver", class { constructor(f: () => void) { grown = f; } observe() {} disconnect() {} });
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal("cancelAnimationFrame", () => { frames = []; });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() =>
    ({ left: 0, top: 0, right: size.width, bottom: size.height, ...size }) as DOMRect);
});

it.each(["slabs", "monoliths", "ranks", "script"] as const)("%s moves, and is given back when it goes", (scene) => {
  motion(false);
  const said = surface();
  const { unmount, container } = render(<main><Backdrop scene={scene} /></main>);
  const before = said.drawn;
  frames.shift()!(16);
  expect(said.drawn).toBeGreaterThan(before);
  expect(frames).toHaveLength(1);
  unmount();
  expect(frames).toEqual([]);
  expect(said.lost).toBe(1);
  expect(container.querySelector("canvas")).toBeNull();
});

it.each(["slabs", "monoliths", "ranks", "script"] as const)("%s is one picture for somebody who asked for no motion", (scene) => {
  motion(true);
  const said = surface();
  render(<main><Backdrop scene={scene} /></main>);
  expect(said.drawn).toBeGreaterThan(0);
  expect(frames).toEqual([]);
});

it("is drawn at the size of what it lies behind, and again when that changes", () => {
  motion(true);
  const said = surface();
  const { container } = render(<main><Backdrop scene="monoliths" /></main>);
  const canvas = container.querySelector("canvas")!, first = said.drawn;
  act(() => grown());
  expect([canvas.style.height, said.drawn]).toEqual(["600px", first]);
  size = { width: 900, height: 420 };
  act(() => grown());
  expect(canvas.style.height).toBe("420px");
  expect(said.drawn).toBeGreaterThan(first);
});
