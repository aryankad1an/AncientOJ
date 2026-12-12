import { describe, expect, it, vi } from "vitest";
import { ApiError, api, commentPath, postPath, reason } from "@/lib/api";

const answer = (status: number, body?: unknown) => {
  const f = vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", f);
  return f as unknown as ReturnType<typeof vi.fn<typeof fetch>>;
};
const failure = (p: Promise<unknown>) =>
  p.then(
    () => expect.fail("it went through"),
    (e) => e as ApiError,
  );

describe("what is asked for", () => {
  const words = { title: "t", body: "b" };
  const form = { username: "a", firstName: "A", lastName: "", bio: "" };
  const signup = { handle: "h", firstName: "f", lastName: "l", password: "p" };

  it.each<[string, () => Promise<unknown>, string, string, unknown]>([
    ["me", () => api.me(), "GET", "/auth/me", undefined],
    ["signIn", () => api.signIn({ handle: "a", password: "p" }), "POST", "/auth/login", { handle: "a", password: "p" }],
    ["signUp", () => api.signUp(signup), "POST", "/auth/signup", signup],
    ["signOut", () => api.signOut(), "POST", "/auth/logout", undefined],
    ["handle", () => api.handle("ann"), "GET", "/auth/handles?handle=ann", undefined],
    // a handle that does not fit the rule is still sent whole, not as more of the address
    ["handle", () => api.handle("a&b=c/d"), "GET", "/auth/handles?handle=a%26b%3Dc%2Fd", undefined],
    [
      "changePassword",
      () => api.changePassword({ current: "o", new: "n" }),
      "PUT",
      "/auth/password",
      { current: "o", new: "n" },
    ],
    ["saveProfile", () => api.saveProfile(form), "PATCH", "/profile", form],
    ["dropAvatar", () => api.dropAvatar(), "DELETE", "/profile/avatar", undefined],
    ["publish", () => api.publish(words), "POST", "/posts", words],
    ["savePost", () => api.savePost("AOJ-B1", words), "PATCH", "/posts/AOJ-B1", words],
    ["deletePost", () => api.deletePost("AOJ-B1"), "DELETE", "/posts/AOJ-B1", undefined],
    ["thread", () => api.thread("AOJ-B1"), "GET", "/posts/AOJ-B1/comments", undefined],
    ["comment", () => api.comment("AOJ-B1", "hi"), "POST", "/posts/AOJ-B1/comments", { body: "hi" }],
    ["reply", () => api.comment("AOJ-B1", "hi", "7"), "POST", "/posts/AOJ-B1/comments", { body: "hi", parent: "7" }],
    ["saveComment", () => api.saveComment("7", "hi"), "PATCH", "/comments/7", { body: "hi" }],
    ["deleteComment", () => api.deleteComment("7"), "DELETE", "/comments/7", undefined],
    ["vote", () => api.vote(postPath("AOJ-B1"), -1), "PUT", "/posts/AOJ-B1/vote", { value: -1 }],
    ["unvote", () => api.vote(commentPath("7"), 0), "PUT", "/comments/7/vote", { value: 0 }],
  ])("%s", async (_, call, method, path, body) => {
    const f = answer(200, {});
    await call();
    const [url, init] = f.mock.calls[0];
    expect([url, init?.method]).toEqual([`/api${path}`, method]);
    expect(init?.body === undefined ? undefined : JSON.parse(init.body as string)).toEqual(body);
    expect(init?.headers).toEqual(body && { "content-type": "application/json" });
  });

  it("sends a picture as it is", async () => {
    const f = answer(200, {});
    const file = new File(["x"], "a.png", { type: "image/png" });
    await api.setAvatar(file);
    const [url, init] = f.mock.calls[0];
    expect([url, init?.method, init?.body]).toEqual(["/api/profile/avatar", "PUT", file]);
    expect(init?.headers).toBeUndefined();
  });
});

describe("what comes back", () => {
  it("is the answer", async () => {
    answer(200, { up: 1, down: 0, vote: 1 });
    expect(await api.vote("/posts/x", 1)).toEqual({ up: 1, down: 0, vote: 1 });
  });

  it("is null for nobody", async () => {
    answer(200, null);
    expect(await api.me()).toBeNull();
  });

  it("is nothing for a 204", async () => {
    answer(204);
    expect(await api.deletePost("AOJ-B1")).toBeUndefined();
  });

  it("is the API's own reason when it refuses", async () => {
    answer(409, { detail: "that handle is taken" });
    const e = await failure(api.me());
    expect(e).toBeInstanceOf(ApiError);
    expect([e.status, e.message]).toEqual([409, "that handle is taken"]);
  });

  it.each([{ detail: [{ msg: "raw" }] }, { error: "x" }, null, "text", {}])(
    "is a plain sentence when the reason is %j",
    async (body) => {
      answer(500, body);
      expect((await failure(api.me())).message).toBe("could not reach the server; try again");
    },
  );

  it("is a plain sentence for an error page that is not JSON", async () => {
    vi.stubGlobal("fetch", async () => new Response("Internal Server Error", { status: 500 }));
    const e = await failure(api.me());
    expect([e.status, e.message]).toEqual([500, "could not reach the server; try again"]);
  });

  it("is status 0 when nothing answers", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect((await failure(api.me())).status).toBe(0);
  });
});

it("never shows somebody a raw error", () => {
  expect(reason(new ApiError(400, "said"))).toBe("said");
  expect(reason(new TypeError("x is not a function"))).toBe("something went wrong; try again");
  expect(reason(undefined)).toBe("something went wrong; try again");
});
