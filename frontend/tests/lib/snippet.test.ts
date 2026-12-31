import { describe, expect, it } from "vitest";
import { tinted } from "@/lib/snippet";

/** The words given each tint, by tint; and nothing of the text may be lost. */
function tints(text: string, lang?: string) {
  const pieces = tinted(text, lang);
  expect(pieces.map((p) => p.t).join("")).toBe(text);
  const out: Record<string, string[]> = {};
  for (const { t, k } of pieces) if (k) (out[k] ??= []).push(t);
  return out;
}

describe("the colours of a snippet", () => {
  it.each([undefined, "text"])("marks pseudocode in no language, its fence saying %s, whatever its case", (lang) => {
    expect(tints("procedure find(arr, x):\n    WHILE low ≤ high do\n        return true // found\n    for i ← 1..n", lang)).toEqual({
      k: ["procedure", "WHILE", "do", "return", "for"],
      f: ["find"],
      n: ["true", "1"],
      c: ["// found"],
    });
  });

  it.each([
    ["the fence says so", "py"],
    ["it can be told", undefined],
  ])("reads a language by its own rules when %s", (_, lang) => {
    // `//` divides here, and `#` starts a comment
    expect(tints("def half(n):\n    return n // 2  # 'down'", lang)).toMatchObject({ k: ["def", "return"], n: ["2"], c: ["# 'down'"] });
  });

  it("reads what C++ hands its preprocessor", () => {
    expect(tints("#include <vector>\nstd::sort(a, b);")).toMatchObject({ k: ["#include"], f: ["sort"] });
  });

  it("tells a character from a Rust lifetime, and from the marks in a long number", () => {
    expect(tints("fn f<'a>(x: &'a str) { g('\\'', 'b') }", "rust").s).toEqual(["'\\''", "'b'"]);
    expect(tints("int x = 1'000'000;", "cpp")).toEqual({ t: ["int"], n: ["1'000'000"] });
  });

  it("does not take a member for a keyword or a type of the same name", () => {
    expect(tints("cout << it.map << map;", "cpp").t).toEqual(["cout", "map"]);
  });

  it.each([
    ["a drawing", "1 -- 2 -- 3\n     |\n     4"],
    ["words", "do this for each of them"],
    ["what its writer calls plain", "if (x) return;", "plain"],
    ["a drawing called text", "1 -- 2\n|", "text"],
  ])("leaves %s plain", (_, text, lang?: string) => {
    expect(tinted(text, lang)).toEqual([{ t: text }]);
  });
});
