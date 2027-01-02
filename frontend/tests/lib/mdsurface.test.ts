import { afterEach, describe, expect, it, vi } from "vitest";
import type { Block, List } from "@/lib/content";
import { parseMarkdown } from "@/lib/markdown";
import type { Tool } from "@/lib/mdedit";
import { charsBefore } from "@/lib/surface/geometry";
import { MarkdownSurface } from "@/lib/surface/markdown";

/** The Markdown surface by itself, with what its last key was refused for. */
function surface() {
  const [box, root, caret] = [0, 0, 0].map(() => document.createElement("div"));
  root.tabIndex = 0;
  box.append(root, caret);
  document.body.append(box);
  const said = { why: "" };
  const s = new MarkdownSurface(root, caret, { changed: () => {}, blocked: (why) => { said.why = why; } });
  return { s, said };
}

afterEach(() => document.body.replaceChildren());

const press = (s: MarkdownSurface, name: string) => {
  const key = name.replace(/^(shift|ctrl)-/, "");
  return s.key({ key, code: "", shiftKey: name.startsWith("shift-"), ctrlKey: name.startsWith("ctrl-"), metaKey: false, altKey: false, keyCode: 0, preventDefault: () => {} });
};

/** Text with its caret shown as `¦`, or its selection between two. */
function open(shown: string) {
  const { s, said } = surface();
  const [a, b = "", c] = shown.split("¦");
  s.load(shown.replaceAll("¦", ""));
  s.focus();
  s.select(a.length, c === undefined ? a.length : a.length + b.length);
  const now = () => (s.collapsed ? `${s.text.slice(0, s.from)}¦${s.text.slice(s.from)}` : `${s.text.slice(0, s.from)}¦${s.text.slice(s.from, s.to)}¦${s.text.slice(s.to)}`);
  return { s, said, now };
}

const after = (shown: string, key: string) => {
  const ed = open(shown);
  press(ed.s, key);
  return ed.now();
};

describe("a link in italics", () => {
  const SRC = "*by [me](https://x.y/z) on X*";

  it("is drawn as a link where the caret is elsewhere", () => {
    const { s } = surface();
    s.load(SRC);
    expect(s.root.querySelector("em .lv-a")?.textContent).toBe("me");
    expect(s.root.textContent).toBe("by me on X");
  });

  it("has every character of it there on the line being typed", () => {
    const { s } = open(`${SRC}¦`);
    expect(s.root.querySelector("em .lv-a")?.textContent).toBe("me");
    expect(s.root.textContent).toBe(SRC);
  });
});

describe("a list, changed from inside its words", () => {
  it.each([
    ["Enter", "opens an item above from the first word", "- a\n- ¦b", "- a\n- \n- ¦b"],
    ["Enter", "counts on what is under a new item", "1. a¦\n2. b\n3. c", "1. a\n2. ¦\n3. b\n4. c"],
    ["Enter", "leaves the middle of a list for a line of its own", "1. a\n2. ¦\n3. c", "1. a\n¦\n1. c"],
    ["Enter", "takes a selection out, and still goes on with the list", "- a¦b¦c", "- a\n- ¦c"],
    ["Backspace", "takes whole items out, and counts again", "¦1. a\n¦2. b\n3. c", "1. ¦b\n2. c"],
    ["Backspace", "joins two items without the second's marker", "- a¦b\n¦- c", "- a¦c"],
    ["Delete", "brings the next item up without its marker", "- a¦\n    - b", "- a¦b"],
    ["ctrl-Backspace", "takes no more than the marker", "- a\n- ¦b", "- a\n¦b"],
    ["ctrl-Backspace", "stops at the marker", "- a\n- ...¦", "- a\n- ¦"],
    ["ArrowLeft", "goes past the marker to the line above", "1. a\n2. ¦b", "1. a¦\n2. b"],
    ["Home", "stops at the words", "- ab¦", "- ¦ab"],
  ])("%s %s", (key, _, from, to) => expect(after(from, key)).toBe(to));

  it("leaves the numbers of a list that was not touched as they were typed", () => {
    expect(after("1. a¦\n\n1. b\n1. c", "Enter")).toBe("1. a\n2. ¦\n\n1. b\n1. c");
  });

  it("goes back in one step, numbers and all", () => {
    const ed = open("1. a¦\n2. b");
    press(ed.s, "Enter");
    ed.s.undo();
    expect(ed.now()).toBe("1. a¦\n2. b");
  });
});

describe("a heading, a quote and a block", () => {
  it.each([
    ["Enter", "¦## H", "\n¦## H"],
    ["Enter", "x\n## ¦H", "x\n\n## ¦H"],
    ["Enter", "> ¦a", "> \n> ¦a"],
    ["Backspace", "## ¦H", "¦H"],
    ["Backspace", "x\n¦## H", "x¦H"],
    ["Delete", "> a¦\n> b", "> a¦b"],
    ["Backspace", "x\n\n```\n¦\n```", "x\n\n¦"],
    ["Tab", "##¦", "## ¦"],
  ])("%s turns %j into %j", (key, from, to) => expect(after(from, key)).toBe(to));

  it.each([
    ["Backspace", "```\n¦x\n```", "the edges of a code block are lines of their own"],
    ["Delete", "```\nx¦\n```", "the edges of a code block are lines of their own"],
    ["Delete", "x¦\n```\ny\n```", "a code block starts on its own line"],
    ["Tab", "## ¦H", "one space is enough after the marker"],
  ])("%s leaves %j alone, and says why", (key, shown, why) => {
    const ed = open(shown);
    press(ed.s, key);
    expect([ed.now(), ed.said.why]).toEqual([shown, why]);
  });
});

it("has an empty line as a line: nothing is another size for where the caret is, or for a first letter", () => {
  const src = "a\n\n\n\n## b\n\n- c\n\n\n";
  const { s } = open(`¦${src}`);
  const sizes = () => [...s.root.children].map((el) => `${(el as HTMLElement).style.cssText} ${Object.keys((el as HTMLElement).dataset)}`.replace(/,?on/, ""));
  const all = sizes();
  for (let at = 0; at <= src.length; at++) {
    s.select(at);
    expect(sizes()).toEqual(all);
  }
  s.select(4);
  s.edit(s.put("T"), "type");
  expect(sizes()).toEqual(all);
});

it.each([
  ["a heading", "## a¦", "## a\n¦"],
  ["code", "```\nx\n```¦", "```\nx\n```\n¦"],
  ["a table, which would take it in as a row", "| a |\n| - |\n| b |\n ¦", "| a |\n| - |\n| b |\n \n¦"],
])("goes one line down for one Enter after %s", (_, from, to) => expect(after(from, "Enter")).toBe(to));

it("goes a page by how far it is, however many empty lines are on the way", () => {
  const { s } = open(`¦${"a\n\n".repeat(100)}`);
  const line = () => s.text.slice(0, s.sel.head).split("\n").length - 1;
  // nothing is laid out here: every line is 20 tall
  vi.spyOn(s as unknown as { caretBox: () => object }, "caretBox").mockImplementation(() => ({ left: 0, top: line() * 20, bottom: line() * 20 + 20 }));
  press(s, "PageDown");
  expect(line()).toBe(Math.ceil((window.innerHeight * 0.9) / 20));
  press(s, "PageUp");
  expect(line()).toBe(0);
});

it("has the caret where it was pressed before it takes the focus, which Safari scrolls to", () => {
  const { s } = surface();
  s.load("top\n\nend");
  let at = -1;
  s.root.addEventListener("focusin", () => { at = s.sel.head; });
  // nothing is laid out here, so a press is always at the end
  s.root.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  expect(at).toBe(s.text.length);
});

describe("a tool", () => {
  const used = (shown: string, tool: Tool) => {
    const ed = open(shown);
    ed.s.tool(tool);
    return ed.now();
  };

  it.each<[Tool, string, string]>([
    ["numbers", "- a¦", "1. a¦"],
    ["numbers", "1. a\nb¦\n2. c", "1. a\n2. b¦\n3. c"],
    ["bullets", "- a\n    1. b¦", "- a\n    - b¦"],
    ["heading", "> a¦", "## a¦"],
    ["bullets", "¦a\n\nb¦", "¦- a\n\n- b¦"],
    ["heading", "¦\nx", "## ¦\nx"],
    // before a blank first line there is no line to look for
    ["heading", "¦\n", "## ¦\n"],
    ["bold", "¦- a\n- b¦", "- ¦**a**\n- **b**¦"],
    ["bold", "- ¦**a**\n- **b**¦", "- ¦a\n- b¦"],
    ["bold", "¦- a\n¦- b", "- **¦a¦**\n- b"],
    ["block", "- a\n- ¦", "- a\n```\n¦\n```\n"],
  ])("%s turns %j into %j", (tool, from, to) => expect(used(from, tool)).toBe(to));
});

describe("a line selected with its end", () => {
  it.each([
    ["¦one\n¦two", "x¦\ntwo"],
    ["- ¦one\n¦- two", "- x¦\n- two"],
  ])("is typed over in %j without taking the next one in", (from, to) => {
    const ed = open(from);
    ed.s.insert("x");
    expect(ed.now()).toBe(to);
  });
});

describe("a list pasted", () => {
  const paste = (shown: string, text: string) => {
    const ed = open(shown);
    const e = new Event("paste", { bubbles: true, cancelable: true });
    ed.s.root.dispatchEvent(Object.assign(e, { clipboardData: { getData: () => text } }));
    return ed.now();
  };

  it.each([
    ["takes the place of an empty item", "- a\n    - ¦", "- x\n- y", "- a\n    - x\n    - y¦"],
    ["starts a line of its own after words", "- a¦", "- x\n- y", "- a\n- x\n- y¦"],
    ["is only text inside a line", "a¦b", "- x", "a- x¦b"],
  ])("%s", (_, shown, text, want) => expect(paste(shown, text)).toBe(want));
});

/** Keys at random, the same each time, over every kind of line there is. */
it("holds together whatever is pressed", () => {
  let seed = 7;
  const pick = <T,>(of: readonly T[]) => of[((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % of.length];
  const LINES = ["- a", "- b c", "  - d", "    - e", "1. a", "2. b", "   1. c", "-    wide", "1.", "- ", "* s", "words", "  indented", "", "", "## H", "> q", "```", "$x$ and **b**", "\t- tab", "![](t.png)"];
  const KEYS = ["Tab", "Tab", "shift-Tab", "Enter", "Enter", "shift-Enter", "Backspace", "Backspace", "Delete", "ctrl-Backspace", "ArrowLeft", "ArrowUp", "Home", "End", "shift-ArrowDown", "shift-ArrowLeft", "ctrl-a"];
  const LETTERS = ["a", " ", "-", "1", ".", "#", ">", "`", "*"];
  const TOOLS: Tool[] = ["bullets", "numbers", "heading", "quote", "bold", "block"];
  const MOVES = /Arrow|Home|End|ctrl-a/;

  /** The items the page has, each with its level and whether it is numbered. */
  const items = (blocks: Block[]) => {
    const out: string[] = [];
    const list = (l: List, d: number) => l.items.forEach((_, i) => {
      out.push(`${d}${l.n ? "#" : "-"}`);
      l.sub?.[i]?.forEach((inner) => list(inner, d + 1));
    });
    for (const b of blocks) if (b.k === "list") list(b, b.in ? 1 : 0);
    return out;
  };

  const { s, said } = surface();
  for (let run = 0; run < 60; run++) {
    s.load(Array.from({ length: 4 }, () => pick(LINES)).join("\n"));
    s.focus();
    s.select(pick(Array.from({ length: s.text.length + 1 }, (_, i) => i)));
    for (let i = 0; i < 6; i++) {
      const was = { text: s.text, from: s.from, to: s.to, sel: s.sel };
      said.why = "";
      const [kind, name] = pick([["key", pick(KEYS)], ["key", pick(KEYS)], ["type", pick(LETTERS)], ["tool", pick(TOOLS)]] as const);
      const used = kind === "key" ? press(s, name) : (kind === "type" ? s.insert(name) : s.tool(name as Tool), true);
      const at = `${JSON.stringify(was.text)} ${was.from}-${was.to} ${name} → ${JSON.stringify(s.text)}`;

      const moved = s.text !== was.text || s.sel.anchor !== was.sel.anchor || s.sel.head !== was.sel.head;
      const edge = MOVES.test(name) || (name.endsWith("Backspace") && was.to === 0) || (name === "Delete" && was.from === was.text.length);
      expect(!used || moved || !!said.why || edge, `does nothing and says nothing: ${at}`).toBe(true);

      const rows = (s as unknown as { drawnRows: { el: HTMLElement; text: string | null; whole?: boolean }[] }).drawnRows.filter((r) => r.text !== null);
      expect(rows.map((r) => r.text).join("\n"), `draws another text: ${at}`).toBe(s.text);
      for (const r of rows) if (!r.whole) expect(charsBefore(r.el, r.el, r.el.childNodes.length), `miscounts a row: ${at}`).toBe(r.text!.length);
      const drawn = rows.filter((r) => !r.whole && /^(li|ol)$/.test(r.el.dataset.k ?? "")).map((r) => `${r.el.style.getPropertyValue("--d") || 0}${r.el.dataset.k === "ol" ? "#" : "-"}`);
      expect(drawn, `lists unlike the page's: ${at}`).toEqual(items(parseMarkdown(s.text)));

      if (s.text !== was.text) {
        const now = { text: s.text, ...s.sel };
        for (let n = 0; n < 2 && s.text !== was.text; n++) s.undo();
        expect(s.text, `does not undo: ${at}`).toBe(was.text);
        for (let n = 0; n < 2 && s.text !== now.text; n++) s.undo(true);
        s.select(now.anchor, now.head);
      }
    }
  }
});

it("brings on more text while a selection is dragged along the window's foot, which the pointer cannot get past", () => {
  let frame = () => {};
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => { frame = f; return 1; });
  const scrolled = vi.spyOn(window, "scrollBy");
  const { s } = surface();
  s.load("one\n\ntwo");
  const at = { bubbles: true, cancelable: true, buttons: 1, clientY: window.innerHeight - 1 };
  s.root.dispatchEvent(new MouseEvent("mousedown", at));
  frame();
  expect(scrolled).not.toHaveBeenCalled();
  window.dispatchEvent(new MouseEvent("mousemove", { ...at, clientX: 5 }));
  frame();
  expect(scrolled.mock.calls[0][1]).toBeGreaterThan(0);
  window.dispatchEvent(new MouseEvent("mouseup"));
});
