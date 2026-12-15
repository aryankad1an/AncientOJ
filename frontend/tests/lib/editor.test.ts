import { describe, expect, it } from "vitest";
import { languageById } from "@/lib/content";
import { highlight } from "@/lib/editor";

describe("highlighting after an edit", () => {
  it("tokenises again the unchanged lines a new comment reaches, and keeps the ones past it", () => {
    const cpp = languageById("cpp20");
    const words = new Map([["int", "k"]]);
    const code = Array.from({ length: 100 }, (_, i) => `int x${i} = ${i};${i === 50 ? " /* note */" : ""}`);
    const before = highlight(code, cpp, words);

    // only line 10 changes; the comment it opens runs on to the */ on line 50
    const opened = code.with(10, "/* " + code[10]);
    const after = highlight(opened, cpp, words, before);

    expect(after.rows).toEqual(highlight(opened, cpp, words).rows);
    expect(after.rows[30].html).toBe('<i class="t-c">int x30 = 30;</i>');
    after.rows.forEach((row, i) => expect(row === before.rows[i]).toBe(i < 10 || i > 50));
  });
});
