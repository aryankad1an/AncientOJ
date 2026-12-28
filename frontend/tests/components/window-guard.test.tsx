import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WindowGuard } from "@/components/WindowGuard";
import { USABLE, fitted } from "@/lib/window";

/** Makes the window this size, as dragging its corner does. */
const resize = (w: number, h: number) =>
  act(() => {
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(w);
    vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(h);
    window.dispatchEvent(new Event("resize"));
  });
const page = () => render(<WindowGuard><input aria-label="Draft" /></WindowGuard>);
const said = () => screen.queryByRole("dialog", { name: "This window is too small" });
const touch = (coarse: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: coarse }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("covers the page only under the smallest usable size, on either side, and gives it back as it was", () => {
  touch(false);
  resize(USABLE.w, USABLE.h);
  page();
  const draft = screen.getByLabelText("Draft");
  fireEvent.change(draft, { target: { value: "half a line" } });
  expect(said()).toBeNull();
  resize(USABLE.w - 1, 900);
  expect(said()).toHaveTextContent("It is 291 × 900. The site needs at least 292 × 271.");
  expect(draft.closest("[inert]")).not.toBeNull();
  resize(1280, USABLE.h - 1);
  expect(said()).toBeVisible();
  resize(1280, 800);
  expect(said()).toBeNull();
  expect(draft).toHaveValue("half a line");
  expect(draft.closest("[inert]")).toBeNull();
});

it("does not take a phone's keyboard for a smaller window", () => {
  touch(true);
  resize(390, 700);
  page();
  screen.getByLabelText("Draft").focus();
  resize(390, 250);
  expect(said()).toBeNull();
  // turned on its side it is another window
  resize(700, 250);
  expect(said()).toBeVisible();
});

it("shows the page in safe mode at the nearest size that works, and drops the mode once there is room", () => {
  touch(false);
  sessionStorage.setItem("aoj:safe", "1");
  resize(146, 600);
  page();
  const frame = screen.getByLabelText("The site in safe mode");
  expect(frame).toHaveStyle({ width: "292px", height: "1200px", transform: "scale(0.5)" });
  // one page at a time: two would save over each other
  expect(screen.queryByLabelText("Draft")).toBeNull();
  resize(800, 600);
  expect(screen.getByLabelText("Draft")).toBeVisible();
  expect(sessionStorage.getItem("aoj:safe")).toBeNull();
});

it.each([[100, 100], [291, 2000], [1500, 90], [250, 270]])("fits a window of %i by %i with a usable one of its shape", (w, h) => {
  const at = fitted({ w, h });
  expect(at.w).toBeGreaterThanOrEqual(USABLE.w);
  expect(at.h).toBeGreaterThanOrEqual(USABLE.h);
  // it fills the window, to within the pixel a size is rounded by
  expect(Math.abs(at.w * at.scale - w)).toBeLessThanOrEqual(1);
  expect(Math.abs(at.h * at.scale - h)).toBeLessThanOrEqual(1);
});
