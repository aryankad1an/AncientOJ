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
const api = vi.hoisted(() => ({ said: {} as Record<string, unknown>, asked: [] as string[], vars: {} as Record<string, unknown> }));
vi.mock("@/lib/server", () => {
  const read = async (name: string, variables: Record<string, unknown> = {}) => {
    const key = [name, variables.code ?? variables.handle].filter(Boolean).join(":");
    api.asked.push(key);
    api.vars[name] = variables;
    return api.said[key];
  };
  return {
    read,
    refusal: () => undefined,
    readViewer: () => read("viewer"),
    readWriting: (handle: string) => read("posts", { author: handle }),
  };
});

beforeEach(() => {
  api.said = {};
  api.asked = [];
  api.vars = {};
});

const given = <T,>(v: T) => Promise.resolve(v);
type Page = { type: unknown; props: Record<string, unknown> };
async function page(made: Promise<unknown>): Promise<Page> {
  const el = await made;
  if (!isValidElement(el)) throw new Error("not a page");
  return el as unknown as Page;
}
describe("home", () => {
  const home = (q = {}) => page(Home({ searchParams: given(q) }));

  it("shows what is featured", async () => {
    const posts = pageOf([post()]);
    api.said["posts"] = posts;
    expect(await home({ page: "2" })).toMatchObject({ type: FeaturedFeed, props: { posts } });
    expect(api.vars.posts).toMatchObject({ featured: true, page: 2 });
  });

  it("says when nothing answered", async () => expect((await home()).type).toBe(Unreachable));
});

describe("the blog", () => {
  const blog = (q = {}) => page(Blog({ searchParams: given(q) }));

  it("asks for what the address says", async () => {
    api.said.blogPage = { ...pageOf([]), linked: [] };
    await blog({ author: "a.b-c", sort: "top", page: "3" });
    expect(api.vars.blogPage).toEqual({ codes: [], per: 20, page: 3, author: "a.b-c", sort: "top" });
  });

  it("asks for none of what makes no sense", async () => {
    api.said.blogPage = { ...pageOf([]), linked: [] };
    await blog({ author: "../x&y", sort: "sideways", page: "-1" });
    expect(api.vars.blogPage).toEqual({ codes: [], per: 20, page: 1 });
  });

  it("finds an entry the address opens, wherever it has moved to", async () => {
    const [here, far] = [post({ code: "AOJ-B030" }), post({ code: "AOJ-B002" })];
    api.said.blogPage = { ...pageOf([here]), linked: [far] };
    const { type, props } = await blog({ read: ["b030", "b002", "b999", "b777", "nonsense", "../auth"] });
    expect(type).toBe(PostList);
    expect(props.linked).toEqual([far]);
    expect(api.asked).toEqual(["blogPage"]);
    expect(api.vars.blogPage).toMatchObject({ codes: ["b30", "b2", "b999", "b777"] });
  });

  it("shows an entry once, however its number is written", async () => {
    const [here, far] = [post({ code: "AOJ-B030" }), post({ code: "AOJ-B002" })];
    api.said.blogPage = { ...pageOf([here]), linked: [far] };
    expect((await blog({ read: ["b002", "b2", "b002", "b30"] })).props.linked).toEqual([far]);
    expect(api.vars.blogPage).toMatchObject({ codes: ["b2", "b30"] });
  });

  it("sends whole only what the address opens", async () => {
    api.said.blogPage = {
      ...pageOf([post({ code: "AOJ-B030" }), post({ code: "AOJ-B029" })], { total: 9 }), linked: [],
    };
    const { props } = await blog({ read: "b030" });
    expect(props.posts).toEqual({
      ...pageOf([]),
      items: [post({ code: "AOJ-B030" }), head({ code: "AOJ-B029" })],
      total: 9,
    });
  });

  it("does not go and look for any number of them", async () => {
    api.said.blogPage = { ...pageOf([]), linked: [] };
    await blog({ read: Array.from({ length: 50 }, (_, i) => `b${i + 1}`) });
    expect(api.asked).toEqual(["blogPage"]);
    expect(api.vars.blogPage).toMatchObject({ codes: Array.from({ length: 25 }, (_, i) => `b${i + 1}`) });
  });

  it("says when nothing answered", async () => {
    const { type } = await blog({ read: "b001" });
    expect(type).toBe(Unreachable);
  });
});

describe("a new entry", () => {
  it("is for members", async () => {
    expect((await page(NewEntry())).type).toBe(Unreachable);
    api.said["viewer"] = null;
    expect(await page(NewEntry())).toMatchObject({ type: SignInFirst, props: { next: "/blog/new" } });
    api.said["viewer"] = profile();
    expect(await page(NewEntry())).toMatchObject({ type: PostEditor, props: { handle: "ann" } });
  });
});

describe("editing an entry", () => {
  const edit = (code = "b029") => page(EditEntry({ params: given({ code }) }));
  const mine = post({ author: "ann" });

  it("is for its author", async () => {
    api.said = { "viewer": profile(), "post:b029": mine };
    expect(await edit()).toMatchObject({ type: PostEditor, props: { handle: "ann", entry: mine } });
    api.said["post:b029"] = post({ author: "bob" });
    await expect(edit()).rejects.toThrow("not found");
  });

  it("asks who you are first", async () => {
    api.said = { "viewer": null, "post:b029": mine };
    expect(await edit()).toMatchObject({ type: SignInFirst, props: { next: "/blog/b029/edit" } });
  });

  it("is not there when the entry is not", async () => {
    api.said = { "viewer": profile(), "post:b029": null };
    await expect(edit()).rejects.toThrow("not found");
  });

  it.each(["../auth/me", "b1x", "B029"])("does not ask about %s", async (code) => {
    await expect(edit(code)).rejects.toThrow("not found");
    expect(api.asked).toEqual([]);
  });

  it("says when either does not answer", async () => {
    api.said = { "viewer": profile() };
    expect((await edit()).type).toBe(Unreachable);
    api.said = { "post:b029": mine };
    expect((await edit()).type).toBe(Unreachable);
  });
});

describe("your own profile", () => {
  it("is for members", async () => {
    expect((await page(Own({ searchParams: given({}) }))).type).toBe(Unreachable);
    api.said = { "me": null };
    expect(await page(Own({ searchParams: given({}) }))).toMatchObject({ type: SignInFirst, props: { next: "/profile" } });
    api.said = { "me": profile() };
    expect((await page(Own({ searchParams: given({}) }))).type).toBe(ProfileView);
    api.said["posts"] = pageOf([post({ author: "ann" })]);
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
    api.said = { viewer: null, alerts: null, chats: null };
    for (const made of [Inbox(), Messages(), Thread({ params: given({ handle: "bob" }) })])
      expect((await page(made)).type).toBe(SignInFirst);
    expect((await thread("bob")).props.next).toBe("/inbox/messages/bob");
  });

  it("shows your alerts, and your conversations", async () => {
    api.said = { alerts, chats: [] };
    expect(await page(Inbox())).toMatchObject({ type: AlertsView, props: { page: alerts } });
    expect(await page(Messages())).toMatchObject({ type: ChatsView, props: { chats: [] } });
    expect(api.asked).toEqual(["alerts", "chats"]);
  });

  it("shows a conversation, asking for the handle and nothing more", async () => {
    api.said = { "viewer": profile(), "openChat:bob": chat };
    expect(await thread("bob")).toMatchObject({ type: ThreadView, props: { page: chat } });
    await thread("a/b");
    expect(api.asked).toContain("openChat:a/b");
  });

  it("has no conversation with yourself, whatever the case", async () => {
    api.said = { "viewer": profile() };
    await expect(thread("ANN")).rejects.toThrow("redirect /inbox/messages");
  });

  it("has no conversation with nobody", async () => {
    api.said = { "viewer": profile(), "openChat:nobody": null };
    await expect(thread("nobody")).rejects.toThrow("not found");
  });

  it("says when nothing answered", async () => {
    for (const made of [Inbox(), Messages(), Thread({ params: given({ handle: "bob" }) })])
      expect((await page(made)).type).toBe(Unreachable);
    api.said = { "viewer": profile() };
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
      api.said = { "viewer": me, "profile:bob": bob, "posts": pageOf([]) };
      expect(await person("bob")).toMatchObject({ type: PersonView, props: { profile: bob } });
    }
  });

  it("has the section its address asks for, and takes you to the same one of your own", async () => {
    const sums = [{ code: "AOJ-P001", title: "Sum" }];
    const at = (query: object) => page(Person({ params: given({ handle: "bob" }), searchParams: given({ ...query }) }));
    api.said = { "profile:bob": bob, "posts": pageOf([]), "problems": sums };
    expect((await at({ page: "2" })).props).toEqual({ profile: bob, page: 2 });
    expect((await at({ tab: "problems" })).props).toEqual({ profile: bob, authored: sums });
    expect(api.vars.problems).toEqual({ author: "bob" });
    expect((await at({ tab: "blog" })).props).toMatchObject({ profile: bob, writing: { total: 0 } });
    // nothing answered: the section says so, and the page stands
    delete api.said["problems"];
    expect((await at({ tab: "problems" })).props).toEqual({ profile: bob, authored: null });
    api.said["profile:bob"] = { ...bob, isSelf: true };
    await expect(at({ tab: "problems" })).rejects.toThrow("redirect /profile?tab=problems");
  });

  it("is there even when who is asking is not known", async () => {
    api.said = { "profile:bob": bob, "posts": pageOf([]) };
    expect((await person("bob")).type).toBe(PersonView);
  });

  it("goes to your own when it is you, whatever the case", async () => {
    api.said = { "profile:ANN": { ...profile(), isSelf: true } };
    await expect(person("ANN")).rejects.toThrow("redirect /profile");
  });

  it("is not there for nobody", async () => {
    api.said = { "viewer": null, "profile:nobody": null };
    await expect(person("nobody")).rejects.toThrow("not found");
  });

  it("says when nothing answered", async () => {
    expect((await person("bob")).type).toBe(Unreachable);
    api.said = { "profile:bob": bob };
    expect((await person("bob")).type).toBe(PersonView);
  });

  it("asks about the handle and nothing more", async () => {
    await person("a/b?c");
    expect(api.asked).toEqual(["profile:a/b?c"]);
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
    api.said["viewer"] = null;
    expect(await show("/blog?read=b029")).toMatchObject({ type: Form, props: { next: "/blog?read=b029" } });
    expect((await show("https://evil.test")).props.next).toBe("/");
    expect((await show("//evil.test")).props.next).toBe("/");
    expect((await show()).props.next).toBe("/");
  });

  it("is passed over by somebody already signed in", async () => {
    api.said["viewer"] = profile();
    await expect(show("/blog")).rejects.toThrow("redirect /blog");
    await expect(show("//evil.test")).rejects.toThrow("redirect /");
  });

  it("is there when nothing answered, to say so when it is sent", async () =>
    expect((await show()).type).toBe(Form));
});

describe("the problemset", () => {
  const problem = (code: string, version?: string) =>
    page(ProblemPage({ params: given({ code }), searchParams: given({ version }) }));
  const sum = { code: "AOJ-P001", title: "Sum" };

  it("lists every problem", async () => {
    api.said["problems"] = [sum];
    expect(await page(Problemset())).toMatchObject({ type: ProblemTable, props: { problems: [sum] } });
  });

  it("shows a problem, asking for the code and nothing more", async () => {
    api.said["problem:p001"] = sum;
    expect(await problem("p001")).toMatchObject({ type: ProblemView, props: { problem: sum } });
    await problem("a/b?c");
    expect(api.asked).toContain("problem:a/b?c");
  });

  it("has no problem that is not there", async () => {
    api.said["problem:p999"] = null;
    await expect(problem("p999")).rejects.toThrow("not found");
  });

  it("says when nothing answered", async () => {
    expect((await page(Problemset())).type).toBe(Unreachable);
    expect((await problem("p001")).type).toBe(Unreachable);
  });

  it("names a problem for its title", async () => {
    api.said["problem:p001"] = sum;
    expect(await problemMeta({ params: given({ code: "p001" }), searchParams: given({}) })).toEqual({ title: "Sum — AncientOJ" });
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
