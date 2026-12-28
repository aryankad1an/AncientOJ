import { describe, expect, it } from "vitest";
import { languageById } from "@/lib/content";
import { highlight } from "@/lib/editor";

describe("the words of a language", () => {
  const paint = (id: string, line: string) => {
    const lang = languageById(id);
    const words = new Map([...lang.builtins.map((w) => [w, "b"]), ...lang.functions.map((w) => [w, "f"])] as [string, string][]);
    return highlight(line, lang, words).rows[0].html;
  };

  it("marks a library function where it is called, and not a member or a variable of the same name", () => {
    expect(paint("cpp20", "sort(a);")).toBe('<i class="t-b">sort</i>(a);');
    expect(paint("cpp20", "std::sort (a);")).toBe('std::<i class="t-b">sort</i> (a);');
    expect(paint("rust", "println!()")).toBe('<i class="t-b">println</i>!()');
    for (const line of ["used.insert(x).second", "p->insert(x)", "size = end;"]) {
      expect(paint("cpp20", line)).not.toContain("t-b");
    }
  });

  it("sets what is escaped in a string apart, keeping the text as it was written", () => {
    const line = String.raw`"a\n\&<b"`;
    const row = document.createElement("div");
    row.innerHTML = paint("cpp20", line);
    expect(row.textContent).toBe(line);
    expect([...row.querySelectorAll(".t-s > .t-e")].map((e) => e.textContent)).toEqual([String.raw`\n`, String.raw`\&`]);
  });
});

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
