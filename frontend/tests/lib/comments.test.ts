import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useCommentBox, useCommentDraft, withComment, without } from "@/lib/comments";
import { countComments } from "@/lib/content";
import { comment } from "../things";

/** 1 (2 (3), 4), 5 */
const tree = () => [
  comment({
    id: "1",
    replies: [comment({ id: "2", replies: [comment({ id: "3" })] }), comment({ id: "4" })],
  }),
  comment({ id: "5" }),
];
type Ids = [string, Ids[]];
const ids = (list: ReturnType<typeof tree>): Ids[] => list.map((c) => [c.id, ids(c.replies)]);

describe("withComment", () => {
  it.each(["1", "2", "3", "4", "5"])("changes %s and nothing else", (id) => {
    const before = tree();
    const after = withComment(before, id, (c) => ({ ...c, body: "new" }));
    const bodies = (l: typeof after): string[] => l.flatMap((c) => [`${c.id}:${c.body}`, ...bodies(c.replies)]);
    expect(bodies(after).filter((b) => b.endsWith(":new"))).toEqual([`${id}:new`]);
    expect(ids(after)).toEqual(ids(before));
    expect(before).toEqual(tree());
  });

  it("leaves a thread without that comment alone", () =>
    expect(withComment(tree(), "9", (c) => ({ ...c, body: "new" }))).toEqual(tree()));
});

describe("without", () => {
  it("takes out a comment nothing answers", () =>
    expect(ids(without(tree(), "4"))).toEqual([["1", [["2", [["3", []]]]]], ["5", []]]));

  it("leaves a gap where something does", () => {
    const after = without(tree(), "1");
    expect(ids(after)).toEqual(ids(tree()));
    expect(after[0]).toMatchObject({ deleted: true, author: null, body: "" });
  });

  it("closes a gap once nothing is under it", () => {
    let list = without(tree(), "2");
    list = without(list, "3");
    expect(ids(list)).toEqual([["1", [["4", []]]], ["5", []]]);
  });

  it("leaves nothing of a thread that is all gone", () => {
    let list = tree();
    for (const id of ["1", "2", "5", "4", "3"]) list = without(list, id);
    expect(list).toEqual([]);
  });

  it("does not change the list it was given", () => {
    const before = tree();
    without(before, "1");
    expect(before).toEqual(tree());
  });
});

it("counts every comment but the gaps", () => {
  expect(countComments(tree())).toBe(5);
  expect(countComments(without(tree(), "1"))).toBe(4);
  expect(countComments([])).toBe(0);
});

describe("useCommentBox", () => {
  it("keeps one box open at a time", () => {
    const a = renderHook(() => useCommentBox("a"));
    const b = renderHook(() => useCommentBox("b"));
    act(() => a.result.current.set(true));
    expect([a.result.current.open, b.result.current.open]).toEqual([true, false]);
    act(() => b.result.current.set(true));
    expect([a.result.current.open, b.result.current.open]).toEqual([false, true]);
    // closing one that is already closed leaves the other alone
    act(() => a.result.current.set(false));
    expect(b.result.current.open).toBe(true);
    act(() => b.result.current.set(false));
    expect(b.result.current.open).toBe(false);
  });

  it("does not leave a box open behind it", () => {
    const first = renderHook(() => useCommentBox("gone"));
    act(() => first.result.current.set(true));
    first.unmount();
    expect(renderHook(() => useCommentBox("gone")).result.current.open).toBe(false);
  });
});

it("keeps what is typed in each box apart", () => {
  const a = renderHook(() => useCommentDraft("draft:a"));
  const b = renderHook(() => useCommentDraft("draft:b"));
  act(() => a.result.current.set("for a"));
  expect([a.result.current.text, b.result.current.text]).toEqual(["for a", ""]);
  expect(localStorage.getItem("draft:a")).toContain("for a");
  act(() => a.result.current.clear());
  expect(a.result.current.text).toBe("");
  expect(localStorage.getItem("draft:a")).toBeNull();
});
