import { describe, expect, it } from "vitest";
import {
  copyLines,
  deleteLines,
  lineText,
  moveLines,
  selectLines,
  selectNext,
  shiftLines,
  smartHome,
  toggleComment,
} from "@/lib/lineops";
import type { Edit } from "@/lib/surface/text";

/** Text with the selection written in: one `|` is a caret, two mark a selection. */
const parse = (marked: string) => {
  const s = marked.indexOf("|");
  const t = marked.indexOf("|", s + 1);
  const v = marked.replaceAll("|", "");
  return { v, s, t: t === -1 ? s : t - 1 };
};

const show = (v: string, [s, t]: readonly [number, number]) =>
  s === t ? v.slice(0, s) + "|" + v.slice(s) : v.slice(0, s) + "|" + v.slice(s, t) + "|" + v.slice(t);

const apply = (v: string, e: Edit | null) =>
  e && show(v.slice(0, e.from) + e.text + v.slice(e.to), e.select);

const run = (marked: string, op: (v: string, s: number, t: number) => Edit | null) => {
  const { v, s, t } = parse(marked);
  return apply(v, op(v, s, t));
};

describe("moving lines", () => {
  it("trades places with the line above or below, the caret riding along", () => {
    expect(run("a\nb|c\nd", (v, s, t) => moveLines(v, s, t, -1))).toBe("b|c\na\nd");
    expect(run("a\nb|c\nd", (v, s, t) => moveLines(v, s, t, 1))).toBe("a\nd\nb|c");
  });

  it("moves every line a selection touches, but not one it only reaches the edge of", () => {
    expect(run("x\n|a\nb\n|c", (v, s, t) => moveLines(v, s, t, 1))).toBe("x\nc\n|a\nb|");
  });

  it("goes nowhere past the first or last line", () => {
    expect(run("a|b\nc", (v, s, t) => moveLines(v, s, t, -1))).toBeNull();
    expect(run("a\nc|d", (v, s, t) => moveLines(v, s, t, 1))).toBeNull();
  });
});

describe("copying lines", () => {
  it("puts the lines again above or below, the selection on the copy below", () => {
    expect(run("a|b\nc", (v, s, t) => copyLines(v, s, t, -1))).toBe("a|b\nab\nc");
    expect(run("a|b\nc", (v, s, t) => copyLines(v, s, t, 1))).toBe("ab\na|b\nc");
  });
});

describe("deleting lines", () => {
  it("takes the lines with their newline, or the one before them at the end", () => {
    expect(run("a\nb|c\nd", deleteLines)).toBe("a\n|d");
    expect(run("a\nb\nc|d", deleteLines)).toBe("a\n|b");
    expect(run("o|nly", deleteLines)).toBe("|");
  });
});

describe("commenting", () => {
  const c = (v: string, s: number, t: number) => toggleComment(v, s, t, "//");

  it("comments the lines out at their shared indent, and leaves blank ones", () => {
    expect(run("  |a\n\n    b|", c)).toBe("|  // a\n\n  //   b|");
  });

  it("takes the markers off when every line is already a comment", () => {
    expect(run("  // a|", c)).toBe("  a|");
  });

  it("comments all of a mixed selection rather than flipping each line", () => {
    expect(run("|// a\nb|", c)).toBe("|// // a\n// b|");
  });
});

describe("indenting", () => {
  it("moves every line in or out a step, keeping the caret in its place in the line", () => {
    expect(run("a|b\n", (v, s, t) => shiftLines(v, s, t, "    ", 1))).toBe("    a|b\n");
    expect(run("    a|b", (v, s, t) => shiftLines(v, s, t, "    ", -1))).toBe("a|b");
    expect(run("a|b", (v, s, t) => shiftLines(v, s, t, "    ", -1))).toBeNull();
  });
});

describe("selecting", () => {
  it("takes the caret's line with its newline, and the next line on a second press", () => {
    const { v, s, t } = parse("a\nb|c\nd\ne");
    const once = selectLines(v, s, t);
    expect(show(v, once)).toBe("a\n|bc\n|d\ne");
    expect(show(v, selectLines(v, ...once))).toBe("a\n|bc\nd\n|e");
  });

  it("takes the word under the caret, then the next place it appears, round to the top", () => {
    const { v, s, t } = parse("int x|y = xy + xy;");
    const word = selectNext(v, s, t)!;
    expect(show(v, word)).toBe("int |xy| = xy + xy;");
    const next = selectNext(v, ...word)!;
    expect(show(v, next)).toBe("int xy = |xy| + xy;");
    const last = selectNext(v, ...next)!;
    expect(show(v, selectNext(v, ...last)!)).toBe("int |xy| = xy + xy;");
  });

  it("goes Home to the first character, then to the line's start", () => {
    const { v, s } = parse("x\n    ab|c");
    const first = smartHome(v, s);
    expect(show(v, [first, first])).toBe("x\n    |abc");
    const start = smartHome(v, first);
    expect(show(v, [start, start])).toBe("x\n|    abc");
  });
});

describe("copying with nothing selected", () => {
  it("copies the caret's whole line, newline and all", () => {
    expect(lineText("a\nbc\nd", 3)).toBe("bc\n");
  });
});
