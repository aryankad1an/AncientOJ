import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HARD, PullUp, REST_MS } from "@/components/ui/PullUp";
import { visit } from "../navigation";

const FULL = 63;
/** how far the page is from its end */
let left = 0;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  left = 0;
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockImplementation(() => window.innerHeight + left);
});
afterEach(() => vi.useRealTimers());

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const wheel = (deltaY: number, at: Element = document.body) => fireEvent.wheel(at, { deltaY });
function show() {
  render(<><textarea aria-label="code" /><PullUp className="foot"><div><a href="/status">Status</a></div></PullUp></>);
  const el = document.querySelector<HTMLElement>(".foot")!;
  Object.defineProperty(el.firstElementChild, "offsetHeight", { value: FULL, configurable: true });
  // away from whatever scroll brought the page here
  wait(1000);
  return () => parseFloat(el.style.height || "0");
}

it("stays in until one scroll goes far enough past the end, and then stays out until scrolled back", () => {
  const height = show();
  wheel(HARD * 0.8);
  expect(height()).toBe(0);
  wait(REST_MS + 10);
  wheel(HARD * 0.8);
  expect(height()).toBe(0);
  wheel(HARD * 0.2);
  expect(height()).toBe(FULL);
  wait(3000);
  expect(height()).toBe(FULL);
  wheel(-20);
  expect(height()).toBe(0);
});

it("is not brought up by the scroll that reaches the end of the page", () => {
  const height = show();
  left = 500;
  wheel(HARD * 2);
  left = 0;
  wheel(HARD);
  wait(3000);
  expect(height()).toBe(0);
});

it("leaves the wheel to what is under the pointer while that can still scroll", () => {
  const height = show();
  const code = screen.getByLabelText("code");
  code.style.overflowY = "auto";
  Object.defineProperties(code, { scrollHeight: { value: 400 }, clientHeight: { value: 100 } });
  wheel(HARD * 2, code);
  wait(3000);
  expect(height()).toBe(0);
});

it("is not pulled by a wheel or a finger over code, even where the code has nothing more to show", () => {
  const height = show();
  const code = screen.getByLabelText("code");
  code.parentElement!.classList.add("ed");
  wheel(HARD * 2, code);
  fireEvent.touchStart(code, { touches: [{ clientY: 400 }] });
  fireEvent.touchEnd(code, { changedTouches: [{ clientY: 100 }] });
  wait(3000);
  expect(height()).toBe(0);
});

it("comes up for a keyboard that goes to a link in it, and is gone on another page", () => {
  const height = show();
  act(() => screen.getByRole("link", { name: "Status" }).focus());
  wait(3000);
  expect(height()).toBe(FULL);
  act(() => visit("/status"));
  wait(3000);
  expect(height()).toBe(0);
});

it("does nothing on a page that hides it, and is ready on the next that does not", () => {
  const height = show();
  const inner = document.querySelector(".foot")!.firstElementChild!;
  Object.defineProperty(inner, "offsetHeight", { value: 0, configurable: true });
  wheel(HARD);
  expect(height()).toBe(0);
  Object.defineProperty(inner, "offsetHeight", { value: FULL });
  wheel(HARD);
  expect(height()).toBe(FULL);
});
