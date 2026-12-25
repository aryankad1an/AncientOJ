import { act, renderHook } from "@testing-library/react";
import { startTransition } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { useUrlState } from "@/lib/urlstate";
import { router, visit } from "../navigation";

const here = () => window.location.pathname + window.location.search;

describe("useUrlState", () => {
  beforeEach(() => visit("/blog?author=ann&read=b1&read=b2"));
  const state = () => renderHook(() => useUrlState()).result;

  it("says what was asked for while the page for it is on its way", async () => {
    let arrive = () => {};
    router.replace.mockImplementationOnce((href) =>
      startTransition(async () => {
        await new Promise<void>((done) => (arrive = done));
        visit(href);
      }),
    );
    const got = state();
    act(() => got.current.set({ author: "bob" }));
    expect([got.current.get("author"), here()]).toEqual(["bob", "/blog?author=ann&read=b1&read=b2"]);
    await act(async () => arrive());
    expect([got.current.get("author"), here()]).toEqual(["bob", "/blog?author=bob&read=b1&read=b2"]);
  });

  it("reads the address", () => {
    const { current } = state();
    expect([current.get("author"), current.get("x"), current.get("x", "y")]).toEqual(["ann", "", "y"]);
    expect([current.all("read"), current.all("x")]).toEqual([["b1", "b2"], []]);
  });

  it("changes some keys and leaves the rest", () => {
    const s = state();
    act(() => s.current.set({ author: "bob", sort: "top", read: null }));
    expect(here()).toBe("/blog?author=bob&sort=top");
    expect(s.current.get("author")).toBe("bob");
    act(() => s.current.set({ author: "", sort: null }));
    expect(here()).toBe("/blog");
  });

  it("escapes what it writes", () => {
    const s = state();
    act(() => s.current.set({ author: "a&b=c", read: null }));
    expect(s.current.get("author")).toBe("a&b=c");
  });

  it("sets a repeated key", () => {
    const s = state();
    act(() => s.current.setAll("read", ["b3"]));
    expect(here()).toBe("/blog?author=ann&read=b3");
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("asks the server nothing when it is shallow", () => {
    const s = state();
    act(() => s.current.setAll("read", [], true));
    expect(here()).toBe("/blog?author=ann");
    expect(router.replace).not.toHaveBeenCalled();
    expect(s.current.all("read")).toEqual([]);
  });

  it("drops everything at once", () => {
    const s = state();
    act(() => s.current.clear());
    expect(here()).toBe("/blog");
  });
});
