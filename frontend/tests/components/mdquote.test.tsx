import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { MarkdownEditor, type Pictures } from "@/components/ui/MarkdownEditor";

/** The real editor, open at the end of `start`, and the source it hands back. */
const file = { src: "/tree-1.png", w: 800, h: 400 };
const found = () => file;

function open(start: string, pictures?: Pictures) {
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
        pictures={pictures}
        resolve={pictures && found}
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
    live,
    key: (key: string, more = {}) => fireEvent.keyDown(live(), { key, ...more }),
    /** what a key does to the text, if the editor does it: false leaves it to the browser */
    input: (inputType: string, data?: string) =>
      !live().dispatchEvent(new InputEvent("beforeinput", { inputType, data, bubbles: true, cancelable: true })),
    /** a change the browser made: the open block now reads `text`, with the caret at its end */
    browser: (text: string, inputType = "insertText", data = text.slice(-1)) => {
      const line = live().querySelector(".lv")!;
      line.textContent = text;
      getSelection()!.collapse(line.firstChild ?? line, text.length);
      fireEvent.input(live(), { inputType, data });
    },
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

describe("dollars in the editor", () => {
  it("come in pairs, and one never used is taken back when the block is left", async () => {
    const ed = open("cost");
    ed.browser("cost ");
    await act(async () => void expect(ed.input("insertText", "$")).toBe(true));
    expect(ed.source()).toBe("cost $$");
    expect(getSelection()!.anchorOffset).toBe(6);
    ed.live().blur();
    await waitFor(() => expect(ed.source()).toBe("cost $"));
  });

  it("open a block of maths only at the second, already closed, with Enter giving it a line", async () => {
    const ed = open("");
    await act(async () => void ed.input("insertText", "$"));
    expect(ed.kinds()).toEqual(["p"]);
    await act(async () => void ed.input("insertText", "$"));
    expect(ed.source()).toBe("$$$$");
    expect(ed.kinds()).toEqual(["math"]);
    ed.enter();
    expect(ed.source()).toBe("$$\n\n$$");
  });
});

describe("undo", () => {
  it("brings back the first word typed, and what was deleted a letter at a time", () => {
    const ed = open("");
    ed.browser("one");
    ed.browser("on", "deleteContentBackward");
    ed.browser("o", "deleteContentBackward");
    ed.key("z", { metaKey: true });
    expect(ed.source()).toBe("one");
    ed.key("z", { metaKey: true });
    expect(ed.source()).toBe("");
  });
});

describe("Tab in the editor", () => {
  it("stays in the text, and Shift+Tab leaves once there is no indent to take off", () => {
    const ed = open("words");
    expect(ed.key("Tab")).toBe(false);
    expect(ed.source()).toBe("words    ");
    cleanup();
    expect(open("words").key("Tab", { shiftKey: true })).toBe(true);
  });

  it("puts the first item of a list under the last of the list above it", () => {
    const ed = open("- a\n\n- b\n- c");
    const [first] = ed.live().querySelectorAll(".lv");
    getSelection()!.collapse(first.lastChild, 1);
    expect(ed.key("Tab")).toBe(false);
    expect(ed.source()).toBe("- a\n  - b\n- c");
    expect(ed.kinds()).toEqual(["list"]);
  });
});

it("cuts the Markdown itself, hidden indents and all", () => {
  const ed = open("- a\n  - b\n  - c");
  const [, b, c] = ed.live().querySelectorAll(".lv");
  getSelection()!.setBaseAndExtent(b.querySelector(".lv-n")!.firstChild!, 0, c.lastChild!, 1);
  let taken = "";
  fireEvent(ed.live(), createEvent.cut(ed.live(), { clipboardData: { setData: (_: string, t: string) => void (taken = t) } }));
  expect(taken).toBe("  - b\n  - c");
  expect(ed.source()).toBe("- a\n");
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

describe("a picture", () => {
  const png = new File(["x"], "Tree 1.png", { type: "image/png" });

  it("goes where the caret is, on a line of its own, once the host has kept it", async () => {
    const ed = open("before after", { accept: ".png", add: async () => ({ refs: ["![](tree-1.png)"] }) });
    const live = () => document.querySelector<HTMLElement>(".mde__doc [contenteditable=true]")!;
    getSelection()!.collapse(live().querySelector(".lv")!.firstChild, 6);
    fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [png] } });
    await waitFor(() => expect(ed.source()).toBe("before\n\n![](tree-1.png)\n\nafter"));
    // it is left open, drawn under its source, to be given a size
    expect(live()).toHaveTextContent("![](tree-1.png)");
    expect(document.querySelector(".mde__pic img")).toHaveAttribute("src", "/tree-1.png");
  });

  it("is sized by one side while it keeps its shape, by both when it does not, and goes back to its own", () => {
    const ed = open("![](tree-1.png)", { accept: ".png", add: async () => ({ refs: [] }) });
    const side = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });
    const type = (name: string, value: string) => fireEvent.change(side(name), { target: { value } });
    expect(side("Width").placeholder).toBe("800");
    type("Width", "300px");
    expect(ed.source()).toBe("![](tree-1.png =300x)");
    expect(side("Height").value).toBe("150");
    type("Height", "100");
    expect(ed.source()).toBe("![](tree-1.png =x100)");
    fireEvent.click(screen.getByRole("button", { name: "keep shape" }));
    type("Width", "500");
    expect(ed.source()).toBe("![](tree-1.png =500x100)");
    // emptied to type another number, it is not yet unset
    type("Width", "");
    expect(ed.source()).toBe("![](tree-1.png =500x100)");
    fireEvent.click(screen.getByRole("button", { name: "original size" }));
    expect(ed.source()).toBe("![](tree-1.png)");
  });

  it("is taken from a paste, and one that is refused leaves the text alone and says why", async () => {
    const ed = open("text", { accept: ".png", add: async () => ({ refs: [], error: "too large" }) });
    const live = document.querySelector<HTMLElement>(".mde__doc [contenteditable=true]")!;
    fireEvent(live, createEvent.paste(live, { clipboardData: { getData: () => "", files: [png] } }));
    expect(await screen.findByRole("alert")).toHaveTextContent("too large");
    expect(ed.source()).toBe("text");
  });

  it("is not offered where there is nowhere to keep one", () => {
    open("text");
    expect(screen.queryByRole("button", { name: "Picture" })).toBeNull();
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
