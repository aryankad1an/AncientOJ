import { act } from "@testing-library/react";
import { charsBefore, pointIn } from "@/lib/surface/geometry";

/** An editing surface driven from outside, as a browser drives it. */

const rowsOf = (box: HTMLElement) => Array.from(box.children) as HTMLElement[];

/** What is in a box where every character is drawn: code, or Markdown as source. */
export const textIn = (box: HTMLElement) => rowsOf(box).map((r) => r.textContent).join("\n");

/** Asks for one of the browser's own edits. False where the page would be left to do it itself. */
export function ask(box: HTMLElement, inputType: string, data?: string) {
  let taken = false;
  act(() => {
    taken = !box.dispatchEvent(new InputEvent("beforeinput", { inputType, data, bubbles: true, cancelable: true }));
  });
  return taken;
}

/** Types, a character at a time. */
export const type = (box: HTMLElement, text: string) => {
  for (const c of text) ask(box, "insertText", c);
};

/** Gives it the focus, and lets it put the browser's own selection right. */
function arrive(box: HTMLElement) {
  box.focus();
  document.dispatchEvent(new Event("selectionchange"));
}

/** Puts the page's selection from one place to another in a row each, as a screen reader or a phone does. */
export function put(box: HTMLElement, [row, at]: [number, number], [toRow, to]: [number, number] = [row, at]) {
  act(() => {
    arrive(box);
    const [a, i] = pointIn(rowsOf(box)[row], at);
    const [b, j] = pointIn(rowsOf(box)[toRow], to);
    getSelection()!.setBaseAndExtent(a, i, b, j);
    document.dispatchEvent(new Event("selectionchange"));
  });
}

/** Where the caret is: the row, and how many of its characters are before it. */
export function caret(box: HTMLElement): [number, number] {
  const { focusNode, focusOffset } = getSelection()!;
  const row = rowsOf(box).findIndex((r) => r.contains(focusNode));
  return [row, charsBefore(rowsOf(box)[row], focusNode!, focusOffset)];
}

/** Everything in the box replaced with `text`. */
export function fill(box: HTMLElement, text: string) {
  act(() => {
    arrive(box);
    getSelection()!.selectAllChildren(box);
    document.dispatchEvent(new Event("selectionchange"));
  });
  ask(box, "insertText", text);
}
