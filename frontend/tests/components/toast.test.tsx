import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_MS, TOAST_MS, Toaster, toast } from "@/components/ui/Toast";

const say = (text: string) => act(() => toast(text));
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const shown = () => screen.queryAllByText(/./, { selector: ".toast__text" }).map((t) => t.textContent);

describe("a toast", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    render(<Toaster />);
  });
  afterEach(() => vi.useRealTimers());

  it("says it politely, where a screen reader hears it", () => {
    say("Profile saved");
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("Profile saved");
  });

  it("goes by itself, after a while, fading first", () => {
    say("Profile saved");
    pass(TOAST_MS - 1);
    expect(shown()).toEqual(["Profile saved"]);
    pass(1);
    expect(document.querySelector(".toast")).toHaveAttribute("data-leaving");
    pass(200);
    expect(shown()).toEqual([]);
  });

  it("leaves an error up for longer", () => {
    act(() => toast("Test 1: it crashed", { error: true }));
    pass(TOAST_MS + 200);
    expect(shown()).toEqual(["Test 1: it crashed"]);
    pass(ERROR_MS - TOAST_MS);
    expect(shown()).toEqual([]);
  });

  it("can be dismissed", () => {
    say("Entry deleted");
    fireEvent.click(screen.getByRole("button", { name: "dismiss" }));
    pass(200);
    expect(shown()).toEqual([]);
  });

  it("waits while the pointer is on it, and goes on from where it was", () => {
    say("Comment posted");
    pass(TOAST_MS - 500);
    fireEvent.pointerEnter(screen.getByRole("status"));
    pass(10_000);
    expect(shown()).toEqual(["Comment posted"]);
    fireEvent.pointerLeave(screen.getByRole("status"));
    pass(499);
    expect(shown()).toEqual(["Comment posted"]);
    pass(1 + 200);
    expect(shown()).toEqual([]);
  });

  it("waits while a keyboard is on it", () => {
    say("Comment posted");
    fireEvent.focus(screen.getByRole("button", { name: "dismiss" }));
    pass(TOAST_MS * 3);
    expect(shown()).toEqual(["Comment posted"]);
  });

  it("stacks, newest last, and keeps three at most", () => {
    for (const t of ["one", "two", "three", "four"]) say(t);
    expect(shown()).toEqual(["two", "three", "four"]);
  });

  it("says the same thing twice once, timed afresh", () => {
    say("Comment saved");
    pass(TOAST_MS - 100);
    say("Comment saved");
    expect(shown()).toEqual(["Comment saved"]);
    pass(200);
    expect(shown()).toEqual(["Comment saved"]);
  });

  it("goes once, however often it is dismissed", () => {
    say("x");
    say("y");
    const x = screen.getAllByRole("button", { name: "dismiss" })[0];
    fireEvent.click(x);
    fireEvent.click(x);
    pass(200);
    expect(shown()).toEqual(["y"]);
  });
});

it("outlives the page that said it", () => {
  const { unmount } = render(<p>a page</p>);
  render(<Toaster />);
  act(() => toast("Account created. Welcome, ann"));
  unmount();
  expect(screen.getByText("Account created. Welcome, ann")).toBeInTheDocument();
});

it("is nothing on the server's first render", () => {
  render(<Toaster />);
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

/** jsdom lays nothing out, so this reads the rules the browser would. */
describe("the toast stack's sizing", () => {
  const css = readFileSync(join(__dirname, "../../app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = (selector: string) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, sel]) => sel.split(",").some((s) => s.trim() === selector))
      .map(([, , body]) => body);

  it("gives every toast the same width, however short its words", () => {
    // stretched to the stack, which has the one width
    expect(rules(".toasts").join("")).toMatch(/justify-items:\s*stretch/);
    expect(rules(".toasts").join("")).not.toMatch(/justify-items:\s*(end|start|center)/);
    expect(rules(".toasts")[0]).toMatch(/width:\s*min\(380px/);
    // and nothing sizes a toast by itself
    expect(rules(".toast").join("")).not.toMatch(/(^|[^-])width:/);
  });
});
