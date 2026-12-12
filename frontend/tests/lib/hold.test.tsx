import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHold } from "@/lib/hold";

/** jsdom lays nothing out: a box has whatever top this says, and a hidden one has no box. */
let top = 0;
beforeEach(() => {
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    return ((this as HTMLElement).hidden ? [] : [{}]) as unknown as DOMRectList;
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => ({ top }) as DOMRect);
});
afterEach(() => vi.restoreAllMocks());

function Held({ settled, hidden = false }: { settled: number; hidden?: boolean }) {
  const { ref, hold, release } = useHold<HTMLElement>(settled);
  return (
    <div>
      <span ref={ref} hidden={hidden} />
      <button onClick={hold}>hold</button>
      <button onClick={release}>release</button>
    </div>
  );
}
const api = {
  hold: () => fireEvent.click(screen.getByRole("button", { name: "hold" })),
  release: () => fireEvent.click(screen.getByRole("button", { name: "release" })),
};

describe("useHold", () => {
  it("scrolls the page by however far the element moved once things settle", () => {
    const scroll = vi.spyOn(window, "scrollBy");
    const { rerender } = render(<Held settled={1} />);
    top = 400;
    api.hold();
    top = 50;
    rerender(<Held settled={2} />);
    expect(scroll).toHaveBeenCalledExactlyOnceWith(0, -350);
  });

  it("does nothing unless asked to hold, and holds only once", () => {
    const scroll = vi.spyOn(window, "scrollBy");
    const { rerender } = render(<Held settled={1} />);
    rerender(<Held settled={2} />);
    api.hold();
    rerender(<Held settled={3} />);
    rerender(<Held settled={4} />);
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("forgets a hold that was let go", () => {
    const scroll = vi.spyOn(window, "scrollBy");
    const { rerender } = render(<Held settled={1} />);
    api.hold();
    api.release();
    rerender(<Held settled={2} />);
    expect(scroll).not.toHaveBeenCalled();
  });

  it("measures a hidden marker by what holds it", () => {
    const scroll = vi.spyOn(window, "scrollBy");
    const seen: Element[] = [];
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      seen.push(this);
      return { top } as DOMRect;
    });
    const { rerender } = render(<Held settled={1} hidden />);
    top = 10;
    api.hold();
    top = 30;
    rerender(<Held settled={2} hidden />);
    expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 20);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((el) => el.tagName === "DIV")).toBe(true);
  });
});
