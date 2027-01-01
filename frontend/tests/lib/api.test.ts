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

  const code = "AOJ-B1";
  const id = "7";
  const credentials = { handle: "a", password: "p" };
  const password = { current: "o", new: "n" };

  it.each<[string, () => Promise<unknown>, unknown]>([
    ["me", () => api.me(), {}],
    ["signIn", () => api.signIn(credentials), { input: credentials }],
    ["signUp", () => api.signUp(signup), { input: signup }],
    ["signOut", () => api.signOut(), {}],
    ["handleCheck", () => api.handle("ann"), { handle: "ann" }],
    ["handleCheck", () => api.handle("a&b=c/d"), { handle: "a&b=c/d" }],
    ["changePassword", () => api.changePassword(password), { input: password }],
    ["saveProfile", () => api.saveProfile(form), { input: form }],
    ["dropAvatar", () => api.dropAvatar(), {}],
    ["setAvatar", () => api.setAvatar(new File(["x"], "a.png", { type: "image/png" })), { data: "eA==" }],
    ["publishPost", () => api.publish(words), { input: words }],
    ["editPost", () => api.savePost(code, words), { code, input: words }],
    ["deletePost", () => api.deletePost(code), { code }],
    ["commentPage", () => api.thread(code), { code, per: 20 }],
    ["addComment", () => api.comment(code, "hi"), { code, body: "hi" }],
    ["addComment", () => api.comment(code, "hi", id), { code, body: "hi", parent: id }],
    ["editComment", () => api.saveComment(id, "hi"), { id, body: "hi" }],
    ["deleteComment", () => api.deleteComment(id), { id }],
    ["votePost", () => api.vote(postPath(code), -1), { code, value: -1 }],
    ["voteComment", () => api.vote(commentPath(id), 0), { id, value: 0 }],
  ])("%s", async (operationName, call, variables) => {
    const f = answer(200, { data: { [operationName]: operationName === "commentPage" ? { items: [], total: 0, next: null } : {} } });
    await call();
    const [url, init] = f.mock.calls[0];
    expect([url, init?.method]).toEqual(["/api/graphql", "POST"]);
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ operationName, variables });
    expect(body.query).toContain(" " + operationName);
    expect(body.query).not.toContain("a&b=c/d");
    expect(init?.headers).toEqual({ "content-type": "application/json" });
  });
});

it("asks a browser to outlive the page only for what it agrees to carry", async () => {
  const kept = async (body: string) => {
    const f = answer(200, { data: { saveDraft: {} } });
    await api.saveDraft({ title: "t", body }, true);
    return f.mock.calls[0][1]?.keepalive;
  };
  expect(await kept("short")).toBe(true);
  // counted in bytes: these are two each
  expect(await kept("é".repeat(40_000))).toBeUndefined();
});

describe("what comes back", () => {
  it("is a failure once the answer has taken too long", async () => {
    const stop = new AbortController();
    const wait = vi.spyOn(AbortSignal, "timeout").mockReturnValue(stop.signal);
    vi.stubGlobal("fetch", (_: string, init: RequestInit) => new Promise((_, no) =>
      init.signal!.addEventListener("abort", () => no(init.signal!.reason))));
    const asked = failure(api.me());
    stop.abort(new DOMException("timed out", "TimeoutError"));
    expect(await asked).toMatchObject({ status: 0, message: "the server took too long to answer; try again" });
    expect(wait.mock.calls[0][0]).toBeLessThanOrEqual(30_000);
  });

  it("is the answer", async () => {
    answer(200, { data: { votePost: { up: 1, down: 0, vote: 1 } } });
    expect(await api.vote("/posts/x", 1)).toEqual({ up: 1, down: 0, vote: 1 });
  });

  it("is nothing for a successful command", async () => {
    answer(200, { data: { deletePost: true } });
    expect(await api.deletePost("AOJ-B1")).toBeUndefined();
  });

  it("uses the GraphQL error even on HTTP 200", async () => {
    answer(200, { data: null, errors: [{ message: "sign in", extensions: { status: 401 } }] });
    expect(await failure(api.me())).toMatchObject({ status: 401, message: "sign in" });
  });

  it("is the API's own reason when it refuses", async () => {
    answer(409, { detail: "that handle is taken" });
    const e = await failure(api.me());
    expect(e).toBeInstanceOf(ApiError);
    expect([e.status, e.message]).toEqual([409, "that handle is taken"]);
  });

  it.each([{ detail: [{ msg: "raw" }] }, null, "text"])(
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
