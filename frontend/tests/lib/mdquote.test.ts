import { describe, expect, it } from "vitest";
import { breakAt, enterAt, kindOf } from "@/lib/mdblocks";
import { applyTool, breakQuote, continueList } from "@/lib/mdedit";
import { blockLines } from "@/lib/mdlines";
import type { Edit } from "@/lib/surface/text";
import { parseMarkdown } from "@/lib/markdown";

/** The source with an edit made, and where the caret is left. */
const made = (src: string, e: Edit) => [src.slice(0, e.from) + e.text + src.slice(e.to), e.select[0]] as const;
const at = (value: string, start = value.length) => ({ value, start, end: start });

describe("Enter in a quote", () => {
  it.each([
    ["> hi", "> hi\n> "],
    [">hi", ">hi\n>"],
    [">  hi", ">  hi\n>  "],
    ["> a\n> b", "> a\n> b\n> "],
  ])("carries %j on, in the writer's own spacing", (src, want) => {
    const e = continueList(at(src))!;
    expect(made(src, e)).toEqual([want, want.length]);
  });

  it("splits a line the caret is inside, the rest going on the new line", () => {
    const src = "> hello";
    expect(made(src, continueList(at(src, 5))!)).toEqual(["> hel\n> lo", 8]);
  });

  it.each(["> ", ">", ">  "])("on a line of only %j, leaves the quote", (empty) => {
    const src = `> a\n${empty}`;
    expect(enterAt(src, src.length)).toEqual({ k: "split", before: "> a", after: "" });
  });

  it("on a quote of nothing at all, leaves it for a paragraph", () => {
    expect(enterAt(">", 1)).toEqual({ k: "split", before: "", after: "" });
  });

  it("is still a quote once carried on without a space", () => {
    const [next] = made(">hi", continueList(at(">hi"))!);
    expect(kindOf(`${next}x`)).toBe("quote");
    expect(parseMarkdown(`${next}x`)).toEqual([{ k: "quote", s: [{ t: "hi\nx" }] }]);
  });

  it("needs a space after a list's marker, as ever", () => {
    expect(continueList(at("-a"))).toBeNull();
    expect(continueList(at("1.a"))).toBeNull();
    expect(made("- a", continueList(at("- a"))!)).toEqual(["- a\n- ", 6]);
  });

  it("does not take a `>` inside a line for a quote", () => {
    expect(continueList(at("a > b"))).toBeNull();
    expect(enterAt("a > b", 5)).toEqual({ k: "newline" });
  });
});

describe("Shift+Enter in a quote", () => {
  it.each([
    ["> a", "> a\n> "],
    [">a", ">a\n>"],
    // on a line left empty it is the blank line between two paragraphs of one quote
    ["> a\n> ", "> a\n> \n> "],
  ])("breaks %j without leaving it", (src, want) => {
    const act = breakAt(src, src.length);
    expect(act.k).toBe("edit");
    if (act.k === "edit") expect(made(src, act.edit)).toEqual([want, want.length]);
  });

  it("keeps two paragraphs in the one quote", () => {
    expect(parseMarkdown("> a\n> \n> b")).toEqual([{ k: "quote", s: [{ t: "a\n\nb" }] }]);
    expect(blockLines(["> a", "> ", "> b"])).toEqual([[0, 2]]);
  });

  it("splits the line the caret is inside", () => {
    const act = breakAt("> hello", 5);
    if (act.k !== "edit") throw new Error(act.k);
    expect(made("> hello", act.edit)).toEqual(["> hel\n> lo", 8]);
  });

  it("is an ordinary new line anywhere else", () => {
    for (const src of ["words", "- item", "1. item", "## head", "a > b"]) {
      expect(breakAt(src, src.length)).toEqual({ k: "newline" });
    }
    expect(breakQuote({ value: "> ab", start: 2, end: 4 })).toBeNull();
  });
});

describe("the quote tool", () => {
  it("quotes the line, keeping the caret in its words", () => {
    expect(made("hello", applyTool("quote", at("hello")))).toEqual(["> hello", 7]);
  });

  it("opens an empty quote ready to type in", () => {
    expect(made("", applyTool("quote", at("")))).toEqual(["> ", 2]);
  });

  it("takes the quote off again, with or without its space", () => {
    expect(made("> hello", applyTool("quote", at("> hello")))).toEqual(["hello", 5]);
    expect(made(">hello", applyTool("quote", at(">hello")))).toEqual(["hello", 5]);
  });

  it("quotes every line selected", () => {
    const src = "a\nb";
    expect(made(src, applyTool("quote", { value: src, start: 0, end: 3 }))[0]).toBe("> a\n> b");
  });
});

describe("the maths block tool", () => {
  const sel = (value: string, start: number, end = start) => ({ value, start, end });

  it("opens a block on lines of its own, its example selected to be typed over", () => {
    const e = applyTool("mathblock", sel("Sum:", 4));
    const text = "Sum:" + e.text;
    expect(text).toBe("Sum:\n$$\n\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}\n$$\n");
    expect(text.slice(...e.select)).toBe("\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}");
  });

  it("sets apart what is selected, and leaves it selected", () => {
    const e = applyTool("mathblock", sel("x^2", 0, 3));
    expect(e.text).toBe("$$\nx^2\n$$\n");
    expect(e.text.slice(...e.select)).toBe("x^2");
  });
});
