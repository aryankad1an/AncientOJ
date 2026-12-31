import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCommentDraft } from "@/lib/comments";
import { readStored, useDraft, writeStored } from "@/lib/drafts";
import { hasDraft } from "@/lib/posts";
import { renameDrafts } from "@/lib/projects/drafts";
import { setMe, signedOut } from "@/lib/session";
import { useSolutionDraft } from "@/lib/solution";
import { profile } from "../things";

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

  it.each(["{", "null", "7"])("survives %j in storage", (raw) => {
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

describe("whose drafts are", () => {
  const signIn = (username: string) => act(() => setMe(profile({ username })));
  const signOut = () => act(signedOut);
  /** the code of a problem, as whoever is here now finds it */
  const code = () => renderHook(() => useSolutionDraft("p001"));
  const comment = () => renderHook(() => useCommentDraft("comment:b001"));
  let template: string;
  beforeEach(() => {
    const { result, unmount } = code();
    template = result.current.source;
    unmount();
  });

  it("the account's: nobody who signs in after it finds them, and they are there when it is back", () => {
    signIn("ann");
    const solving = code();
    const writing = comment();
    act(() => solving.result.current.chooseLanguage("python3"));
    // still waiting to be written when she signs out
    act(() => solving.result.current.setSource("print('ann')"));
    act(() => writing.result.current.set("by ann"));
    signOut();
    expect(writing.result.current.text).toBe("");
    solving.unmount();
    const seen = () => [code().result.current.source, comment().result.current.text];
    expect(seen()).toEqual([template, ""]);
    signIn("bob");
    expect(seen()).toEqual([template, ""]);
    signOut();
    signIn("ann");
    expect(seen()).toEqual(["print('ann')", "by ann"]);
  });

  it("a visitor's go with whoever they sign in as, but an emptied one replaces nothing", () => {
    signIn("ann");
    const box = comment();
    act(() => box.result.current.set("kept"));
    signOut();
    const visiting = code();
    act(() => visiting.result.current.setSource("int visitor;"));
    act(() => box.result.current.set("x"));
    act(() => box.result.current.set(""));
    signIn("ann");
    expect(visiting.result.current.source).toBe("int visitor;");
    expect(box.result.current.text).toBe("kept");
    signOut();
    expect(visiting.result.current.source).toBe(template);
  });

  it("stay on the screen when the session runs out, and before the API says who it is", () => {
    signIn("ann");
    const solving = code();
    act(() => solving.result.current.setSource("int ann;"));
    act(() => setMe(null));
    expect(solving.result.current.source).toBe("int ann;");
    act(() => setMe(undefined));
    expect(code().result.current.source).toBe("int ann;");
    signIn("bob");
    expect(code().result.current.source).toBe(template);
  });

  it("follow an account to its new handle", () => {
    signIn("ann");
    const solving = code();
    act(() => solving.result.current.setSource("int ann;"));
    solving.unmount();
    renameDrafts("ann", "anna");
    signIn("anna");
    expect(code().result.current.source).toBe("int ann;");
  });
});
