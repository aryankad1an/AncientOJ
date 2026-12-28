import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Glide, SplitPane } from "@/components/ui";

type Ran = { el: Element; frames: Keyframe[]; ms: number; onfinish?: () => void; oncancel?: () => void; cancel: () => void };
let ran: Ran[];

/* the pane opens at the right of the rest, 400 of its 1000 wide; "low" is where the part that changes its line stands */
beforeEach(() => {
  ran = [];
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.animate = function (this: Element, frames: Keyframe[], { duration }: { duration: number }) {
    const made: Ran = { el: this, frames, ms: duration, cancel: () => made.oncancel?.() };
    ran.push(made);
    return made as unknown as Animation;
  } as unknown as Element["animate"];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const open = !!document.querySelector("[data-open=true]");
    if (this.matches(".sp__side")) return new DOMRect(open ? 600 : 1000, 0, open ? 400 : 0, 500);
    if (this.matches("[data-glide=acts]")) return new DOMRect(open ? 500 : 900, 0, 100, 40);
    if (this.matches("[data-glide=low]")) return new DOMRect(open ? 0 : 500, open ? 200 : 50, 400, 100);
    return new DOMRect(0, 0, 1000, 500);
  });
});
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "animate");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const view = (open: boolean) => (
  <Glide open={open}>
    <SplitPane open={open} stack main={<><i data-glide="acts" /><i data-glide="low" /><i data-glide="same" /></>} side={open && <button>write</button>} />
  </Glide>
);
it.each(["200ms", ".2s"])("takes as long as the site's own motion, written as %s", (css) => {
  document.documentElement.style.setProperty("--t-3", css);
  const { rerender } = render(view(false));
  rerender(view(true));
  document.documentElement.style.removeProperty("--t-3");
  expect(new Set(ran.map((r) => r.ms))).toEqual(new Set([200]));
});

const from = (what: string) => ran.find((r) => r.el.matches(what))?.frames[0];

it("slides what keeps its line, raises what does not, and moves nothing that stayed or was there from the start", () => {
  const { rerender } = render(view(false));
  expect(ran).toEqual([]);
  rerender(view(true));
  expect(from("[data-glide=acts]")).toEqual({ transform: "translateX(400px)" });
  expect(from("[data-glide=low]")).toMatchObject({ opacity: 0 });
  expect(from("[data-glide=same]")).toBeUndefined();
});

it("shows the pane on its way out as a copy nobody can reach, gone at the end or once it is opened again", () => {
  const { rerender, container } = render(view(true));
  const gone = () => container.querySelectorAll(".glide__gone");
  rerender(view(false));
  expect(gone()).toHaveLength(1);
  expect(gone()[0]).toHaveTextContent("write");
  expect(gone()[0]).toHaveAttribute("inert");
  expect(screen.queryByRole("button")).toBeNull();
  act(() => ran.find((r) => r.el === gone()[0])!.onfinish!());
  expect(gone()).toHaveLength(0);

  rerender(view(true));
  rerender(view(false));
  rerender(view(true));
  expect(gone()).toHaveLength(0);
  expect(screen.getAllByRole("button", { name: "write" })).toHaveLength(1);
});
