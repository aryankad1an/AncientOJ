import { fireEvent, render } from "@testing-library/react";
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
