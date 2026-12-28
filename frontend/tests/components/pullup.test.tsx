import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HARD, PullUp, REST_MS, SNAP } from "@/components/ui/PullUp";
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
  render(<><textarea aria-label="code" /><PullUp className="foot"><div><a href="/status">Status</a></div></PullUp></>);
  const el = document.querySelector<HTMLElement>(".foot")!;
  Object.defineProperty(el.firstElementChild, "offsetHeight", { value: FULL });
  // away from whatever scroll brought the page here
  wait(1000);
  return () => parseFloat(el.style.height || "0");
}

it("follows the pull and jumps back in when let go too soon", () => {
  const height = show();
  wheel(HARD * 0.8);
  wait(REST_MS - 10);
  const pulled = height();
  expect(pulled).toBeGreaterThan(FULL * SNAP * 0.6);
  expect(pulled).toBeLessThan(FULL * SNAP);
  wait(REST_MS + 200);
  expect(height()).toBeLessThan(1);
});

it("springs past its place and settles once it is pulled far enough, and stays until scrolled back", () => {
  const height = show();
  wheel(HARD);
  let most = 0;
  for (let ms = 0; ms < 3000; ms += 16) {
    wait(16);
    most = Math.max(most, height());
  }
  expect(most).toBeGreaterThan(FULL * 1.02);
  expect(most).toBeLessThan(FULL * 1.1);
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
