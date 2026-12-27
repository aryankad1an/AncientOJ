import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownEditor, type Pictures } from "@/components/ui/MarkdownEditor";
import { ask, caret, put, type as write } from "../typing";

afterEach(() => vi.restoreAllMocks());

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
  const live = () => screen.getByRole("textbox", { name: "Entry body" });
  const rows = () => [...live().querySelectorAll<HTMLElement>(":scope > .lv:not([data-gap])")];
  return {
    live,
    enter: (shiftKey = false) => fireEvent.keyDown(live(), { key: "Enter", shiftKey }),
    /** the lines on the page, gaps between blocks aside */
    kinds: () => rows().map((l) => l.dataset.k),
    lines: () => rows().map((l) => `${l.dataset.k}:${l.textContent}`),
    source: () => kept,
    key: (key: string, more = {}) => fireEvent.keyDown(live(), { key, ...more }),
    type: (text: string) => write(live(), text),
    paste: (text: string) => fireEvent(live(), createEvent.paste(live(), { clipboardData: { getData: () => text } })),
  };
}

describe("a quote in the editor", () => {
  it("carries a `>` with no space on, and stays a quote", () => {
    const ed = open(">hi");
    ed.enter();
    expect(ed.source()).toBe(">hi\n>");
    expect(ed.lines()).toEqual(["quote:hi", "quote:>"]);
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
    expect(ed.lines()).toEqual(["quote:a", "quote:> "]);
    ed.enter(true);
    expect(ed.source()).toBe("> a\n> \n> ");
  });

  it("is untouched by Shift+Enter in a paragraph", () => {
    const ed = open("words");
    ed.enter(true);
    expect(ed.source()).toBe("words\n");
  });
});

it("leaves the text as written, with nothing corrected or marked", () => {
  const ed = open("so i think");
  expect(ed.live()).toHaveAttribute("autocorrect", "off");
  expect(ed.live()).toHaveAttribute("spellcheck", "false");
});

describe("a key that does nothing", () => {
  const said = () => document.querySelector(".sf > [aria-live]")!.textContent;

  it("squeezes the caret, each time, and says why until the next one", () => {
    const nudge = () => document.querySelector<HTMLElement>(".sf__caret")!.dataset.nudge;
    const ed = open("- a\n    - b");
    ed.type("c");
    expect([nudge(), said()]).toEqual([undefined, ""]);
    ed.key("Tab");
    const first = nudge();
    expect([first, said()]).toEqual([expect.any(String), "already under the item above"]);
    ed.key("Tab");
    const second = nudge();
    expect(second).not.toBe(first);
    // one that does something has nothing to explain
    ed.key("Tab", { shiftKey: true });
    expect([ed.source(), nudge(), said()]).toEqual(["- a\n- bc", second, ""]);
  });

  it("is a second space after a marker, but not one among the words", () => {
    const ed = open("1.");
    ed.type(" ");
    ed.type(" ");
    expect([ed.source(), said()]).toEqual(["1. ", "one space is enough after the marker"]);
    ed.type("a");
    ed.type(" ");
    ed.type(" ");
    expect([ed.source(), said()]).toEqual(["1. a  ", ""]);
  });

  it("says why Backspace leaves text off the end of a block", () => {
    const ed = open("$$\nx\n$$\nwords");
    ed.key("Home");
    ed.key("Backspace");
    expect([ed.source(), said()]).toEqual(["$$\nx\n$$\nwords", "a formula ends on its own line"]);
  });
});

describe("dollars in the editor", () => {
  it("come in pairs, and one never used is taken back when the line is left", () => {
    const ed = open("cost");
    ed.type(" $");
    expect(ed.source()).toBe("cost $$");
    expect(caret(ed.live())).toEqual([0, 6]);
    act(() => ed.live().blur());
    expect(ed.source()).toBe("cost $");
  });

  it("open a block of maths only at the second, already closed, with Enter giving it a line", () => {
    const ed = open("");
    ed.type("$");
    expect(ed.kinds()).toEqual(["p"]);
    ed.type("$");
    expect(ed.source()).toBe("$$$$");
    expect(ed.kinds()).toEqual(["math"]);
    ed.enter();
    expect(ed.source()).toBe("$$\n\n$$");
  });

  it("go one at a time after a formula, and both at once with nothing between them", () => {
    const ed = open("$x$");
    ed.key("Backspace");
    expect(ed.source()).toBe("$x");
    cleanup();
    const pair = open("a ");
    pair.type("$");
    pair.key("Backspace");
    expect(pair.source()).toBe("a ");
  });
});

describe("undo", () => {
  it("brings back the first word typed, and what was deleted a letter at a time", () => {
    const ed = open("");
    ed.type("one");
    ed.key("Backspace");
    ed.key("Backspace");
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
    put(ed.live(), [2, 3]);
    expect(ed.key("Tab")).toBe(false);
    expect(ed.source()).toBe("- a\n  - b\n- c");
    expect(ed.kinds()).toEqual(["li", "li", "li"]);
  });
});

it("cuts the Markdown itself, hidden indents and all", () => {
  const ed = open("- a\n  - b\n  - c");
  put(ed.live(), [1, 5]);
  ed.key("Home");
  ed.key("ArrowDown", { shiftKey: true });
  ed.key("End", { shiftKey: true });
  let taken = "";
  fireEvent(ed.live(), createEvent.cut(ed.live(), { clipboardData: { setData: (_: string, t: string) => void (taken = t) } }));
  expect(taken).toBe("  - b\n  - c");
  expect(ed.source()).toBe("- a\n");
});

describe("select all", () => {
  it("takes the whole text as it is written, and settles back into the page when left", () => {
    const ed = open("# One\n\ntwo\n\nthree");
    expect(ed.lines()).toEqual(["h2:One", "p:two", "p:three"]);
    ed.key("a", { metaKey: true });
    expect([...ed.live().children].map((r) => r.textContent)).toEqual(["# One", "", "two", "", "three"]);
    ed.key("ArrowRight");
    expect(ed.lines()[0]).toBe("h2:One");
  });

  it("takes the hidden indent of a first item with it", () => {
    const ed = open("- a\n- b");
    ed.key("a", { metaKey: true });
    ed.key("Tab");
    expect(ed.source()).toBe("  - a\n  - b");
    ed.key("Tab", { shiftKey: true });
    expect(ed.source()).toBe("- a\n- b");
    ed.key("Tab");
    ed.key("a", { metaKey: true });
    ed.key("Backspace");
    expect(ed.source()).toBe("");
  });

  it("comes back whole after it is deleted", () => {
    const ed = open("# One\n\ntwo");
    ed.key("a", { metaKey: true });
    ed.key("Backspace");
    expect(ed.source()).toBe("");
    ed.key("z", { metaKey: true });
    expect(ed.source()).toBe("# One\n\ntwo");
  });
});

describe("a page pasted in", () => {
  it("is drawn as its blocks at once, with the caret where the paste ended", () => {
    const ed = open("");
    ed.paste("one\n\n## Two\n\nthree");
    expect(ed.lines()).toEqual(["p:one", "h3:Two", "p:three"]);
    expect(caret(ed.live())).toEqual([4, 5]);
    expect(ed.source()).toBe("one\n\n## Two\n\nthree");
  });

  it("keeps a list inside a list, each level a gutter further in", () => {
    const ed = open("");
    const text = "- a\n    - $b$\n        - c\n- d";
    ed.paste(text);
    expect(ed.source()).toBe(text);
    const rows = [...ed.live().children] as HTMLElement[];
    expect(rows.map((r) => r.style.getPropertyValue("--d"))).toEqual(["", "1", "2", ""]);
    expect(rows[2].textContent).toBe("c");
  });
});

describe("the caret", () => {
  it("goes up and down through every line, past the gaps, and never into a nested item's indent", () => {
    const ed = open("one\n\n- a\n    - b\n\n\nend");
    const stops = [caret(ed.live())];
    for (let i = 0; i < 3; i++) {
      ed.key("ArrowUp");
      stops.push(caret(ed.live()));
    }
    expect(stops).toEqual([[6, 3], [3, 4], [2, 3], [0, 3]]);
    ed.key("Home");
    ed.key("ArrowDown");
    ed.key("ArrowDown");
    expect(caret(ed.live())).toEqual([3, 4]);
    // back over the indent is the line above
    ed.key("ArrowLeft");
    expect(caret(ed.live())).toEqual([2, 3]);
  });

  it("is held out of the indent when something else puts it there", () => {
    const ed = open("- a\n    - b");
    put(ed.live(), [1, 1]);
    expect(caret(ed.live())).toEqual([1, 4]);
    ed.enter();
    expect(ed.source()).toBe("- a\n\n    - b");
  });

  it("is one caret, the site's, seen only while the box has the focus", () => {
    const ed = open("text");
    const drawn = document.querySelector(".sf__caret")!;
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    put(ed.live(), [0, 1]);
    expect(drawn).toHaveAttribute("data-on");
    ed.key("a", { metaKey: true });
    expect(drawn).not.toHaveAttribute("data-on");
    put(ed.live(), [0, 1]);
    act(() => ed.live().blur());
    expect(drawn).not.toHaveAttribute("data-on");
  });
});

describe("a line the caret is not on", () => {
  it("holds no mark for a caret to stop in, and gives them all back when it is", () => {
    const ed = open("a **b** `` `x` `` $y$\nc");
    const [line] = ed.live().children;
    expect(line.querySelector(".mk")).toBeNull();
    expect(line.querySelector(".mth")).not.toBeNull();
    ed.key("ArrowUp");
    expect(ed.live().children[0].textContent).toBe("a **b** `` `x` `` $y$");
    expect(ed.live().children[0].querySelector(".mth")).toBeNull();
  });
});

describe("what the browser writes itself", () => {
  /** the page changed under the editor, as a composition or a phone's keyboard does */
  const wrote = (box: HTMLElement, text: string) => {
    const line = box.children[0];
    line.textContent = text;
    getSelection()!.collapse(line.firstChild, text.length);
  };

  it("is read back once a composed word is done, and is one step to undo", () => {
    const ed = open("to ");
    fireEvent.compositionStart(ed.live());
    for (const text of ["to n", "to ni", "to 你"]) {
      expect(ask(ed.live(), "insertCompositionText", text)).toBe(false);
      wrote(ed.live(), text);
      fireEvent.input(ed.live());
      expect(ed.source()).toBe("to ");
    }
    fireEvent.compositionEnd(ed.live());
    expect(ed.source()).toBe("to 你");
    expect(caret(ed.live())).toEqual([0, 4]);
    ed.key("z", { metaKey: true });
    expect(ed.source()).toBe("to ");
    expect(ed.lines()).toEqual(["p:to "]);
  });

  it("keeps the spaces the text already had, of either kind", () => {
    const ed = open("a\u00a0b\nc ");
    fireEvent.compositionStart(ed.live());
    ed.live().children[1].textContent = "c\u00a0d";
    fireEvent.compositionEnd(ed.live());
    expect(ed.source()).toBe("a\u00a0b\nc d");
  });
});

it("does not run text onto the line that closes a block of code", () => {
  const ed = open("```\nx\n```\n\nafter");
  ed.key("Home");
  ed.key("Backspace");
  expect(ed.source()).toBe("```\nx\n```\nafter");
  ed.key("Backspace");
  expect(ed.source()).toBe("```\nx\n```\nafter");
  expect(caret(ed.live())).toEqual([2, 3]);
});

describe("a picture", () => {
  const png = new File(["x"], "Tree 1.png", { type: "image/png" });

  it("goes where the caret is, on a line of its own, once the host has kept it", async () => {
    const ed = open("before after", { accept: ".png", add: async () => ({ refs: ["![](tree-1.png)"] }) });
    put(ed.live(), [0, 6]);
    fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [png] } });
    await waitFor(() => expect(ed.source()).toBe("before\n\n![](tree-1.png)\n\nafter"));
    // it is left open, drawn under its source, to be given a size
    expect(ed.live()).toHaveTextContent("![](tree-1.png)");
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
    const live = ed.live();
    fireEvent(live, createEvent.paste(live, { clipboardData: { getData: () => "", files: [png] } }));
    expect(await screen.findByRole("alert")).toHaveTextContent("too large");
    expect(ed.source()).toBe("text");
  });

  it("is not offered where there is nowhere to keep one", () => {
    open("text");
    expect(screen.queryByRole("button", { name: "Picture" })).toBeNull();
  });
});
