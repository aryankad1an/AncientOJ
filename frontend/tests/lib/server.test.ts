import { beforeEach, describe, expect, it, vi } from "vitest";
import { read, readViewer, readWriting, refusal } from "@/lib/server";

const jar = vi.hoisted(() => ({ session: undefined as string | undefined, address: undefined as string | undefined }));
// kept for as long as one page is made, which only the server's build of React does
vi.mock("react", async original => ({
  ...await original<object>(),
  cache: <T,>(make: () => T) => { let kept: T | undefined; return () => kept ??= make(); },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "aoj_session" && jar.session ? { name, value: jar.session } : undefined),
  }),
  headers: async () => new Headers(jar.address ? { "x-forwarded-for": jar.address, "user-agent": "browser" } : {}),
}));

let asked: [string, RequestInit][];
const answer = (make: () => Response) => {
  asked = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push([url, init]);
    return make();
  });
};

beforeEach(() => {
  jar.session = jar.address = undefined;
});

describe("read", () => {
  it("asks the API, never a cache, as nobody", async () => {
    answer(() => Response.json({ data: { posts: { a: 1 } } }));
    expect(await read("posts", { per: 2 })).toEqual({ a: 1 });
    expect(asked[0][0]).toBe("http://127.0.0.1:8000/graphql");
    expect(asked[0][1]).toMatchObject({
      cache: "no-store",
      method: "POST",
      headers: { "content-type": "application/json" },
    });
  });

  it("asks as whoever wants the page, and passes on that cookie and their address alone", async () => {
    jar.session = "token";
    jar.address = "1.1.1.1";
    answer(() => Response.json({ data: { me: null, posts: {} } }));
    await read("me", {});
    expect(asked[0][1].headers).toEqual({ "content-type": "application/json", cookie: "aoj_session=token", "x-forwarded-for": "1.1.1.1" });
  });

  it("tells nothing there from nothing answering", async () => {
    answer(() => Response.json({ errors: [{ message: "no such entry", extensions: { status: 404 } }] }));
    expect(await read("post", { code: "x" })).toBeNull();
    for (const status of [400, 422, 500, 503]) {
      answer(() => new Response("", { status }));
      expect(await read("post", { code: "x" })).toBeUndefined();
    }
    answer(() => {
      throw new TypeError("fetch failed");
    });
    expect(await read("post", { code: "x" })).toBeUndefined();
    answer(() => new Response("<html>"));
    expect(await read("post", { code: "x" })).toBeUndefined();
  });
});

it("keeps why a page was turned away for asking too much, for the page to say", async () => {
  expect(refusal()).toBeUndefined();
  answer(() => Response.json({ errors: [{ message: "wait a minute", extensions: { status: 429 } }] }));
  expect(await read("post", { code: "x" })).toBeUndefined();
  expect(refusal()).toBe("wait a minute");
});

it("reads whoever is signed in", async () => {
  answer(() => Response.json({ data: { viewer: null } }));
  expect(await readViewer()).toBeNull();
  expect(JSON.parse(String(asked[0][1].body))).toMatchObject({ operationName: "viewer" });
});

it("reads somebody's latest entries", async () => {
  answer(() => Response.json({ data: { me: null, posts: {} } }));
  await readWriting("a&per=99");
  expect(JSON.parse(String(asked[0][1].body))).toMatchObject({
    operationName: "posts",
    variables: { author: "a&per=99", per: 10, preview: true },
  });
});

it.each(["alerts", "chats"] as const)("uses the %s query itself to detect a signed-out reader", async (name) => {
  answer(() => Response.json({ errors: [{ message: "sign in first", extensions: { status: 401 } }] }));
  expect(await read(name, {})).toBeNull();
  expect(asked).toHaveLength(1);
  answer(() => new Response(null, { status: 503 }));
  expect(await read(name, {})).toBeUndefined();
});
