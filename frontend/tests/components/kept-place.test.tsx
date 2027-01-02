import { fireEvent, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { KeptPlace } from "@/components/KeptPlace";
import { visit } from "../navigation";

let grow = () => {};
const tall = (px: number) => vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(px);

/** The page left at 3000 and loaded again, with no more than a spinner on it yet. */
function reloaded(type = "reload") {
  visit("/blog?read=b001");
  vi.stubGlobal("ResizeObserver", class { constructor(f: () => void) { grow = f; } observe() {} disconnect() { grow = () => {}; } });
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type, name: location.href }] as never);
  vi.stubGlobal("scrollY", 3000);
  const before = render(<KeptPlace />);
  fireEvent(window, new Event("pagehide"));
  before.unmount();
  vi.stubGlobal("scrollY", 0);
  tall(window.innerHeight);
  const scrolled = vi.spyOn(window, "scrollTo");
  render(<KeptPlace />);
  expect(scrolled).not.toHaveBeenCalled();
  return scrolled;
}

beforeEach(() => { grow = () => {}; });

it("puts a reloaded page back once what comes after the spinner is there", () => {
  const scrolled = reloaded();
  tall(5000);
  grow();
  expect(scrolled).toHaveBeenCalledExactlyOnceWith({ top: 3000, behavior: "instant" });
});

it("leaves the page to a reader who has moved it, and a page gone to by a link at its top", () => {
  const moved = reloaded();
  fireEvent.wheel(window);
  tall(5000);
  grow();
  expect(moved).not.toHaveBeenCalled();
  const linked = reloaded("navigate");
  tall(5000);
  grow();
  expect(linked).not.toHaveBeenCalled();
});
