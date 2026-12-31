import { describe, expect, it } from "vitest";
import { queryAll, queryOne, queryPage, safeNext, signInHref, signUpHref } from "@/lib/nav";

describe("safeNext", () => {
  it.each(["/", "/blog?read=b029", "/blog/b029/edit", "/signs"])(
    "goes on to %s",
    (next) => expect(safeNext(next)).toBe(next),
  );

  it.each([
    undefined,
    "",
    "blog",
    "//evil.example",
    "/\\evil.example",
    "\\/evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "/blog\\..",
    "/ /evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    // round and round
    "/signin",
    "/signin?next=/blog",
    "/signup",
    // a link that is over by then
    "/reset",
  ])("goes home instead of to %j", (next) => expect(safeNext(next)).toBe("/"));
});

it("carries the way back through a sign-in link", () => {
  const next = "/blog?read=b029&sort=top";
  for (const [href, path] of [
    [signInHref(next), "/signin"],
    [signUpHref(next), "/signup"],
  ]) {
    const url = new URL(href, "http://x");
    expect(url.pathname).toBe(path);
    expect(url.searchParams.get("next")).toBe(next);
  }
});

describe("queries", () => {
  it("reads a key that is absent, given once, or repeated", () => {
    const q = { one: "a", many: ["b", "c"], none: undefined };
    expect([queryAll(q, "one"), queryAll(q, "many"), queryAll(q, "none"), queryAll(q, "x")]).toEqual(
      [["a"], ["b", "c"], [], []],
    );
    expect([queryOne(q, "one"), queryOne(q, "many"), queryOne(q, "x")]).toEqual(["a", "b", ""]);
  });

  it.each([
    ["3", 3],
    ["99999", 99999],
    [["2", "9"], 2],
    [undefined, 1],
    ["0", 1],
    ["-1", 1],
    ["1.5", 1],
    ["1e3", 1],
    ["abc", 1],
    ["999999", 1],
  ])("page %j is %i", (page, n) => expect(queryPage({ page })).toBe(n));
});
