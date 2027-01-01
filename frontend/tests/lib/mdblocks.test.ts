import { describe, expect, it } from "vitest";
import { sourceOffset } from "@/lib/mdblocks";

/** A click on the set text puts the caret at the character under it in the source. */
describe("from the set text back to the source", () => {
  it("steps over a run of backticks, and the space inside it", () => {
    const src = "say `` `x` `` now";
    // set, it reads "say `x` now": its 5th character is the code's first backtick
    expect(src[sourceOffset(src, 4)]).toBe("`");
    expect(sourceOffset(src, 4)).toBe(7);
    expect(src.slice(sourceOffset(src, 8))).toBe("now");
  });

  it("steps over the two stars of bold, and the one of italic", () => {
    const src = "**b** *i*";
    expect(sourceOffset(src, 0)).toBe(2);
    expect(sourceOffset(src, 2)).toBe(7);
  });

  it("steps over a link's address inside italic", () => {
    const src = "*by [me](/u) now*";
    // set, it reads "by me now"
    expect(src.slice(sourceOffset(src, 3)).startsWith("me]")).toBe(true);
    expect(src.slice(sourceOffset(src, 6))).toBe("now*");
  });
});
