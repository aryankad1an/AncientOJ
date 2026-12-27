import { describe, expect, it } from "vitest";
import { copied, tabAt, untypeItem } from "@/lib/mdlist";
import { listDepth } from "@/lib/markdown";
import { enterAt } from "@/lib/mdblocks";
import type { Edit } from "@/lib/surface/text";

/** The source once an edit is made, the caret shown as `|`. */
const made = (src: string, e: Edit) => {
  const next = src.slice(0, e.from) + e.text + src.slice(e.to);
  return `${next.slice(0, e.select[0])}|${next.slice(e.select[0])}`;
};
const tab = (shown: string, by: 1 | -1) => {
  const at = shown.indexOf("|");
  const src = shown.replace("|", "");
  const e = tabAt(src, at, at, by);
  return e && made(src, e);
};

describe("Tab in a list", () => {
  it.each([
    ["puts an item under the one above", "- a\n- b|", "- a\n  - b|"],
    ["goes in past a numeral, and counts both lists again", "1. a\n2. b|\n3. c", "1. a\n   1. b|\n2. c"],
    ["takes what is under it along", "- a\n- |b\n  - c\n- d", "- a\n  - |b\n    - c\n- d"],
    ["goes no deeper than one under the item above", "- a\n  - b|", "- a\n  - b|"],
    ["sets the first item a level in from the margin, and no further", "- a|\n- b", "  - a|\n- b"],
    ["goes under the list above over blank lines", "- a\n\n- b|", "- a\n  - b|"],
  ])("%s", (_, src, want) => expect(tab(src, 1)).toBe(want));

  it.each([
    ["brings an item back out", "- a\n    - b\n    - c|", "- a\n    - b\n- c|"],
    ["brings a first item back to the margin", "  - a|", "- a|"],
    ["does nothing to one already out", "- a|", "- a|"],
  ])("with Shift %s", (_, src, want) => expect(tab(src, -1)).toBe(want));

  // indented unalike, as a paste leaves them, and beside each other on the page
  const uneven = (at: string) => `- each:\n         - n${at === "n" ? "|" : ""}\n    - A${at === "A" ? "|" : ""}\n- end`;
  it("goes by the levels on the page, not by the spaces", () => {
    expect(tab(uneven("A"), 1)).toBe("- each:\n         - n\n           - A|\n- end");
    expect(tab(uneven("A"), -1)).toBe("- each:\n         - n\n- A|\n- end");
    expect(tab(uneven("n"), -1)).toBe("- each:\n- n|\n    - A\n- end");
  });

  it("changes the level of whatever can move, by one, and of nothing else, however it is indented", () => {
    const level = (lines: string[]) => lines.map(listDepth());
    // every list of four items with these indents
    const pads = [0, 1, 2, 4, 9];
    for (let n = 0; n < pads.length ** 4; n++) {
      const lines = [0, 1, 2, 3].map((i) => " ".repeat(pads[Math.floor(n / pads.length ** i) % pads.length]) + "- x");
      const src = lines.join("\n");
      const was = level(lines);
      for (let i = 0; i < 4; i++)
        for (const by of [1, -1] as const) {
          const at = lines.slice(0, i + 1).join("\n").length;
          let under = i + 1;
          while (was[under] > was[i]) under++;
          const can = by < 0 ? was[i] > 0 : was[i] <= (was[i - 1] ?? 0);
          const want = was.map((d, j) => (can && j >= i && j < under ? d + by : d));
          expect([src, i, by, level(tabAt(src, at, at, by)!.text.split("\n"))]).toEqual([src, i, by, want]);
        }
    }
  });

  it.each([
    ["- a\n    - b|", 1, "already under the item above"],
    ["  - a|", 1, "no item above to go under"],
    ["- a\n  - b\n    - c\n      - d\n        - e\n          - f\n          - g|", 1, "lists go 6 levels deep"],
    ["- a|", -1, "already at the outermost level"],
    ["|## a", 1, "an indent would undo the heading"],
    ["|> a", 1, "an indent would undo the quote"],
    ["```\n|a\n```", -1, "no indent to take off"],
  ] as const)("says why %j stays as it is", (shown, by, why) => {
    const at = shown.indexOf("|");
    const src = shown.replace("|", "");
    const e = tabAt(src, at, at, by)!;
    expect([made(src, e), e.why]).toEqual([shown, why]);
  });

  it("moves every item selected", () => {
    const src = "- a\n- b\n- c\n\nwords";
    const e = tabAt(src, 6, 10, 1)!;
    expect(made(src, e).replace("|", "")).toBe("- a\n  - b\n  - c\n\nwords");
    expect(e.select).toEqual([8, 14]);
  });

  it("moves what is left to move when the first selected has no further to go", () => {
    expect(tabAt("  - a\n- b\n- c", 0, 13, 1)!.text).toBe("  - a\n  - b\n  - c");
    expect(tabAt("- a\n  - b\n  - c", 0, 15, -1)!.text).toBe("- a\n- b\n- c");
    // and a list all as far in as it goes is not made a staircase
    expect(tabAt("  - a\n  - b", 0, 11, 1)!.text).toBe("  - a\n  - b");
  });

  it("moves every list selected, and nothing between them", () => {
    const src = "## h\n- a\n- b\n\nwords\n\n- c";
    const e = tabAt(src, 2, src.length, 1)!;
    expect(e.text).toBe("## h\n  - a\n  - b\n\nwords\n\n  - c");
    expect(e.select).toEqual([2, e.text.length]);
    expect(tabAt(e.text, 2, e.text.length, -1)).toMatchObject({ text: src, select: [2, src.length] });
    // from inside an item, that item is the first to go
    expect(tabAt(src, 11, src.length, 1)!.text).toBe("## h\n- a\n  - b\n\nwords\n\n  - c");
  });

  it("indents anywhere else, but never a heading or a quote out of being one", () => {
    expect(tab("```\n- x|\n```", 1)).toBe("```\n- x    |\n```");
    expect(tab("```\n    x|\n```", -1)).toBe("```\nx|\n```");
    expect(tab("wo|rds", 1)).toBe("wo    |rds");
    expect(tab("a\n    b|", -1)).toBe("a\nb|");
    expect(tab("|## h", 1)).toBe("|## h");
    // with no indent to take off, Shift+Tab is the page's own key
    expect(tab("words|", -1)).toBeNull();
  });
});

it("brings an empty nested item out a level on Enter", () => {
  const src = "- a\n  - b\n  - ";
  const act = enterAt(src, src.length);
  expect(act.k === "edit" && made(src, act.edit)).toBe("- a\n  - b\n- |");
});

describe("Tab after a marker with no space yet", () => {
  it.each([
    ["words\n1.|", "words\n1. |"],
    ["-|", "- |"],
    // the end of a sentence is not a marker, and code is only code
    ["take 1.|", "take 1.    |"],
    ["```\n-|\n```", "```\n-    |\n```"],
  ])("%j becomes %j", (shown, want) => {
    const at = shown.indexOf("|");
    const src = shown.replace("|", "");
    expect(made(src, tabAt(src, at, at, 1)!)).toBe(want);
  });
});

describe("Backspace in a list", () => {
  const erase = (shown: string) => {
    const at = shown.indexOf("|");
    const src = shown.replace("|", "");
    const e = untypeItem(src, at);
    return e && made(src, e);
  };

  it.each([
    ["comes out a level before a nested marker", "- a\n  |- b", "- a\n|- b"],
    ["and after one", "- a\n    - |b", "- a\n- |b"],
    ["makes an item with no level to come out of plain text", "- a\n- |b", "- a\n|b"],
    ["with its whole numeral", "1. a\n12. |", "1. a\n|"],
  ])("%s", (_, src, want) => expect(erase(src)).toBe(want));

  it.each(["- a\n  -| b", "- a\n  - b|", "- |  a", " |- a", "```\n- |x\n```"])(
    "is a letter's own in %j", (src) => expect(erase(src)).toBeNull());
});

it("copies the hidden indent with items, not with words inside one", () => {
  const src = "- a\n  - b\n  - c";
  expect(copied(src, 6, src.length)).toBe("  - b\n  - c");
  expect(copied(src, 6, 9)).toBe("- b");
  expect(copied(src, 2, 9)).toBe("a\n  - b");
});
