/** What each page does with what the API answers: something, nothing there, or no answer. */
import { isValidElement, Suspense } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import Blog from "@/app/blog/page";
import EditEntry from "@/app/blog/[code]/edit/page";
import NewEntry from "@/app/blog/new/page";
import Own from "@/app/profile/page";
import Person, { generateMetadata } from "@/app/profile/[handle]/page";
import SignIn from "@/app/signin/page";
import SignUp from "@/app/signup/page";
import Edu from "@/app/edu/[[...rest]]/page";
import Labs from "@/app/labs/[[...rest]]/page";
import { Labs as LabsApp } from "@/components/labs";
import Orgs from "@/app/orgs/[[...rest]]/page";
import Problemset from "@/app/problemset/page";
import ProblemPage, { generateMetadata as problemMeta } from "@/app/problemset/[code]/page";
import Inbox from "@/app/inbox/page";
import Messages from "@/app/inbox/messages/page";
import Thread, { generateMetadata as threadMeta } from "@/app/inbox/messages/[handle]/page";
import { AlertsView, ChatsView, ThreadView } from "@/components/Inbox";
import { UnderConstruction } from "@/components/UnderConstruction";
import { FeaturedFeed } from "@/components/FeaturedFeed";
import { PostEditor } from "@/components/PostEditor";
import { PostList } from "@/components/PostList";
import { ProblemTable } from "@/components/ProblemTable";
import { ProblemView } from "@/components/ProblemView";
import { PersonView, ProfileView } from "@/components/ProfileView";
import { SignInFirst } from "@/components/SignInFirst";
import { SignInForm, SignUpForm } from "@/components/SignForm";
import { Unreachable } from "@/components/Unreachable";
import { head, pageOf, post, profile } from "../things";

/** What the API has to say, by path; anything it was not told about does not answer. */
const api = vi.hoisted(() => ({ said: {} as Record<string, unknown>, asked: [] as string[] }));
vi.mock("@/lib/server", () => {
  const read = async (path: string) => {
    api.asked.push(path);
    return api.said[path.split("?")[0]];
  };
  return {
    read,
    readMe: () => read("/auth/me"),
    readWriting: (handle: string) => read(`/posts?author=${handle}`),
  };
});

beforeEach(() => {
  api.said = {};
  api.asked = [];
});

const given = <T,>(v: T) => Promise.resolve(v);
type Page = { type: unknown; props: Record<string, unknown> };
async function page(made: Promise<unknown>): Promise<Page> {
  const el = await made;
  if (!isValidElement(el)) throw new Error("not a page");
  return el as unknown as Page;
}
const asked = (path: string) => {
  const found = api.asked.find((a) => a.split("?")[0] === path);
  return Object.fromEntries(new URLSearchParams(found?.split("?")[1]));
};

describe("home", () => {
  const home = (q = {}) => page(Home({ searchParams: given(q) }));

  it("shows what is featured", async () => {
    const posts = pageOf([post()]);
    api.said["/posts"] = posts;
    expect(await home({ page: "2" })).toMatchObject({ type: FeaturedFeed, props: { posts } });
    expect(asked("/posts")).toMatchObject({ featured: "true", page: "2" });
  });

  it("says when nothing answered", async () => expect((await home()).type).toBe(Unreachable));
});

describe("the blog", () => {
  const blog = (q = {}) => page(Blog({ searchParams: given(q) }));

  it("asks for what the address says", async () => {
    api.said["/posts"] = pageOf([]);
    await blog({ author: "a.b-c", sort: "top", page: "3" });
    expect(asked("/posts")).toEqual({ per: "20", page: "3", author: "a.b-c", sort: "top" });
  });

  it("asks for none of what makes no sense", async () => {
    api.said["/posts"] = pageOf([]);
    await blog({ author: "../x&y", sort: "sideways", page: "-1" });
    expect(asked("/posts")).toEqual({ per: "20", page: "1" });
  });

  it("finds an entry the address opens, wherever it has moved to", async () => {
    const [here, far] = [post({ code: "AOJ-B030" }), post({ code: "AOJ-B002" })];
    api.said = { "/posts": pageOf([here]), "/posts/b002": far, "/posts/b999": null };
    const { type, props } = await blog({ read: ["b030", "b002", "b999", "b777", "nonsense", "../auth"] });
    expect(type).toBe(PostList);
    expect(props.linked).toEqual([far]);
    expect(api.asked).toHaveLength(4);
  });

  it("shows an entry once, however its number is written", async () => {
    const [here, far] = [post({ code: "AOJ-B030" }), post({ code: "AOJ-B002" })];
    api.said = { "/posts": pageOf([here]), "/posts/b002": far, "/posts/b2": far, "/posts/b30": here };
    expect((await blog({ read: ["b002", "b2", "b002", "b30"] })).props.linked).toEqual([far]);
  });

  it("sends whole only what the address opens", async () => {
    api.said["/posts"] = pageOf([post({ code: "AOJ-B030" }), post({ code: "AOJ-B029" })], { total: 9 });
    const { props } = await blog({ read: "b030" });
    expect(props.posts).toEqual({
      ...pageOf([]),
      items: [post({ code: "AOJ-B030" }), head({ code: "AOJ-B029" })],
      total: 9,
    });
  });

  it("does not go and look for any number of them", async () => {
    api.said["/posts"] = pageOf([]);
    await blog({ read: Array.from({ length: 50 }, (_, i) => `b${i + 1}`) });
    expect(api.asked).toHaveLength(6);
  });

  it("says when nothing answered", async () => {
    const { type } = await blog({ read: "b001" });
    expect(type).toBe(Unreachable);
  });
});

describe("a new entry", () => {
  it("is for members", async () => {
    expect((await page(NewEntry())).type).toBe(Unreachable);
    api.said["/auth/me"] = null;
    expect(await page(NewEntry())).toMatchObject({ type: SignInFirst, props: { next: "/blog/new" } });
    api.said["/auth/me"] = profile();
    expect(await page(NewEntry())).toMatchObject({ type: PostEditor, props: { handle: "ann" } });
  });
});

describe("editing an entry", () => {
  const edit = (code = "b029") => page(EditEntry({ params: given({ code }) }));
  const mine = post({ author: "ann" });

  it("is for its author", async () => {
    api.said = { "/auth/me": profile(), "/posts/b029": mine };
    expect(await edit()).toMatchObject({ type: PostEditor, props: { handle: "ann", entry: mine } });
    api.said["/posts/b029"] = post({ author: "bob" });
    await expect(edit()).rejects.toThrow("not found");
  });

  it("asks who you are first", async () => {
    api.said = { "/auth/me": null, "/posts/b029": mine };
    expect(await edit()).toMatchObject({ type: SignInFirst, props: { next: "/blog/b029/edit" } });
  });

  it("is not there when the entry is not", async () => {
    api.said = { "/auth/me": profile(), "/posts/b029": null };
    await expect(edit()).rejects.toThrow("not found");
  });

  it.each(["nonsense", "../auth/me", "b", "b1x", "B029", "%2e"])("does not ask about %s", async (code) => {
    await expect(edit(code)).rejects.toThrow("not found");
    expect(api.asked).toEqual([]);
  });

  it("says when either does not answer", async () => {
    api.said = { "/auth/me": profile() };
    expect((await edit()).type).toBe(Unreachable);
    api.said = { "/posts/b029": mine };
    expect((await edit()).type).toBe(Unreachable);
  });
});

describe("your own profile", () => {
  it("is for members", async () => {
    expect((await page(Own({ searchParams: given({}) }))).type).toBe(Unreachable);
    api.said = { "/auth/me": null };
    expect(await page(Own({ searchParams: given({}) }))).toMatchObject({ type: SignInFirst, props: { next: "/profile" } });
    api.said = { "/auth/me": profile() };
    expect((await page(Own({ searchParams: given({}) }))).type).toBe(ProfileView);
    api.said["/posts"] = pageOf([post({ author: "ann" })]);
    const { type, props } = await page(Own({ searchParams: given({ tab: "blog" }) }));
    expect(type).toBe(ProfileView);
    expect(props).toEqual({
      profile: profile(),
      writing: { ...pageOf([]), items: [head({ author: "ann" })], total: 1 },
    });
  });
});

describe("the inbox", () => {
  const alerts = { items: [], more: false };
  const chat = { peer: { handle: "bob" }, items: [], more: false };
  const thread = (handle: string) => page(Thread({ params: given({ handle }) }));

  it("is for members, every page of it", async () => {
    api.said = { "/auth/me": null };
    for (const made of [Inbox(), Messages(), Thread({ params: given({ handle: "bob" }) })])
      expect((await page(made)).type).toBe(SignInFirst);
    expect((await thread("bob")).props.next).toBe("/inbox/messages/bob");
  });

  it("shows your alerts, and your conversations", async () => {
    api.said = { "/auth/me": profile(), "/inbox": alerts, "/messages": [] };
    expect(await page(Inbox())).toMatchObject({ type: AlertsView, props: { page: alerts } });
    expect(await page(Messages())).toMatchObject({ type: ChatsView, props: { chats: [] } });
  });

  it("shows a conversation, asking for the handle and nothing more", async () => {
    api.said = { "/auth/me": profile(), "/messages/bob": chat };
    expect(await thread("bob")).toMatchObject({ type: ThreadView, props: { page: chat } });
    await thread("a%2Fb");
    expect(api.asked).toContain("/messages/a%2Fb");
  });

  it("has no conversation with yourself, whatever the case", async () => {
    api.said = { "/auth/me": profile() };
    await expect(thread("ANN")).rejects.toThrow("redirect /inbox/messages");
  });

  it("has no conversation with nobody", async () => {
    api.said = { "/auth/me": profile(), "/messages/nobody": null };
    await expect(thread("nobody")).rejects.toThrow("not found");
  });

  it("says when nothing answered", async () => {
    for (const made of [Inbox(), Messages(), Thread({ params: given({ handle: "bob" }) })])
      expect((await page(made)).type).toBe(Unreachable);
    api.said = { "/auth/me": profile() };
    for (const made of [Inbox(), Messages(), Thread({ params: given({ handle: "bob" }) })])
      expect((await page(made)).type).toBe(Unreachable);
  });

  it("names a conversation for who it is with", async () =>
    expect(await threadMeta({ params: given({ handle: "bob" }) })).toEqual({
      title: "Messages with bob — AncientOJ",
    }));
});

describe("somebody's profile", () => {
  const person = (handle: string) => page(Person({ params: given({ handle }), searchParams: given({}) }));
  const bob = profile({ username: "bob" });

  it("is there for anybody", async () => {
    for (const me of [null, profile()]) {
      api.said = { "/auth/me": me, "/profiles/bob": bob, "/posts": pageOf([]) };
      expect(await person("bob")).toMatchObject({ type: PersonView, props: { profile: bob } });
    }
  });

  it("is there even when who is asking is not known", async () => {
    api.said = { "/profiles/bob": bob, "/posts": pageOf([]) };
    expect((await person("bob")).type).toBe(PersonView);
  });

  it("goes to your own when it is you, whatever the case", async () => {
    api.said = { "/auth/me": profile(), "/profiles/ANN": profile(), "/posts": pageOf([]) };
    await expect(person("ANN")).rejects.toThrow("redirect /profile");
  });

  it("is not there for nobody", async () => {
    api.said = { "/auth/me": null, "/profiles/nobody": null };
    await expect(person("nobody")).rejects.toThrow("not found");
  });

  it("says when nothing answered", async () => {
    expect((await person("bob")).type).toBe(Unreachable);
    api.said = { "/profiles/bob": bob };
    expect((await person("bob")).type).toBe(PersonView);
  });

  it("asks about the handle and nothing more", async () => {
    await person("a%2Fb%3Fc");
    expect(api.asked).toContain("/profiles/a%2Fb%3Fc");
  });

  it("is named for them", async () =>
    expect(await generateMetadata({ params: given({ handle: "a%20b" }) })).toEqual({
      title: "a b — AncientOJ",
    }));
});

describe.each([
  ["signing in", SignIn, SignInForm],
  ["signing up", SignUp, SignUpForm],
])("%s", (_, Page, Form) => {
  const show = (next?: string) => page(Page({ searchParams: given({ next }) }));

  it("goes on to somewhere on this site", async () => {
    api.said["/auth/me"] = null;
    expect(await show("/blog?read=b029")).toMatchObject({ type: Form, props: { next: "/blog?read=b029" } });
    expect((await show("https://evil.test")).props.next).toBe("/");
    expect((await show("//evil.test")).props.next).toBe("/");
    expect((await show()).props.next).toBe("/");
  });

  it("is passed over by somebody already signed in", async () => {
    api.said["/auth/me"] = profile();
    await expect(show("/blog")).rejects.toThrow("redirect /blog");
    await expect(show("//evil.test")).rejects.toThrow("redirect /");
  });

  it("is there when nothing answered, to say so when it is sent", async () =>
    expect((await show()).type).toBe(Form));
});

describe("the problemset", () => {
  const problem = (code: string) => page(ProblemPage({ params: given({ code }) }));
  const sum = { code: "AOJ-P001", title: "Sum" };

  it("lists every problem", async () => {
    api.said["/problems"] = [sum];
    expect(await page(Problemset())).toMatchObject({ type: ProblemTable, props: { problems: [sum] } });
  });

  it("shows a problem, asking for the code and nothing more", async () => {
    api.said["/problems/p001"] = sum;
    expect(await problem("p001")).toMatchObject({ type: ProblemView, props: { problem: sum } });
    await problem("a/b?c");
    expect(api.asked).toContain("/problems/a%2Fb%3Fc");
  });

  it("has no problem that is not there", async () => {
    api.said["/problems/p999"] = null;
    await expect(problem("p999")).rejects.toThrow("not found");
  });

  it("says when nothing answered", async () => {
    expect((await page(Problemset())).type).toBe(Unreachable);
    expect((await problem("p001")).type).toBe(Unreachable);
  });

  it("names a problem for its title", async () => {
    api.said["/problems/p001"] = sum;
    expect(await problemMeta({ params: given({ code: "p001" }) })).toEqual({ title: "Sum — AncientOJ" });
  });
});

it.each([["Edu", Edu], ["Organisations", Orgs]])(
  "%s is under construction, and asks for nothing",
  (section, Page) => {
    expect(Page()).toMatchObject({ type: UnderConstruction, props: { section } });
    expect(api.asked).toEqual([]);
  },
);

it("Labs is the same page for everybody: who is signed in is read in the browser", () => {
  expect(Labs()).toMatchObject({ type: Suspense, props: { children: { type: LabsApp } } });
  expect(api.asked).toEqual([]);
});
