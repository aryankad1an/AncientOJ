import { afterEach, describe, expect, it, vi } from "vitest";
import { paintLive, placeLive, readLive, selectionOf, showMarks } from "@/lib/livemd";

/**
 * WebKit will not keep a caret inside text that is display:none: it moves it to
 * the start of the line. A mark is hidden until its line carries data-on, so a
 * caret put just after a fresh `>`, `# ` or `- ` must find the line already on,
 * or what is typed next lands before the mark ("> hello" came out " hello>").
 */
describe("placing the caret in the live editor", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  /** Whether each line was showing its marks at the moment the caret was put down. */
  function onWhenPlaced(src: string, at: number) {
    const el = document.createElement("div");
    document.body.append(el);
    paintLive(el, src);
    let seen: boolean[] = [];
    vi.spyOn(Selection.prototype, "addRange").mockImplementation(() => {
      seen = [...el.querySelectorAll(".lv")].map((l) => l.hasAttribute("data-on"));
    });
    placeLive(el, at);
    return seen;
  }

  it.each([">", "> ", "# ", "## ", "- ", "1. "])("shows the marks of a line opened by %j before the caret goes in", (src) => {
    expect(onWhenPlaced(src, src.length)).toEqual([true]);
  });

  it("shows only the caret's line", () => {
    expect(onWhenPlaced("> a\n> b\nplain", 5)).toEqual([false, true, false]);
  });

  it("still puts the caret where it was asked", () => {
    const el = document.createElement("div");
    document.body.append(el);
    paintLive(el, "> hello");
    placeLive(el, 2);
    expect(selectionOf(el)).toEqual({ start: 2, end: 2 });
    placeLive(el, 1, 4);
    expect(selectionOf(el)).toEqual({ start: 1, end: 4 });
  });
});

describe("a line the caret comes to", () => {
  // unseen beside its source, a set formula is what Backspace after the `$` deleted
  it("has no set formulas in it, and gets them back where they were when it leaves", () => {
    const el = document.createElement("div");
    paintLive(el, "a $x$ b\nc");
    const [line] = el.children;
    const was = [...line.childNodes];
    expect(line.querySelectorAll("[data-w]")).toHaveLength(1);
    showMarks(el, 5);
    expect(line.querySelectorAll("[data-w]")).toHaveLength(0);
    showMarks(el, 8);
    expect([...line.childNodes]).toEqual(was);
  });
});

it("never puts the caret in the hidden indent of a nested item", () => {
  const el = document.createElement("div");
  document.body.append(el);
  paintLive(el, "- a\n    - b");
  for (const at of [4, 6, 8]) {
    placeLive(el, at);
    expect(selectionOf(el)).toEqual({ start: 8, end: 8 });
  }
  placeLive(el, 10);
  expect(selectionOf(el)).toEqual({ start: 10, end: 10 });
  el.remove();
});

it("sets an item inside another a level in, and keeps every character", () => {
  const el = document.createElement("div");
  const src = "- a\n    - b\n        - c\n- d";
  paintLive(el, src);
  expect([...el.children].map((l) => (l as HTMLElement).style.getPropertyValue("--d"))).toEqual(["", "1", "2", ""]);
  expect(readLive(el)).toBe(src);
});

describe("code in the live editor", () => {
  it("dims the whole run of backticks round code that holds one, and keeps every character", () => {
    const el = document.createElement("div");
    paintLive(el, "say `` `x` `` now");
    const code = el.querySelector(".code-in")!;
    expect(code.textContent).toBe(" `x` ");
    expect(code.previousSibling?.textContent).toBe("``");
    expect(code.nextSibling?.textContent).toBe("``");
    expect(el.textContent).toBe("say `` `x` `` now");
  });
});

describe("a blank line in the live editor", () => {
  it("is a gap between blocks only where it parts two lines of prose", () => {
    const el = document.createElement("div");
    paintLive(el, "\n# One\n\ntwo\n\n\n```\na\n\nb\n```\n");
    const gaps = [...el.children].map((l, i) => ((l as HTMLElement).dataset.gap === undefined ? "" : i)).filter((i) => i !== "");
    // not the leading or trailing line, which are typed on, nor the one inside the code
    expect(gaps).toEqual([2, 4, 5]);
  });
});
