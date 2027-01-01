import { describe, expect, it } from "vitest";
import { excerpt, minutesFor, parseMarkdown, pictureIn, resizePicture, safeHref, spans, words } from "@/lib/markdown";
import { latexToText } from "@/lib/math";
import pictures from "@/data/picture-examples.json";

const kinds = (src: string) => parseMarkdown(src).map((b) => b.k);

describe("spans", () => {
  it("is the text, where there is nothing in it", () => {
    expect(spans("plain")).toEqual([{ t: "plain" }]);
    expect(spans("")).toEqual([{ t: "" }]);
  });

  it("reads the marks", () =>
    expect(spans("a **b** *i* `c` $x^2$ [t](/u) @who.")).toEqual([
      { t: "a " },
      { t: "b", b: true },
      { t: " " },
      { t: "i", i: true },
      { t: " " },
      { t: "c", c: true },
      { t: " " },
      { t: "x^2", x: true },
      { t: " " },
      { t: "t", a: "/u" },
      { t: " " },
      { t: "@who", m: "who" },
      { t: "." },
    ]));

  it("reads the marks inside bold and italic", () => {
    expect(spans("*by [me](https://x.y/z) on X*")).toEqual([
      { t: "by ", i: true },
      { t: "me", a: "https://x.y/z", i: true },
      { t: " on X", i: true },
    ]);
    expect(spans("**[t](/u)** __`c`__ *@who*")).toEqual([
      { t: "t", a: "/u", b: true },
      { t: " " },
      { t: "c", c: true, b: true },
      { t: " " },
      { t: "@who", m: "who", i: true },
    ]);
    expect(spans("*[t](javascript:x)*").some((s) => s.a)).toBe(false);
  });

  it("reads code that holds a backtick, inside a longer run of them", () => {
    expect(spans("`` `x` `` and ``a`b``")).toEqual([
      { t: "`x`", c: true },
      { t: " and " },
      { t: "a`b", c: true },
    ]);
    // a run is never split: with no run of its own length to close it, it is text
    expect(spans("``open` alone")).toEqual([{ t: "``open` alone" }]);
  });

  it.each(["https://x.y/z", "http://x", "mailto:a@b.c", "/blog", "#top"])("links to %s", (href) =>
    expect(spans(`[t](${href})`)).toEqual([{ t: "t", a: href }]),
  );

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,x",
    "vbscript:x",
    "//evil.example",
    "/\\evil.example",
    "file:///etc/passwd",
    "x",
  ])("leaves a link to %s as text", (href) => {
    expect(safeHref(href)).toBe(false);
    expect(spans(`[t](${href})`).some((s) => s.a)).toBe(false);
  });

  it.each([
    ["@a", ["a"]],
    ["hi @WA_on_test_2!", ["WA_on_test_2"]],
    ["(@x.y)", ["x.y"]],
    ["@end.", ["end"]],
    ["@dash-", ["dash"]],
    ["me@example.com", []],
    ["@@double", []],
    ["@ alone", []],
    ["`@code`", []],
  ])("mentions in %j are %j", (text, names) =>
    expect(spans(text).flatMap((s) => s.m ?? [])).toEqual(names),
  );
});

describe("blocks", () => {
  it.each([
    ["one\ntwo", ["p"]],
    ["one\n\ntwo", ["p", "p"]],
    ["# h\n## h\n### h", ["h", "h", "h"]],
    ["- a\n- b", ["list"]],
    ["1. a\n2) b", ["list"]],
    ["- a\n1. b", ["list", "list"]],
    ["> a\n> b", ["quote"]],
    ["```\n# not a heading\n```", ["code"]],
    ["```\nnever closed", ["code"]],
    ["$$x$$", ["math"]],
    ["![a](b.png)", ["img"]],
    ["| a | b |\n| --- | --- |\n| 1 | 2 |", ["table"]],
    ["a\r\n\r\nb", ["p", "p"]],
    ["", []],
    ["\n\n \n", []],
  ])("%j", (src, out) => expect(kinds(src)).toEqual(out));

  it("keeps code as it was typed", () =>
    expect(parseMarkdown("```cpp\n  **x** @y $z$\n\n```")).toEqual([{ k: "code", lang: "cpp", t: "  **x** @y $z$\n" }]));

  it("keeps a list inside the item it is indented under", () => {
    const s = (t: string) => [{ t }];
    expect(parseMarkdown("- t\n- each:\n    - n\n        1. odd\n    - A\n- end")).toEqual([
      {
        k: "list",
        items: [s("t"), s("each:"), s("end")],
        sub: { 1: [{ k: "list", items: [s("n"), s("A")], sub: { 0: [{ k: "list", n: true, items: [s("odd")] }] } }] },
      },
    ]);
    // with no item over it, a level in from the margin
    expect(parseMarkdown("  - a\n    - b\n- c")).toEqual([
      { k: "list", in: true, items: [s("a")], sub: { 0: [{ k: "list", items: [s("b")] }] } },
      { k: "list", items: [s("c")] },
    ]);
    // the numbers carry on past the bullets under one of them
    expect(parseMarkdown("1. a\n   - b\n2. c")).toHaveLength(1);
  });

  it("takes an empty `$$$$` as closed, so what follows is still read", () =>
    expect(kinds("$$$$\n\nafter")).toEqual(["math", "p"]));

  it("aligns a table the way its rule says", () => {
    const [t] = parseMarkdown("|a|b|c|\n|:--|:-:|--:|\n|1|2|3|");
    expect(t).toMatchObject({ k: "table", align: ["l", "c", "r"] });
  });

  it.each(["a | b\nsome - words", "a | b\n- c", "a | b\n-", "a | b\n---"])("%j is no table", (src) =>
    expect(kinds(src)).not.toContain("table"),
  );

  it.each(pictures)("draws the pictures Labs asks for: $text", ({ text, pictures }) =>
    expect(parseMarkdown(text).flatMap((b) => (b.k === "img" ? [b.name] : []))).toEqual(pictures));

  it("does not show a picture from anywhere: there are none to show", () =>
    expect(parseMarkdown("![a](https://tracker.example/x.png)")[0]).toMatchObject({ k: "img", src: "" }));

  it.each([
    ["![](t.png)", { w: 800, h: 400 }],
    ["![](t.png =200x)", { w: 200, h: 100, sized: true }],
    ["![](t.png \"cap\" =x100)", { w: 200, h: 100, sized: true, cap: "cap" }],
    ["![](t.png =300x300)", { w: 300, h: 300, sized: true }],
    ["![](t.png =x)", { w: 800, h: 400 }],
  ])("%s is drawn at the size it is given", (src, size) => {
    const [got] = parseMarkdown(src, () => ({ src: "/t", w: 800, h: 400 }));
    expect(JSON.parse(JSON.stringify(got))).toEqual({ k: "img", name: "t.png", src: "/t", alt: "t.png", ...size });
  });

  it("writes a picture's size after its caption, and takes it out again", () => {
    const src = '![a $1](t.png "cap" =20x)';
    expect(pictureIn(src)).toEqual({ name: "t.png", size: { w: 20 } });
    expect(resizePicture(src, { w: 30, h: 40 })).toBe('![a $1](t.png "cap" =30x40)');
    expect(resizePicture(src, {})).toBe('![a $1](t.png "cap")');
    // a paragraph with a picture in it is not a picture
    expect(pictureIn("see ![](t.png)")).toBeNull();
  });

  it("never loses a word somebody wrote", () => {
    const src = "alpha\n# beta\n- gamma\n> delta\n```\nepsilon\n```\n| zeta | eta |\n|---|---|\n| theta | iota |\nkappa ![l](m) lambda";
    const said = JSON.stringify(parseMarkdown(src));
    for (const w of ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "lambda"])
      expect(said).toContain(w);
  });
});

/*
 * Anybody can write an entry, and everybody's browser reads it: whatever is in
 * it, the page has to come up, and soon. Several of these once overflowed the
 * stack, or took seconds.
 */
describe("text written to break it", () => {
  const n = 50_000;
  const much = (s: string, times = n) => s.repeat(times);

  it.each<[string, string]>([
    ["open brackets", much("[")],
    ["brackets and parentheses", much("[a](", 20_000)],
    ["pictures", much("![a](", 20_000)],
    ["nested pictures", much("![", 25_000)],
    ["asterisks", much("*")],
    ["unclosed bold", much("**a ", 20_000)],
    ["underscores", much("_")],
    ["backticks", much("`")],
    ["dollars", much("$")],
    ["at signs", much("@")],
    ["a handle of dots", `@a${much(".")}`],
    ["bars", much("|")],
    ["a table rule that is not one", `a|b\n${much("--|", 20_000)}x`],
    ["a rule of spaces", `a|b\n|${much(" ")}x`],
    ["colons and dashes", `a|b\n${much(":--", 20_000)}`],
    ["hashes", `${much("#")} x`],
    ["spaces", much(" ")],
    ["blank lines", much("\n")],
    ["quotes", much("> ", 20_000)],
    ["lists", much("- ", 20_000)],
    ["lists ever deeper", Array.from({ length: 1_000 }, (_, i) => `${" ".repeat(2 * i)}- a`).join("\n")],
    ["nested roots", `$${much("\\sqrt{", 10_000)}$`],
    ["nested braces", `$${much("{", 20_000)}$`],
    ["nested fractions", `$${much("\\frac", 10_000)}$`],
    ["nested fences", `$${much("\\left(", 10_000)}$`],
    ["nested powers", `$${much("x^{", 10_000)}$`],
    ["displayed", `$$${much("\\sqrt{x^{\\frac{", 5_000)}$$`],
  ])("%s", (_, src) => {
    const start = performance.now();
    const blocks = parseMarkdown(src);
    excerpt(blocks);
    words(src);
    for (const b of blocks) {
      if (b.k === "math") latexToText(b.t);
      if (b.k === "p") for (const s of b.s) if (s.x) latexToText(s.t);
    }
    expect(performance.now() - start).toBeLessThan(1500);
  });

  it.each(["\\constructor", "\\toString", "\\__proto__", "\\hasOwnProperty{x}", "\\left\\constructor x"])(
    "a macro called %s",
    (src) => expect(latexToText(src)).not.toMatch(/function|native/),
  );

  it.each(["\\", "^", "_", "{", "}", "\\frac{1}", "\\sqrt", "x^", "\\left(", "\\right)", "&", "~"])(
    "half-written maths, %s",
    (src) => expect(() => latexToText(src)).not.toThrow(),
  );
});

describe("excerpt", () => {
  const of = (src: string, max?: number) => excerpt(parseMarkdown(src), max);

  it("is the first paragraph, on one line and without its marks", () =>
    expect(of("# Title\n\nHello **there**\n@ann, $x^2$\n\nMore")).toBe("Hello there @ann, x²"));

  it("is cut at a word", () => {
    expect(of("one two three", 100)).toBe("one two three");
    expect(of("one two three", 9)).toBe("one two…");
  });

  it("is empty where there is no paragraph", () => expect(of("```\nx\n```")).toBe(""));
});

it("counts the words and the minutes", () => {
  expect([words(""), words("  "), words("one two\nthree")]).toEqual([0, 0, 3]);
  expect([minutesFor(words("")), minutesFor(words("w ".repeat(600)))]).toEqual([1, 3]);
});
