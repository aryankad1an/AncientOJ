import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { later, profile } from "../things";

/* the module remembers who is signed in, so each test has one of its own */
async function fresh() {
  vi.resetModules();
  const { api, ApiError } = await import("@/lib/api");
  const session = await import("@/lib/session");
  const { visit } = await import("../navigation");
  return { api, ApiError, visit, ...session };
}

let s: Awaited<ReturnType<typeof fresh>>;
beforeEach(async () => {
  s = await fresh();
});

describe("useMe", () => {
  it("does not know until the API says, and asks once", async () => {
    const asking = later<ReturnType<typeof profile> | null>();
    const me = vi.spyOn(s.api, "me").mockReturnValue(asking.promise);
    const a = renderHook(() => s.useMe());
    const b = renderHook(() => s.useMe());
    expect(a.result.current).toBeUndefined();
    await act(async () => asking.answer(profile()));
    expect([a.result.current?.username, b.result.current?.username]).toEqual(["ann", "ann"]);
    expect(me).toHaveBeenCalledTimes(1);
  });

  it("does not ask what a sign-in has told it already", () => {
    const me = vi.spyOn(s.api, "me").mockResolvedValue(null);
    s.setMe(profile());
    expect(renderHook(() => s.useMe()).result.current?.username).toBe("ann");
    expect(me).not.toHaveBeenCalled();
  });

  it("is null for nobody", async () => {
    vi.spyOn(s.api, "me").mockResolvedValue(null);
    const { result } = renderHook(() => s.useMe());
    await waitFor(() => expect(result.current).toBeNull());
  });

  it("believes a sign-in over an answer that set off before it", async () => {
    const asking = later<null>();
    vi.spyOn(s.api, "me").mockReturnValue(asking.promise);
    const { result } = renderHook(() => s.useMe());
    act(() => s.setMe(profile()));
    await act(async () => asking.answer(null));
    expect(result.current?.username).toBe("ann");
  });

  it("asks again by itself once there is a connection", async () => {
    vi.spyOn(s.api, "me").mockRejectedValueOnce(new Error("down")).mockResolvedValue(profile());
    const { result } = renderHook(() => s.useMe());
    await act(async () => {});
    expect(result.current).toBeUndefined();
    act(() => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(result.current?.username).toBe("ann"));
  });

  it("is not signed out by a failure, and asks again", async () => {
    const me = vi.spyOn(s.api, "me").mockRejectedValueOnce(new Error("down"));
    const { result } = renderHook(() => s.useMe());
    await act(async () => {});
    expect(result.current).toBeUndefined();
    me.mockResolvedValue(profile());
    renderHook(() => s.useMe());
    await waitFor(() => expect(result.current?.username).toBe("ann"));
  });
});

describe("refreshSession", () => {
  it("notices that another tab signed out, or in as somebody else", async () => {
    s.setMe(profile());
    const { result } = renderHook(() => s.useMe());
    const me = vi.spyOn(s.api, "me").mockResolvedValue(profile({ username: "bob" }));
    await act(s.refreshSession);
    expect(result.current?.username).toBe("bob");
    me.mockResolvedValue(null);
    await act(s.refreshSession);
    expect(result.current).toBeNull();
  });

  it("keeps the member when it fails, and whoever signed in while it was on its way", async () => {
    s.setMe(profile());
    const { result } = renderHook(() => s.useMe());
    const me = vi.spyOn(s.api, "me").mockRejectedValueOnce(new Error("down"));
    await act(s.refreshSession);
    expect(result.current?.username).toBe("ann");
    const asking = later<null>();
    me.mockReturnValue(asking.promise);
    const refreshing = s.refreshSession();
    act(() => s.setMe(profile({ username: "bob" })));
    await act(async () => {
      asking.answer(null);
      await refreshing;
    });
    expect(result.current?.username).toBe("bob");
  });
});

describe("useGate", () => {
  it("lets a member through", () => {
    s.setMe(profile());
    const { result } = renderHook(() => s.useGate());
    expect(result.current.gate()).toBe(true);
    expect(window.location.pathname).toBe("/");
  });

  it("sends anybody else to sign in, and back", () => {
    s.setMe(null);
    s.visit("/blog?read=b029");
    const { result } = renderHook(() => s.useGate());
    let through = true;
    act(() => {
      through = result.current.gate();
    });
    expect(through).toBe(false);
    expect(window.location.pathname + window.location.search).toBe(
      "/signin?next=%2Fblog%3Fread%3Db029",
    );
  });

  it("lets somebody through while it does not know yet; the API will say", () => {
    vi.spyOn(s.api, "me").mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => s.useGate());
    expect(result.current.gate()).toBe(true);
  });
});

describe("useSend", () => {
  beforeEach(() => s.setMe(profile()));

  it("is busy until the work is done", async () => {
    const work = later<void>();
    const { result } = renderHook(() => s.useSend());
    act(() => void result.current.send(() => work.promise));
    expect(result.current.busy).toBe(true);
    await act(async () => work.answer());
    expect([result.current.busy, result.current.error]).toEqual([false, null]);
  });

  it("does not send twice, even within one render", async () => {
    const work = vi.fn(() => new Promise<void>(() => {}));
    const { result } = renderHook(() => s.useSend());
    act(() => {
      void result.current.send(work);
      void result.current.send(work);
    });
    act(() => void result.current.send(work));
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("says what went wrong, then forgets it on the next try", async () => {
    const { result } = renderHook(() => s.useSend());
    await act(() =>
      result.current.send(async () => {
        throw new s.ApiError(409, "that handle is taken");
      }),
    );
    expect([result.current.busy, result.current.error]).toEqual([false, "that handle is taken"]);
    await act(() => result.current.send(async () => {}));
    expect(result.current.error).toBeNull();
  });

  const refused = async () => {
    throw new s.ApiError(401, "sign in first");
  };

  it("goes to sign in when the session has run out", async () => {
    const { result } = renderHook(() => [s.useSend(), s.useMe()] as const);
    await act(() => result.current[0].send(refused));
    expect(window.location.pathname).toBe("/signin");
    expect(result.current[0].error).toBeNull();
    expect(result.current[1]).toBeNull();
  });

  it("stays where it is when it is the sign-in form", async () => {
    const { result } = renderHook(() => s.useSend(true));
    await act(() => result.current.send(refused));
    expect(window.location.pathname).toBe("/");
    expect(result.current.error).toBe("sign in first");
  });
});
