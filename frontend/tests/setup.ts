/** What jsdom leaves out, and a stand-in for Next's router. */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import "./settled";
import { visit } from "./navigation";
import { forgetToasts } from "@/components/ui/Toast";
import { forgetHandles } from "@/lib/handles";
import { clearUnread } from "@/lib/inbox";
import { forgetMentions } from "@/lib/mentions";
import { setMe } from "@/lib/session";
import { resetTemplates } from "@/lib/templates";

vi.mock("next/navigation", () => import("./navigation"));
vi.mock("next/link", () => import("./link"));

// a recent Node has a `localStorage` of its own, which hides jsdom's and does not work
declare const jsdom: { window: typeof globalThis };
for (const name of ["localStorage", "sessionStorage", "Storage"] as const)
  Object.defineProperty(globalThis, name, { value: jsdom.window[name], configurable: true });

// jsdom opens no dialog over the page
HTMLDialogElement.prototype.showModal = function () { this.open = true; };
// a wide window with a mouse, unless a test says otherwise
window.matchMedia = ((q: string) => ({ matches: q.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as never;
Element.prototype.scrollIntoView = () => {};
window.scrollTo = (() => {}) as typeof window.scrollTo;
window.scrollBy = (() => {}) as typeof window.scrollBy;
URL.createObjectURL = () => "blob:picture";
Object.assign(globalThis, {
  CSS: { supports: () => true },
  ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
});

// what a test spied on or stubbed is put back by vitest.config.mts, and the rest here
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  visit("/");
  setMe(undefined);
  localStorage.clear();
  sessionStorage.clear();
  forgetHandles();
  forgetToasts();
  forgetMentions();
  clearUnread();
  resetTemplates();
});
