import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Segmented } from "@/components/ui";

type Ran = { from: string; cancel: () => void; onfinish?: () => void };
let ran: Ran[];
/** where the bar is while it is on its way */
let bar = new DOMRect(0, 0, 0, 0);
const AT: Record<string, DOMRect> = {
  off: new DOMRect(10, 0, 40, 20), on: new DOMRect(50, 0, 80, 20), auto: new DOMRect(130, 0, 40, 20),
};

beforeEach(() => {
  ran = [];
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Element.prototype.animate = function (frames: Keyframe[]) {
    const made: Ran = { from: String(frames[0].transform), cancel: vi.fn() };
    ran.push(made);
    return made as unknown as Animation;
  } as unknown as Element["animate"];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return this.matches(".seg__bar") ? bar : (AT[this.textContent!] ?? new DOMRect());
  });
});
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "animate");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const view = (value: string) => <Segmented options={["off", "on", "auto"]} value={value} onChange={() => {}} />;
const sliding = () => document.querySelector(".seg")!.hasAttribute("data-sliding");

it("slides its bar from the choice that was to the one that is, and from where it is when changed half way", () => {
  const { rerender } = render(view("off"));
  rerender(view("off"));
  expect(ran).toEqual([]);

  rerender(view("on"));
  expect(ran.map((r) => r.from)).toEqual(["translate(-40px, 0px) scale(0.5, 1)"]);
  expect(sliding()).toBe(true);

  bar = new DOMRect(30, 0, 60, 20);
  rerender(view("auto"));
  expect(ran[0].cancel).toHaveBeenCalledOnce();
  expect(ran[1].from).toBe("translate(-100px, 0px) scale(1.5, 1)");
  // the end of the one it left is not the end of this one
  act(() => ran[0].onfinish?.());
  expect(sliding()).toBe(true);
  act(() => ran[1].onfinish?.());
  expect(sliding()).toBe(false);
  expect(screen.getByRole("button", { name: "auto" })).toHaveAttribute("data-on", "true");
});

it("only changes over for a reader who wants less motion", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const { rerender } = render(view("off"));
  rerender(view("on"));
  expect(ran).toEqual([]);
  expect(sliding()).toBe(false);
});
