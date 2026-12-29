import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { Backdrop } from "@/components/ui";

/** A drawing surface that takes every call; how often it was drawn on, and whether it was given back. */
function surface() {
  const said = { drawn: 0, lost: 0 };
  const gl = new Proxy({} as Record<string, unknown>, {
    get: (_, name) =>
      name === "drawArraysInstanced" ? () => void said.drawn++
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

it.each(["slabs", "labyrinth"] as const)("%s moves, and is given back when it goes", (scene) => {
  motion(false);
  const said = surface();
  const { unmount, container } = render(<main><Backdrop scene={scene} /></main>);
  const before = said.drawn;
  frames.shift()!(16);
  expect(said.drawn).toBe(before + 1);
  expect(frames).toHaveLength(1);
  unmount();
  expect(frames).toEqual([]);
  expect(said.lost).toBe(1);
  expect(container.querySelector("canvas")).toBeNull();
});

it.each(["slabs", "labyrinth"] as const)("%s is one picture for somebody who asked for no motion", (scene) => {
  motion(true);
  const said = surface();
  render(<main><Backdrop scene={scene} /></main>);
  expect(said.drawn).toBeGreaterThan(0);
  expect(frames).toEqual([]);
});

it("stays as it is while a list gets shorter, and is made again only for a longer one", () => {
  motion(true);
  const said = surface();
  const { container } = render(<main><Backdrop scene="labyrinth" /></main>);
  const canvas = container.querySelector("canvas")!, first = said.drawn;
  size = { width: 900, height: 420 };
  act(() => grown());
  expect([canvas.style.height, said.drawn]).toEqual(["600px", first]);
  size = { width: 900, height: 9000 };
  act(() => grown());
  // and however long the page, the drawing ends
  expect(canvas.style.height).toBe("1800px");
  expect(container.querySelector(".backdrop")).toHaveAttribute("data-cut");
});
