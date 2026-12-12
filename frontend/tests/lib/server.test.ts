import { beforeEach, describe, expect, it, vi } from "vitest";
import { read, readMe, readWriting } from "@/lib/server";

const jar = vi.hoisted(() => ({ session: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "aoj_session" && jar.session ? { name, value: jar.session } : undefined,
  }),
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
  jar.session = undefined;
});

describe("read", () => {
  it("asks the API, never a cache, as nobody", async () => {
    answer(() => Response.json({ a: 1 }));
    expect(await read("/posts?per=2")).toEqual({ a: 1 });
    expect(asked[0][0]).toBe("http://127.0.0.1:8000/posts?per=2");
    expect(asked[0][1]).toEqual({ cache: "no-store", headers: {} });
  });

  it("asks as whoever wants the page, and passes on that cookie alone", async () => {
    jar.session = "token";
    answer(() => Response.json({}));
    await read("/auth/me");
    expect(asked[0][1].headers).toEqual({ cookie: "aoj_session=token" });
  });

  it("tells nothing there from nothing answering", async () => {
    answer(() => Response.json({ detail: "no such entry" }, { status: 404 }));
    expect(await read("/x")).toBeNull();
    for (const status of [400, 422, 500, 503]) {
      answer(() => new Response("", { status }));
      expect(await read("/x")).toBeUndefined();
    }
    answer(() => {
      throw new TypeError("fetch failed");
    });
    expect(await read("/x")).toBeUndefined();
    answer(() => new Response("<html>"));
    expect(await read("/x")).toBeUndefined();
  });
});

it("reads whoever is signed in", async () => {
  answer(() => Response.json(null));
  expect(await readMe()).toBeNull();
  expect(asked[0][0]).toMatch(/\/auth\/me$/);
});

it("reads somebody's latest entries", async () => {
  answer(() => Response.json({}));
  await readWriting("a&per=99");
  expect(asked[0][0]).toMatch(/\/posts\?author=a%26per%3D99&per=10$/);
});
