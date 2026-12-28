import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SiteTips } from "@/components/ui/SiteTips";
import { Segmented } from "@/components/ui/BarButton";
import { Spot } from "@/components/ui/Spot";
import { CALM_MS, EVERY_MS, READ_MS, TIPS, WRITING_MS } from "@/lib/tips";

/** two that are alone in their place, as they read in a browser that is not on a Mac */
const [first, second] = TIPS.filter((t) => TIPS.filter((o) => o.at === t.at).length === 1).map((t) => ({ ...t, text: t.text.replaceAll("{mod}", "ctrl") }));

const touch = (on: boolean) => vi.stubGlobal("matchMedia", (q: string) => ({ matches: on && q === "(pointer: coarse)" }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 80, 28));
  // whatever is asked after is on top, unless a test lays something over it
  document.elementFromPoint = () => document.body;
  touch(false);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const shown = () => screen.queryByRole("dialog", { name: "Tip" });
const page = (more?: React.ReactNode) =>
  render(
    <>
      <Spot name={first.at}><button>one</button></Spot>
      <Spot name={second.at}><button>two</button></Spot>
      <input aria-label="field" />
      {more}
      <SiteTips />
    </>,
  );

it("has a place on the site for every tip, and a tip for every place marked", () => {
  const files = ["app", "components"].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx")).map((f) => join(dir, f)));
  const marked = new Set<string>();
  for (const f of files)
    for (const [mark] of readFileSync(f, "utf8").matchAll(/\bspot\([^\n]*?\) ?\}|\bspot\(!on[^\n]*|<Spot name=[^\n]*?>|\bat=(?:"[^"]*"|\{[^\n]*?\})|\bspots=\{\{[^\n]*?\}\}|(?<=TOOL_SPOTS[^\n]*> = )[^\n]*/g))
      for (const [, name] of mark.matchAll(/(?<!=== )"([a-z][a-z-]+)"/g)) marked.add(name);
  expect([...marked].sort()).toEqual([...new Set(TIPS.map((t) => t.at))].sort());
  expect(new Set(TIPS.map((t) => t.id)).size).toBe(TIPS.length);
});

it("waits for a quiet page, then shows one tip, and the next only a good while after", () => {
  page();
  wait(CALM_MS - 1000);
  fireEvent.keyDown(document.body, { key: "Shift" });
  wait(CALM_MS - 1000);
  expect(shown()).toBeNull();
  wait(2000);
  expect(shown()).toHaveTextContent(first.text);
  fireEvent.click(screen.getByRole("button", { name: "got it" }));
  wait(EVERY_MS - CALM_MS);
  expect(shown()).toBeNull();
  wait(CALM_MS + 1000);
  expect(shown()).toHaveTextContent(second.text);
});

it("talks over nothing that is open, covered or being written", () => {
  const { rerender } = page(<div className="pop__panel" />);
  wait(CALM_MS * 2);
  expect(shown()).toBeNull();

  rerender(<><Spot name={first.at}><button>one</button></Spot><input aria-label="field" /><i id="over" /><SiteTips /></>);
  document.elementFromPoint = () => document.getElementById("over");
  wait(CALM_MS * 2);
  expect(shown()).toBeNull();

  document.elementFromPoint = () => document.body;
  act(() => screen.getByLabelText("field").focus());
  fireEvent.keyDown(screen.getByLabelText("field"), { key: "a" });
  wait(CALM_MS * 2);
  expect(shown()).toBeNull();
  wait(WRITING_MS);
  expect(shown()).toHaveTextContent(first.text);
});

it("is put away by a press elsewhere, and comes again if it was gone before it could be read", () => {
  page();
  wait(CALM_MS + 1000);
  fireEvent.pointerDown(screen.getByText("two"));
  expect(shown()).toBeNull();
  wait(EVERY_MS + CALM_MS);
  expect(shown()).toHaveTextContent(first.text);
  wait(READ_MS);
  fireEvent.pointerDown(screen.getByText("two"));
  wait(EVERY_MS + CALM_MS);
  expect(shown()).toHaveTextContent(second.text);
});

it("takes Escape for itself, and goes when its place does", () => {
  const under = vi.fn();
  document.addEventListener("keydown", under);
  const { rerender } = page();
  wait(CALM_MS + 1000);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(shown()).toBeNull();
  expect(under).not.toHaveBeenCalled();
  document.removeEventListener("keydown", under);

  wait(EVERY_MS + CALM_MS);
  expect(shown()).not.toBeNull();
  rerender(<SiteTips />);
  wait(100);
  expect(shown()).toBeNull();
});

it("goes on to the next at once when asked, and shows no more once told not to", () => {
  page();
  wait(CALM_MS + 1000);
  fireEvent.click(screen.getByRole("button", { name: "next tip" }));
  expect(shown()).toHaveTextContent(second.text);
  expect(screen.queryByRole("button", { name: "next tip" })).toBeNull();
  localStorage.setItem("aoj:tips", "{}");
  fireEvent.click(screen.getByRole("button", { name: "no more tips" }));
  wait(EVERY_MS * 3);
  expect(shown()).toBeNull();
});

it("leads to the page that says more, and counts as read by whoever goes there", () => {
  const { at, more } = TIPS.find((t) => t.more)!;
  render(<><Spot name={at}><button>one</button></Spot><SiteTips /></>);
  wait(CALM_MS + 1000);
  const link = screen.getByRole("link", { name: more!.label });
  expect(link).toHaveAttribute("href", more!.href);
  fireEvent.click(link);
  expect(screen.queryByRole("link", { name: more!.label })).toBeNull();
  wait(EVERY_MS + CALM_MS);
  expect(screen.queryByRole("link", { name: more!.label })).toBeNull();
});

it("tells a touch screen nothing about keys", () => {
  touch(true);
  const key = TIPS.find((t) => t.keys)!;
  render(<><Spot name={key.at}><button>one</button></Spot><SiteTips /></>);
  wait(CALM_MS * 2);
  expect(TIPS.filter((t) => t.at === key.at && !t.keys)).toEqual([]);
  expect(shown()).toBeNull();
});

it("points at one choice of a switch, and not at the one already made", () => {
  const sorts = (value: string) => <Segmented options={["newest", "top"]} value={value} spots={{ top: first.at }} />;
  const { rerender } = render(sorts("newest"));
  expect(screen.getByText("top")).toHaveAttribute("data-spot", first.at);
  rerender(sorts("top"));
  expect(document.querySelector("[data-spot]")).toBeNull();
});

it("points at the words of a wide row, not at its middle", () => {
  vi.mocked(Element.prototype.getBoundingClientRect).mockReturnValue(new DOMRect(100, 100, 600, 40));
  Range.prototype.getBoundingClientRect = () => new DOMRect(120, 110, 90, 16);
  page();
  wait(CALM_MS + 1000);
  expect(document.querySelector(".stip__arrow")!.getAttribute("d")).toMatch(/^M165\.5 /);
});

it("goes when the window changes size", () => {
  page();
  wait(CALM_MS + 1000);
  expect(shown()).not.toBeNull();
  fireEvent(window, new Event("resize"));
  expect(shown()).toBeNull();
});

it("does not point at what is folded away", () => {
  Element.prototype.checkVisibility = function () { return this.textContent !== "one"; };
  page();
  wait(CALM_MS + 1000);
  delete (Element.prototype as Partial<Element>).checkVisibility;
  expect(shown()).toHaveTextContent(second.text);
});
