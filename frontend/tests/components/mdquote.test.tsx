import { createEvent, fireEvent, render, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { MarkdownEditor } from "@/components/ui/MarkdownEditor";

/** The real editor, open at the end of `start`, and the source it hands back. */
function open(start: string) {
  let kept = start;
  function Host() {
    const [v, setV] = useState(start);
    return (
      <MarkdownEditor
        value={v}
        onChange={(n) => {
          kept = n;
          setV(n);
        }}
        label="Entry body"
        variant="entry"
        autoFocus
      />
    );
  }
  render(<Host />);
  const live = () => document.querySelector<HTMLElement>(".mde__doc [contenteditable=true]")!;
  return {
    enter: (shiftKey = false) => fireEvent.keyDown(live(), { key: "Enter", shiftKey }),
    kinds: () => [...document.querySelectorAll<HTMLElement>(".mde__doc > [data-kind]")].map((b) => b.dataset.kind),
    lines: () => [...live().querySelectorAll<HTMLElement>(".lv")].map((l) => `${l.dataset.k}:${l.textContent}`),
    source: () => kept,
  };
}

describe("a quote in the editor", () => {
  it("carries a `>` with no space on, and stays a quote", () => {
    const ed = open(">hi");
    ed.enter();
    expect(ed.source()).toBe(">hi\n>");
    expect(ed.lines()).toEqual(["quote:>hi", "quote:>"]);
  });

  it("is left by Enter on a line of only `>`", () => {
    const ed = open("> a\n>");
    ed.enter();
    expect(ed.source()).toBe("> a");
    expect(ed.kinds()).toEqual(["quote", "p"]);
  });

  it("keeps Shift+Enter inside it, where a list or paragraph takes a plain new line", () => {
    const ed = open("> a");
    ed.enter(true);
    expect(ed.source()).toBe("> a\n> ");
    expect(ed.lines()).toEqual(["quote:> a", "quote:> "]);
    ed.enter(true);
    expect(ed.source()).toBe("> a\n> \n> ");
  });

  it("is untouched by Shift+Enter in a paragraph", () => {
    const ed = open("words");
    ed.enter(true);
    expect(ed.source()).toBe("words\n");
  });
});

describe("the editor's text", () => {
  it("is left as written: misspellings are underlined, never corrected", () => {
    open("so i think");
    const live = document.querySelector(".mde__doc [contenteditable=true]");
    expect(live).toHaveAttribute("autocorrect", "off");
    expect(live).toHaveAttribute("spellcheck", "true");
  });
});

describe("select all", () => {
  it("takes the whole text, not the block the caret is in, and settles back into blocks when left", async () => {
    const text = "# One\n\ntwo\n\nthree";
    const ed = open(text);
    const live = () => document.querySelector<HTMLElement>(".mde__doc [contenteditable=true]")!;
    expect(live()).toHaveTextContent(/^three$/);
    fireEvent.keyDown(live(), { key: "a", metaKey: true });
    expect(live().textContent).toMatch(/^# One\s*two\s*three$/);
    // the lines are drawn as elements of their own, so the selection's text runs them together here
    expect(getSelection()!.toString().replace(/\s+/g, "")).toBe("#Onetwothree");
    expect(ed.source()).toBe(text);
    live().blur();
    await waitFor(() => expect(ed.kinds()).toEqual(["h2", "p", "p"]));
  });
});

describe("a page pasted in", () => {
  it("is split into its blocks at once, with the caret where the paste ended", () => {
    const ed = open("");
    const live = () => document.querySelector<HTMLElement>(".mde__doc [contenteditable=true]")!;
    const paste = createEvent.paste(live(), { clipboardData: { getData: () => "one\n\n## Two\n\nthree" } });
    fireEvent(live(), paste);
    expect(ed.kinds()).toEqual(["p", "h3", "p"]);
    expect(live()).toHaveTextContent(/^three$/);
    expect(getSelection()!.anchorNode?.textContent).toBe("three");
    expect(getSelection()!.anchorOffset).toBe(5);
    expect(ed.source()).toBe("one\n\n## Two\n\nthree");
  });
});

describe("undo", () => {
  it("brings back a selection the browser deleted, all of it after select all", () => {
    const ed = open("# One\n\ntwo");
    const live = () => document.querySelector<HTMLElement>(".mde__doc [contenteditable=true]")!;
    fireEvent.keyDown(live(), { key: "a", metaKey: true });
    // what the browser does with Backspace on a selection: asks first, then empties the block
    live().dispatchEvent(new InputEvent("beforeinput", { inputType: "deleteContentBackward", cancelable: true }));
    live().innerHTML = '<div class="lv"><br></div>';
    getSelection()!.collapse(live().firstChild, 0);
    fireEvent.input(live());
    expect(ed.source()).toBe("");
    fireEvent.keyDown(live(), { key: "z", metaKey: true });
    expect(ed.source()).toBe("# One\n\ntwo");
  });
});
