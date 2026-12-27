import { describe, expect, it } from "vitest";
import { inEmptyPair, typeDollar, untypeDollar } from "@/lib/mdpairs";
import type { Edit } from "@/lib/surface/text";

/** `|` is the caret, before and after; null is left to the browser. */
function does(what: (src: string, at: number) => Edit | null, shown: string) {
  const at = shown.indexOf("|");
  const src = shown.replace("|", "");
  const e = what(src, at);
  if (!e) return null;
  const next = src.slice(0, e.from) + e.text + src.slice(e.to);
  return `${next.slice(0, e.select[0])}|${next.slice(e.select[0])}`;
}

describe("typing a dollar", () => {
  it.each([
    ["|", "$|$"],
    ["a (|)", "a ($|$)"],
    ["$x$ and |", "$x$ and $|$"],
    ["`$` and |", "`$` and $|$"],
    // the closing one is stepped over
    ["a $x|$ b", "a $x$| b"],
    // a second straight away: display maths, closed, on a line of its own; only two dollars on any other
    ["$|$", "$$|$$"],
    ["above\n$|$", "above\n$$|$$"],
    ["a $|$", "a $$|"],
    ["$$x|$$", "$$x$|$"],
    ["$$x$|$", "$$x$$|"],
  ])("%j becomes %j", (src, want) => expect(does(typeDollar, src)).toBe(want));

  it.each([
    ["one that closes", "a $x|"],
    ["one put before a word", "|n$"],
    ["a line of code", "```\n|\n```"],
    ["inline code", "`echo |`"],
    ["the inside of display maths", "$$\nx |\n$$"],
    ["the line that closes it", "$$\nx\n$|"],
  ])("is only a dollar in %s", (_, src) => expect(does(typeDollar, src)).toBeNull());
});

describe("Backspace by a dollar", () => {
  it.each([
    ["a $|$ b", "a | b"],
    ["$$|$$", "$|$"],
  ])("empties %j to %j", (src, want) => expect(does(untypeDollar, src)).toBe(want));

  it.each(["$x$|", "$x$|$y$", "$|$x$$", "`$|$`"])("takes one character at %j", (src) =>
    expect(does(untypeDollar, src)).toBeNull(),
  );
});

it("does not take the `$$` that opens a run for a pair", () => expect(inEmptyPair("$$\nx\n$$", 1)).toBe(false));
