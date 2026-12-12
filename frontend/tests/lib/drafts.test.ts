import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { readStored, useDraft, writeStored } from "@/lib/drafts";
import { hasDraft } from "@/lib/posts";

const EMPTY = { title: "", body: "" };
let n = 0;
const key = () => `test:${n++}`;

describe("useDraft", () => {
  it("starts empty and keeps what is typed", () => {
    const k = key();
    const { result } = renderHook(() => useDraft(k, EMPTY));
    expect(result.current.value).toEqual(EMPTY);
    act(() => result.current.patch({ title: "T" }));
    act(() => result.current.patch({ body: "B" }));
    expect(result.current.value).toEqual({ title: "T", body: "B" });
    expect(JSON.parse(localStorage.getItem(k)!)).toEqual({ title: "T", body: "B" });
  });

  it("comes back after a reload", () => {
    const k = key();
    localStorage.setItem(k, JSON.stringify({ title: "kept" }));
    const { result } = renderHook(() => useDraft(k, EMPTY));
    expect(result.current.value).toEqual({ title: "kept", body: "" });
  });

  it.each(["{", "null", '"text"', "7", ""])("survives %j in storage", (raw) => {
    const k = key();
    localStorage.setItem(k, raw);
    const { result } = renderHook(() => useDraft(k, EMPTY));
    expect(result.current.value).toMatchObject(EMPTY);
  });

  it("is forgotten when it is reset", () => {
    const k = key();
    const { result } = renderHook(() => useDraft(k, EMPTY));
    act(() => result.current.patch({ title: "T" }));
    act(() => result.current.reset());
    expect(result.current.value).toEqual(EMPTY);
    expect(localStorage.getItem(k)).toBeNull();
  });

  it("is the same wherever it is shown", () => {
    const k = key();
    const a = renderHook(() => useDraft(k, EMPTY));
    const b = renderHook(() => useDraft(k, EMPTY));
    act(() => a.result.current.patch({ title: "T" }));
    expect(b.result.current.value.title).toBe("T");
  });

  it("still works where storage is refused", () => {
    const k = key();
    const no = () => {
      throw new DOMException("no", "QuotaExceededError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(no);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(no);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(no);
    expect([readStored(k), writeStored(k, "x")]).toEqual([null, false]);
    const { result } = renderHook(() => useDraft(k, EMPTY));
    act(() => result.current.patch({ title: "T" }));
    expect(result.current.value.title).toBe("T");
    act(() => result.current.reset());
    expect(result.current.value).toEqual(EMPTY);
  });
});

it("knows a draft from white space", () => {
  expect(hasDraft(EMPTY)).toBe(false);
  expect(hasDraft({ title: "  ", body: "\n" })).toBe(false);
  expect(hasDraft({ title: "", body: "x" })).toBe(true);
  expect(hasDraft({ title: "x", body: "" })).toBe(true);
});
