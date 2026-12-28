import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HARD, PullUp, REST_MS } from "@/components/ui/PullUp";
import { visit } from "../navigation";

const FULL = 63;
/** how far the page is from its end */
let left = 0;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  left = 0;
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockImplementation(() => window.innerHeight + left);
});
afterEach(() => vi.useRealTimers());

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const wheel = (deltaY: number, at: Element = document.body) => fireEvent.wheel(at, { deltaY });
function show() {
  render(<><textarea aria-label="code" /><PullUp className="foot"><a href="/status">Status</a></PullUp></>);
  const el = document.querySelector<HTMLElement>(".foot")!;
  Object.defineProperty(el, "scrollHeight", { value: FULL });
  // away from whatever scroll brought the page here
  wait(1000);
  return () => parseFloat(el.style.height || "0");
}

it("gives a little and falls back when let go too soon, and stays up once pulled hard enough", () => {
  const height = show();
  wheel(HARD / 2);
  wait(100);
  expect(height()).toBeGreaterThan(2);
  expect(height()).toBeLessThan(FULL / 2);
  wait(REST_MS + 2000);
  expect(height()).toBe(0);

  wheel(HARD);
  wait(3000);
  expect(height()).toBe(FULL);
  wheel(-20);
  wait(3000);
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

it("comes up for a keyboard that goes to a link in it, and is gone on another page", () => {
  const height = show();
  act(() => screen.getByRole("link", { name: "Status" }).focus());
  wait(3000);
  expect(height()).toBe(FULL);
  act(() => visit("/status"));
  wait(3000);
  expect(height()).toBe(0);
});
