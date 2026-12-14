import { describe, expect, it } from "vitest";
import { parseLatex } from "@/lib/latex";
import { renderMath } from "@/lib/tex";

const doc = (html: string) => {
  const box = document.createElement("div");
  box.innerHTML = html;
  return box;
};

describe("renderMath", () => {
  it.each([
    ["a matrix", "\\begin{pmatrix} 1 & 1 \\\\ 1 & 0 \\end{pmatrix}", 2],
    ["cases", "f(n) = \\begin{cases} 0 & n = 0 \\\\ 1 & \\text{else} \\end{cases}", 2],
    ["aligned rows", "\\begin{aligned} a &= b \\\\ &= c \\\\ &= d \\end{aligned}", 3],
  ])("sets %s as rows", (_, src, rows) => {
    const set = doc(renderMath(src, true));
    expect(set.querySelector(".katex-error")).toBeNull();
    expect(set.querySelectorAll("math mtable > mtr")).toHaveLength(rows);
  });

  it("sets a display formula apart, and an inline one in its line", () => {
    expect(doc(renderMath("x", true)).querySelector(".katex-display")).not.toBeNull();
    expect(doc(renderMath("x")).querySelector(".katex-display")).toBeNull();
  });

  it("shows what it cannot read as typed, escaped", () => {
    const set = doc(renderMath("\\frac{1}{<img src=x onerror=alert(1)>"));
    expect(set.querySelector(".katex-error")).toHaveTextContent("\\frac{1}{<img src=x onerror=alert(1)>");
    expect(set.querySelector("img")).toBeNull();
  });

  it("makes no link of what was written", () => {
    const set = doc(renderMath("\\href{javascript:alert(1)}{x} \\url{https://x.test}"));
    expect(set.querySelector("a")).toBeNull();
  });

  it("survives nesting no formula needs, quickly", () => {
    const src = "\\sqrt{x^{\\frac{".repeat(3_000);
    const start = performance.now();
    expect(() => renderMath(src, true)).not.toThrow();
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe("a statement's numbered maths", () => {
  it("keeps the rows of an align, unnumbered", () => {
    const [block] = parseLatex("\\begin{align*}\na &= b \\\\\n  &= c\n\\end{align*}");
    expect(block).toEqual({ k: "math", t: "\\begin{aligned}a &= b \\\\\n  &= c\\end{aligned}" });
    expect(doc(renderMath(block.k === "math" ? block.t : "", true)).querySelectorAll("mtr")).toHaveLength(2);
  });
});
