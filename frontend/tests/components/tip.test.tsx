import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BarButton, IconButton, ReadOnly, TextField, Tips, ToggleChip } from "@/components/ui";

/** What is being said, or nothing. */
const saying = () => document.querySelector(".tip[data-on]")?.textContent ?? "";
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const point = (el: Element, pointerType = "mouse") => fireEvent.pointerMove(el, { pointerType });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("says why a button is greyed out, in place of what it does, and follows the reason as it changes", async () => {
  const page = (why: string | false) => <><BarButton disabled={why} title="saves it">save</BarButton><Tips /></>;
  const { rerender } = render(page("name it first"));
  const save = screen.getByRole("button", { name: "save" });
  expect(save).toBeDisabled();
  point(save);
  expect(saying()).toBe("");
  wait(300);
  expect(saying()).toBe("name it first");

  rerender(page(false));
  await act(async () => {});
  expect(save).toBeEnabled();
  expect(saying()).toBe("saves it");

  // a press puts it away, until there is something else to say
  fireEvent.pointerDown(save);
  point(save);
  wait(300);
  expect(saying()).toBe("");
  rerender(page("it is being saved"));
  point(save);
  wait(300);
  expect(saying()).toBe("it is being saved");
  point(document.body);
  expect(saying()).toBe("");
});

it("does not go off as the pointer crosses a bar, and is there at once after one was read", () => {
  render(<><IconButton icon="duplicate" label="Duplicate" onClick={() => {}} />
    <IconButton icon="delete" label="Delete" onClick={() => {}} /><Tips /></>);
  const [first, second] = screen.getAllByRole("button");
  point(first);
  wait(100);
  point(document.body);
  wait(1000);
  expect(saying()).toBe("");
  point(first);
  wait(300);
  point(second);
  expect(saying()).toBe("Delete");
});

it("stands by the pointer in something tall, whose far edge may be out of sight", () => {
  render(<><IconButton icon="duplicate" label="Duplicate" onClick={() => {}} /><Tips /></>);
  const box = screen.getByRole("button");
  const top = (height: number) => {
    vi.spyOn(box, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 100, 600, height));
    point(document.body);
    wait(1000);
    fireEvent.pointerMove(box, { pointerType: "mouse", clientX: 300, clientY: 140 });
    wait(300);
    return document.querySelector<HTMLElement>(".tip")!.style.top;
  };
  expect(top(40)).toBe("148px");
  expect(top(500)).toBe("158px");
});

it("answers a tap on what cannot be used, and a keyboard that comes to it", async () => {
  render(<><BarButton disabled="nothing has changed">publish</BarButton>
    <ToggleChip on={false} onChange={() => {}} disabled="too long">sample</ToggleChip>
    <ReadOnly why="read only: ann’s"><TextField value="Sum" onChange={() => {}} /></ReadOnly><Tips /></>);
  fireEvent.pointerDown(screen.getByRole("textbox"), { pointerType: "touch" });
  expect(saying()).toBe("read only: ann’s");
  fireEvent.pointerDown(screen.getByRole("button", { name: "publish" }), { pointerType: "touch" });
  expect(saying()).toBe("nothing has changed");
  wait(4000);
  expect(saying()).toBe("");
  // the button takes no focus while it is greyed out, so its box does
  vi.useRealTimers();
  await userEvent.tab();
  expect(saying()).toBe("too long");
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(saying()).toBe("");
});
