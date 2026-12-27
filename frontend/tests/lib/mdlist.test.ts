import { describe, expect, it } from "vitest";
import { tabAt } from "@/lib/mdlist";
import { enterAt } from "@/lib/mdblocks";
import type { Edit } from "@/lib/mdedit";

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
    ["leaves the first item where it is", "- a|\n- b", "- a|\n- b"],
  ])("%s", (_, src, want) => expect(tab(src, 1)).toBe(want));

  it.each([
    ["brings an item back out", "- a\n    - b\n    - c|", "- a\n    - b\n- c|"],
    ["does nothing to one already out", "- a|", "- a|"],
  ])("with Shift %s", (_, src, want) => expect(tab(src, -1)).toBe(want));

  it("moves every item selected", () => {
    const src = "- a\n- b\n- c\n\nwords";
    const e = tabAt(src, 6, 10, 1)!;
    expect(made(src, e).replace("|", "")).toBe("- a\n  - b\n  - c\n\nwords");
    expect(e.select).toEqual([8, 14]);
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
