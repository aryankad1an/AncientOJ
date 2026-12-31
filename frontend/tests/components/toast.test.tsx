import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_MS, TOAST_MS, Toaster, toast } from "@/components/ui/Toast";
import { wait } from "../things";

const say = (text: string) => act(() => toast(text));
const shown = () => screen.queryAllByText(/./, { selector: ".toast__text" }).map((t) => t.textContent);

describe("a toast", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    render(<Toaster />);
  });

  it("says it politely, where a screen reader hears it", () => {
    say("Profile saved");
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("Profile saved");
  });

  it("goes by itself, after a while, fading first", () => {
    say("Profile saved");
    wait(TOAST_MS - 1);
    expect(shown()).toEqual(["Profile saved"]);
    wait(1);
    expect(document.querySelector(".toast")).toHaveAttribute("data-leaving");
    wait(200);
    expect(shown()).toEqual([]);
  });

  it("leaves an error up for longer", () => {
    act(() => toast("Test 1: it crashed", { error: true }));
    wait(TOAST_MS + 200);
    expect(shown()).toEqual(["Test 1: it crashed"]);
    wait(ERROR_MS - TOAST_MS);
    expect(shown()).toEqual([]);
  });

  it("can be dismissed", () => {
    say("Entry deleted");
    fireEvent.click(screen.getByRole("button", { name: "dismiss" }));
    wait(200);
    expect(shown()).toEqual([]);
  });

  it("waits while the pointer is on it, and goes on from where it was", () => {
    say("Comment posted");
    wait(TOAST_MS - 500);
    fireEvent.pointerEnter(screen.getByRole("status"));
    wait(10_000);
    expect(shown()).toEqual(["Comment posted"]);
    fireEvent.pointerLeave(screen.getByRole("status"));
    wait(499);
    expect(shown()).toEqual(["Comment posted"]);
    wait(1 + 200);
    expect(shown()).toEqual([]);
  });

  it("waits while a keyboard is on it", () => {
    say("Comment posted");
    fireEvent.focus(screen.getByRole("button", { name: "dismiss" }));
    wait(TOAST_MS * 3);
    expect(shown()).toEqual(["Comment posted"]);
  });

  it("stacks, newest last, and keeps three at most", () => {
    for (const t of ["one", "two", "three", "four"]) say(t);
    expect(shown()).toEqual(["two", "three", "four"]);
  });

  it("says the same thing twice once, timed afresh", () => {
    say("Comment saved");
    wait(TOAST_MS - 100);
    say("Comment saved");
    expect(shown()).toEqual(["Comment saved"]);
    wait(200);
    expect(shown()).toEqual(["Comment saved"]);
  });

  it("goes once, however often it is dismissed", () => {
    say("x");
    say("y");
    const x = screen.getAllByRole("button", { name: "dismiss" })[0];
    fireEvent.click(x);
    fireEvent.click(x);
    wait(200);
    expect(shown()).toEqual(["y"]);
  });
});
