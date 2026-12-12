import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { HANDLE_RULE, KEPT_MS, PAUSE_MS, remember, useHandleCheck } from "@/lib/handles";

let asked: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  asked = vi.spyOn(api, "handle").mockImplementation(async (handle) => ({
    handle,
    available: handle !== "ann",
    reason: handle === "ann" ? "that handle is taken" : null,
  }));
});

const check = (handle: string, mine?: string) =>
  renderHook(({ h }) => useHandleCheck(h, mine), { initialProps: { h: handle } });

describe("the handle check", () => {
  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["a", "invalid"],
    ["a b", "invalid"],
    ["ends.", "invalid"],
    ["-starts", "invalid"],
    ["x".repeat(25), "invalid"],
    ["ünï", "invalid"],
  ])("does not ask about %j", async (handle, state) => {
    const { result } = check(handle);
    expect(result.current.state).toBe(state);
    await new Promise((r) => setTimeout(r, PAUSE_MS + 50));
    expect(asked).not.toHaveBeenCalled();
  });

  it("gives the API's own rule for one that does not fit", () => {
    expect(check("a b").result.current).toEqual({ state: "invalid", reason: HANDLE_RULE });
  });

  it.each(["ab", "a_b", "a.b-c", "x".repeat(24), "_x_"])("asks about %j, which fits", async (h) => {
    const { result } = check(h);
    expect(result.current.state).toBe("checking");
    await waitFor(() => expect(result.current.state).toBe("free"));
  });

  it("asks about the handle trimmed and lowercased", async () => {
    const { result } = check("  AnN ");
    await waitFor(() => expect(result.current.state).toBe("taken"));
    expect(asked).toHaveBeenCalledExactlyOnceWith("ann");
  });

  it("counts your own handle as yours, without asking", () => {
    const { result } = check("ANN", "ann");
    expect(result.current.state).toBe("yours");
    expect(asked).not.toHaveBeenCalled();
  });

  it("waits for typing to pause", async () => {
    vi.useFakeTimers();
    try {
      const { rerender } = check("b");
      for (const h of ["bo", "bob", "bobb", "bobby"]) {
        rerender({ h });
        act(() => vi.advanceTimersByTime(PAUSE_MS - 50));
      }
      expect(asked).not.toHaveBeenCalled();
      await act(async () => vi.advanceTimersByTime(50));
      expect(asked).toHaveBeenCalledExactlyOnceWith("bobby");
    } finally {
      vi.useRealTimers();
    }
  });

  it("two fields asking at once share one question", async () => {
    const a = check("shared");
    const b = check("shared");
    await waitFor(() => expect(a.result.current.state).toBe("free"));
    await waitFor(() => expect(b.result.current.state).toBe("free"));
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("believes an answer for a minute, then asks again", async () => {
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(1_000_000);
    remember({ handle: "kept", available: true, reason: null });
    expect(check("kept").result.current.state).toBe("free");
    now.mockReturnValue(1_000_000 + KEPT_MS + 1);
    const { result } = check("kept");
    expect(result.current.state).toBe("checking");
    await waitFor(() => expect(asked).toHaveBeenCalledWith("kept"));
  });

  it("keeps five hundred answers at most, the oldest going first", () => {
    for (let i = 0; i < 501; i++) remember({ handle: `h${i}`, available: true, reason: null });
    expect(check("h0").result.current.state).toBe("checking");
    expect(check("h500").result.current.state).toBe("free");
    expect(check("h1").result.current.state).toBe("free");
  });
});
