import { graphFetch, type Request } from "../graph";
import { act, cleanup, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EditProfile } from "@/components/EditProfile";
import { Toaster } from "@/components/ui/Toast";
import { Masthead } from "@/components/Masthead";
import { PersonView, ProfileView } from "@/components/ProfileView";
import { SignInForm, SignUpForm } from "@/components/SignForm";
import { SignInFirst } from "@/components/SignInFirst";
import { AskAgain } from "@/components/AskAgain";
import { mismatch } from "@/components/ChangePassword";
import { ApiError, api } from "@/lib/api";
import type { Profile } from "@/lib/content";
import { useMe } from "@/lib/session";
import { refreshes, router, visit } from "../navigation";
import { button, cached, later, pageOf, post, profile, reader } from "../things";

const field = (name: string) => screen.getByRole("textbox", { name: new RegExp(`^${name}`) });
const password = () => document.querySelector<HTMLInputElement>('input[type="password"]')!;
const me = () => renderHook(() => useMe()).result.current;
/** the form's one error box, and each thing it says, as "Field: words" */
const box = () => screen.queryByRole("alert");
const said = () =>
  [...(box()?.querySelectorAll(".errbox__item") ?? [])].flatMap((li) => {
    const on = li.querySelector(".dim")?.textContent;
    return [...li.querySelectorAll(".errbox__text")].map((t) => (on ? `${on}: ${t.textContent}` : t.textContent));
  });
/** whether a field is edged as refused */
const edged = (el: HTMLElement) => el.closest(".frm__row")?.hasAttribute("data-bad");

/** what this file's API says of handles: "taken" is, everything else is free */
const handles = () =>
  vi.spyOn(api, "handle").mockImplementation(async (handle) => ({
    handle,
    available: handle !== "taken",
    reason: handle === "taken" ? "that handle is taken" : null,
  }));
const STRONG = "plum violin quarry";

beforeEach(() => {
  reader(null);
  handles();
});

/** a sign-up form, filled in and sent */
const fill = async () => {
  await userEvent.type(field("Handle"), "ann");
  await userEvent.type(field("First name"), "Ann");
  await userEvent.type(password(), STRONG);
  await screen.findByText("strong enough");
  await userEvent.type(password(), "{Enter}");
};

describe("signing in", () => {
  beforeEach(() => visit("/signin"));

  it("needs both", async () => {
    render(<SignInForm next="/" />);
    expect(button("sign in")).toBeDisabled();
    await userEvent.type(field("Handle or email"), "ann");
    expect(button("sign in")).toBeDisabled();
    await userEvent.type(password(), "secret");
    expect(button("sign in")).toBeEnabled();
  });

  it("goes back to where it was asked for", async () => {
    const signIn = vi.spyOn(api, "signIn").mockResolvedValue(profile());
    render(<SignInForm next="/blog?read=b029" />);
    await userEvent.type(field("Handle or email"), "ann");
    await userEvent.type(password(), "a secret {Enter}");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/blog?read=b029"));
    // a space in a password is part of it
    expect(signIn).toHaveBeenCalledExactlyOnceWith({ handle: "ann", password: "a secret " });
    expect(router.refresh).toHaveBeenCalled();
    expect(me()?.username).toBe("ann");
  });

  it("says a wrong password is wrong, and stays", async () => {
    vi.spyOn(api, "signIn").mockRejectedValue(new ApiError(401, "wrong handle, email or password"));
    render(<SignInForm next="/blog" />);
    await userEvent.type(field("Handle or email"), "ann");
    await userEvent.type(password(), "guess{Enter}");
    await screen.findByText("wrong handle, email or password");
    expect(said()).toEqual(["wrong handle, email or password"]);
    expect(window.location.pathname).toBe("/signin");
    expect(field("Handle or email")).toHaveValue("ann");
    expect(me()).toBeNull();
  });

  it("helps a password manager, and hides what is typed", () => {
    render(<SignInForm next="/" />);
    expect(field("Handle or email")).toHaveAttribute("autocomplete", "username");
    expect(password()).toHaveAttribute("autocomplete", "current-password");
  });

  it("carries the way back on to the other form", () => {
    render(<SignInForm next="/blog?a=b" />);
    expect(screen.getByRole("link", { name: "create an account" })).toHaveAttribute(
      "href",
      "/signup?next=%2Fblog%3Fa%3Db",
    );
  });
});

describe("signing up", () => {
  it("waits until it is filled in, and calls nothing unfinished an error", async () => {
    render(<SignUpForm next="/" />);
    expect(button("create account")).toBeDisabled();
    await userEvent.type(field("Handle"), "ann");
    expect(button("create account")).toBeDisabled();
    await userEvent.type(field("First name"), "Ann");
    expect(button("create account")).toBeDisabled();
    await userEvent.type(password(), "1234567");
    expect(button("create account")).toBeDisabled();
    expect(box()).toBeNull();
    expect(screen.queryByText(/still needs|^ready$/)).toBeNull();
    await userEvent.clear(password());
    await userEvent.type(password(), STRONG);
    await screen.findByText("strong enough");
    expect(button("create account")).toBeEnabled();
    expect(box()).toBeNull();
  });

  it("puts everything wrong in one box", async () => {
    render(<SignUpForm next="/" />);
    await userEvent.type(field("Handle"), "taken");
    await userEvent.type(password(), "12345678");
    await waitFor(() => expect(said()).toHaveLength(2));
    expect(said()[0]).toBe("Handle: that handle is taken");
    expect(said()[1]).toMatch(/^Password: too easy to guess\./);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(edged(field("Handle"))).toBe(true);
    expect(edged(password())).toBe(true);
    expect(edged(field("First name"))).toBe(false);
  });

  it("asks for an email without needing one, and holds one that is unfinished", async () => {
    const signUp = vi.spyOn(api, "signUp").mockResolvedValue(profile({ newEmail: "ann@x.test" }));
    render(<><SignUpForm next="/" /><Toaster /></>);
    await userEvent.type(field("Email"), "ann@x");
    await fill();
    expect(button("create account")).toBeDisabled();
    expect(signUp).not.toHaveBeenCalled();
    await userEvent.type(field("Email"), ".test ");
    await userEvent.click(button("create account"));
    expect(signUp).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ email: "ann@x.test" }));
    expect(await screen.findByText(/^Account created.*Check your mail/)).toBeInTheDocument();
  });

  it("makes the account and is signed in to it", async () => {
    const signUp = vi.spyOn(api, "signUp").mockResolvedValue(profile());
    render(<SignUpForm next="/blog/new" />);
    await fill();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/blog/new"));
    expect(signUp).toHaveBeenCalledExactlyOnceWith({
      handle: "ann",
      firstName: "Ann",
      lastName: "",
      password: STRONG,
      email: "",
    });
    expect(me()?.username).toBe("ann");
  });

  it("says when a handle is taken, and keeps the rest", async () => {
    vi.spyOn(api, "signUp").mockRejectedValue(new ApiError(409, "that handle is taken"));
    render(<SignUpForm next="/" />);
    await fill();
    // what the API said, and what the field now knows, are said once
    await waitFor(() => expect(said()).toEqual(["Handle: that handle is taken"]));
    expect(edged(field("Handle"))).toBe(true);
    expect(field("First name")).toHaveValue("Ann");
    expect(button("create account")).toBeDisabled();
    expect(me()).toBeNull();
  });
});

describe("a password", () => {
  const typed = () => document.querySelector<HTMLInputElement>('input[name$="password"]')!;

  it("can be seen, and hidden again", async () => {
    render(<SignUpForm next="/" />);
    await userEvent.type(typed(), "a secret");
    expect(typed()).toHaveAttribute("type", "password");
    await userEvent.click(button("show"));
    expect(typed()).toHaveAttribute("type", "text");
    expect(typed()).toHaveValue("a secret");
    // what is in the open is not for a spelling checker
    expect(typed()).toHaveAttribute("spellcheck", "false");
    await userEvent.click(button("hide"));
    expect(typed()).toHaveAttribute("type", "password");
    expect(typed()).toHaveValue("a secret");
  });

  it("is not sent by being shown, and is hidden once it is", async () => {
    const signIn = vi.spyOn(api, "signIn").mockRejectedValue(new ApiError(401, "wrong"));
    render(<SignInForm next="/" />);
    await userEvent.type(field("Handle"), "ann");
    await userEvent.type(typed(), "guess");
    await userEvent.click(button("show"));
    expect(signIn).not.toHaveBeenCalled();
    await userEvent.type(typed(), "{Enter}");
    await screen.findByText("wrong");
    expect(typed()).toHaveAttribute("type", "password");
    expect(typed()).toHaveValue("guess");
  });
});

describe("EditProfile", () => {
  const onDone = vi.fn();
  const p = profile({ firstName: "Ann", lastName: "Lee", bio: "hi" });
  const show = (over: Partial<Profile> = {}) => {
    reader(p);
    const { container } = render(<EditProfile profile={{ ...p, ...over }} onDone={onDone} />);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    return (file: File) => userEvent.upload(input, file, { applyAccept: false });
  };
  const png = (kb = 1) => new File([new Uint8Array(kb * 1024)], "a.png", { type: "image/png" });

  it("saves what is typed, trimmed", async () => {
    const saved = profile({ username: "anna" });
    const save = vi.spyOn(api, "saveProfile").mockResolvedValue(saved);
    show();
    await userEvent.type(field("Handle"), "a ");
    await userEvent.clear(field("Last name"));
    await userEvent.type(field("Bio"), " there ");
    await userEvent.click(button("save"));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledExactlyOnceWith({
      username: "anna",
      firstName: "Ann",
      lastName: "",
      bio: "hi there",
    });
    expect(me()).toEqual(saved);
    expect(refreshes()).toBe(1);
  });

  it.each([
    ["Handle", "{Backspace}{Backspace}{Backspace}", "a handle is required"],
    ["First name", "{Backspace}{Backspace}{Backspace}", "a first name is required"],
  ])("%s: %s", async (name, typed, why) => {
    show();
    await userEvent.type(field(name), typed);
    expect(said()).toEqual([`${name}: ${why}`]);
    expect(edged(field(name))).toBe(true);
    expect(button("save")).toBeDisabled();
  });

  it("says a handle that does not fit the rule in the box, once", async () => {
    show();
    await userEvent.type(field("Handle"), " b");
    expect(said()).toHaveLength(1);
    expect(said()[0]).toMatch(/^Handle: 2 to 24 letters/);
    expect(screen.getAllByText(/^2 to 24 letters/)).toHaveLength(1);
    // the field keeps its own hint, and the foot its word about saving
    expect(screen.getByText("what you sign in with")).toBeInTheDocument();
    expect(screen.getByText("changes save when you are done")).toBeInTheDocument();
    expect(button("save")).toBeDisabled();
  });

  it("stays open, and says why, when it is refused", async () => {
    vi.spyOn(api, "saveProfile").mockRejectedValue(new ApiError(409, "that handle is taken"));
    show();
    await userEvent.click(button("save"));
    await screen.findByText("that handle is taken");
    expect(onDone).not.toHaveBeenCalled();
    expect(me()).toEqual(p);
  });

  it("sends a new picture before the rest", async () => {
    const pictured = { ...p, avatar: "/api/avatars/1/1" };
    const save = vi.spyOn(api, "saveProfile").mockResolvedValue(pictured);
    const set = vi.spyOn(api, "setAvatar").mockResolvedValue(pictured);
    const choose = show();
    await choose(png());
    expect(document.querySelector(".avatar__img")).toHaveAttribute("src", "blob:picture");
    expect(set).not.toHaveBeenCalled();
    await userEvent.click(button("save"));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(set).toHaveBeenCalledTimes(1);
    expect(set.mock.invocationCallOrder[0]).toBeLessThan(save.mock.invocationCallOrder[0]);
    expect(me()?.avatar).toBe("/api/avatars/1/1");
  });

  it("takes a picture away", async () => {
    vi.spyOn(api, "saveProfile").mockResolvedValue(p);
    const drop = vi.spyOn(api, "dropAvatar").mockResolvedValue(p);
    show({ avatar: "/api/avatars/1/1" });
    await userEvent.click(button("use initials"));
    expect(screen.getByText("AL")).toBeInTheDocument();
    await userEvent.click(button("save"));
    await waitFor(() => expect(drop).toHaveBeenCalledTimes(1));
  });

  it("leaves a picture alone that was not touched", async () => {
    vi.spyOn(api, "saveProfile").mockResolvedValue(p);
    const calls = [vi.spyOn(api, "dropAvatar"), vi.spyOn(api, "setAvatar")];
    show({ avatar: "/api/avatars/1/1" });
    await userEvent.click(button("save"));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    for (const c of calls) expect(c).not.toHaveBeenCalled();
  });

  it("drops a picture that was chosen and thought better of", async () => {
    vi.spyOn(api, "saveProfile").mockResolvedValue(p);
    const calls = [vi.spyOn(api, "dropAvatar"), vi.spyOn(api, "setAvatar")];
    const choose = show();
    await choose(png());
    await userEvent.click(button("use initials"));
    await userEvent.click(button("save"));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    for (const c of calls) expect(c).not.toHaveBeenCalled();
  });

  it("does not send a picture that would be refused", async () => {
    const choose = show();
    await choose(png(513));
    expect(screen.getByText("a.png is 513 kB — the limit is 512 kB")).toBeInTheDocument();
    await choose(new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }));
    expect(screen.getByText("a.svg is not a PNG, JPEG, GIF or WebP")).toBeInTheDocument();
    expect(document.querySelector(".avatar__img")).toBeNull();
    await choose(png(512));
    expect(document.querySelector(".avatar__img")).not.toBeNull();
    expect(screen.queryByText(/limit|not a PNG/)).toBeNull();
  });

  it("changes nothing when it is cancelled", async () => {
    const save = vi.spyOn(api, "saveProfile");
    show();
    await userEvent.type(field("Handle"), "x");
    await userEvent.click(button("cancel"));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("a profile", () => {
  const p = profile({ bio: "About me." });
  beforeEach(() => void vi.spyOn(api, "thread").mockResolvedValue([]));

  it("lets a visitor open public code and page through a profile without signing in", async () => {
    reader(null);
    let reads = 0;
    const row = { id: "2", problem: "AOJ-P002", at: "2026-01-01T13:24:11Z", title: "Sum", language: "cpp20", verdict: "CE" };
    const fetched = vi.fn(async ({ operationName: name, variables }: Request) => {
      if (name === "profileSubmissions" && variables.handle === "ann" && variables.page === 1)
        return Response.json({ items: [row], page: 1, pages: 2, total: 21 });
      if (name === "profileSubmissions" && variables.handle === "ann" && variables.page === 2)
        return Response.json({ items: [{ ...row, id: "1", title: "Earlier" }], page: 2, pages: 2, total: 21 });
      if (name === "submissionReport" && variables.id === "2")
        return Response.json({ cases: [], message: "unknown x" });
      if (name === "submissionSource" && variables.id === "2") {
        reads++;
        return Response.json("x < y");
      }
      throw new Error(name);
    });
    vi.stubGlobal("fetch", graphFetch(fetched));
    const { rerender } = render(<PersonView profile={p} />, { wrapper: cached() });
    expect(screen.getByRole("link", { name: "blog entries" })).toHaveAttribute("href", "/profile/ann?tab=blog");
    await userEvent.click(await screen.findByText("Sum"));
    expect(await screen.findByText("unknown x")).toBeVisible();
    expect(screen.getByRole("link", { name: "View problem" })).toHaveAttribute("href", "/problemset/p002");
    expect(reads).toBe(0);
    await userEvent.click(button("View code"));
    expect(await screen.findByText("x < y")).toBeVisible();
    await userEvent.click(button("Hide code"));
    expect(screen.queryByText("x < y")).toBeNull();
    await userEvent.click(button("View code"));
    expect(screen.getByText("x < y")).toBeVisible();
    expect(reads).toBe(1);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Pagination" })).getByRole("button", { name: "2" }));
    expect(router.push).toHaveBeenLastCalledWith("/profile/ann?page=2", { scroll: false });
    rerender(<PersonView profile={p} page={2} />);
    expect(await screen.findByText("Earlier")).toBeInTheDocument();
    expect(screen.queryByText("Sum")).toBeNull();
    const lists = fetched.mock.calls.filter(([r]) => r.operationName === "profileSubmissions");
    expect(lists.map(([r]) => r.variables)).toEqual([{ handle: "ann", page: 1 }, { handle: "ann", page: 2 }]);
  });

  it("of your own opens to be edited, and closes again", async () => {
    render(<ProfileView profile={p} writing={pageOf([])} />);
    await userEvent.click(button("edit profile"));
    expect(field("Handle")).toHaveValue("ann");
    await userEvent.click(button("cancel"));
    expect(screen.getByRole("heading", { name: "ann" })).toBeInTheDocument();
  });

  it("signs out", async () => {
    reader(p);
    const out = vi.spyOn(api, "signOut").mockResolvedValue();
    render(<ProfileView profile={p} writing={pageOf([])} />);
    await userEvent.click(button("sign out"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/"));
    expect(out).toHaveBeenCalledTimes(1);
    expect(me()).toBeNull();
    expect(router.refresh).toHaveBeenCalled();
  });

  it("is still signed in when signing out fails", async () => {
    reader(p);
    vi.spyOn(api, "signOut").mockRejectedValue(new ApiError(0, "could not reach the server"));
    render(<ProfileView profile={p} writing={pageOf([])} />);
    await userEvent.click(button("sign out"));
    await screen.findByText("could not reach the server");
    expect(me()?.username).toBe("ann");
  });

  it("of somebody else is only to look at", () => {
    render(<PersonView profile={p} writing={pageOf([])} />);
    expect(screen.getByText("About me.")).toBeInTheDocument();
    for (const name of ["edit profile", "sign out", "change password", "add an email"])
      expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.getByText("ann has not written anything yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "write an entry" })).toBeNull();
  });

  it("lists what they wrote, and links to the rest", () => {
    render(<PersonView profile={p} writing={pageOf([post({ author: "ann" })], { total: 12 })} />);
    expect(screen.getByText("A title")).toBeInTheDocument();
    expect(screen.getByText("12 entries")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "all of them" })).toHaveAttribute("href", "/blog?author=ann");
  });
});

describe("Masthead", () => {
  const show = () => {
    render(<Masthead />);
    return [...document.querySelectorAll<HTMLAnchorElement>("header nav.nav a")];
  };

  it("marks where you are, and nothing else", () => {
    visit("/blog/new");
    const links = show();
    expect(links.filter((a) => a.dataset.on === "true").map((a) => a.textContent)).toEqual(["Blog"]);
  });

  it("goes in the site's order, with what is yours set apart at the end, and no Orgs for now", () => {
    // what each says to somebody who cannot see the picture
    const name = (a: HTMLAnchorElement) => a.getAttribute("aria-label") ?? a.textContent;
    const mine = (links: HTMLAnchorElement[]) => links.filter((a) => a.dataset.mine).map(name);
    let links = show();
    expect(links.map(name)).toEqual(["Home", "Problemset", "Blog", "Edu", "Labs", "Help", "Sign in"]);
    expect(mine(links)).toEqual(["Sign in"]);
    cleanup();
    reader(profile());
    links = show();
    expect(links.map(name)).toEqual(["Home", "Problemset", "Blog", "Edu", "Labs", "Help", "Inbox", "Profile, ann"]);
    expect(mine(links)).toEqual(["Inbox", "Profile, ann"]);
    // signed in, the profile link shows you: your handle, as you spell it
    expect(links.at(-1)).toHaveTextContent(/^ann$/);
  });

  describe("its bar of tabs, on a phone", () => {
    const bar = () => screen.getByRole("navigation", { name: "Sections" });
    const more = () => within(bar()).getByRole("button", { name: "More" });
    const sheet = () => document.querySelector<HTMLElement>(".mobnav");
    const names = (el: HTMLElement) => within(el).getAllByRole("link").map((a) => a.getAttribute("href"));
    /** pressed, with the page it leads to still on its way */
    const press = async (link: HTMLElement) => {
      link.addEventListener("click", (e) => e.preventDefault());
      await userEvent.click(link);
    };

    it("has every way the row does, between its tabs and what is under More", async () => {
      reader(profile());
      const row = show().map((a) => a.getAttribute("href"));
      const tabs = names(bar());
      expect(sheet()).toBeNull();
      await userEvent.click(more());
      // and the Info page, which the row leaves to the footer
      expect([...tabs, ...names(sheet()!)].sort()).toEqual([...row, "/info"].sort());
    });

    it("marks the tab you are in, which is More for what is under it, and none on a page that has no way", () => {
      const marked = () => [...bar().querySelectorAll('[data-on="true"]')].map((el) => el.textContent);
      visit("/problemset/AOJ-P003");
      show();
      expect(marked()).toEqual(["Problems"]);
      act(() => visit("/help/scripts"));
      expect(marked()).toEqual(["More"]);
      act(() => visit("/status"));
      expect(marked()).toEqual([]);
      expect(bar().querySelector(".tabbar__mark")).toHaveAttribute("data-none");
    });

    it("keeps the sheet until the page it leads to is there, and does not bring it back with the page it was opened on", async () => {
      visit("/blog");
      show();
      await userEvent.click(more());
      await press(within(sheet()!).getByRole("link", { name: "Edu" }));
      expect(sheet()).not.toBeNull();
      act(() => visit("/edu"));
      expect(sheet()).toBeNull();
      act(() => visit("/blog"));
      expect(sheet()).toBeNull();
    });

    it("puts the sheet away on the way to where you are already, which brings no other page", async () => {
      visit("/blog");
      show();
      await userEvent.click(more());
      await press(within(bar()).getByRole("link", { name: "Blog" }));
      expect(sheet()).toBeNull();
    });

    it("goes while the keyboard is up, and not for the browser's own bars", () => {
      const seen = Object.assign(new EventTarget(), { height: 800, scale: 1 });
      vi.stubGlobal("visualViewport", seen);
      vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(800);
      show();
      const at = (height: number, scale = 1) => {
        act(() => void Object.assign(seen, { height, scale }).dispatchEvent(new Event("resize")));
        return bar().hasAttribute("data-away");
      };
      expect(at(700)).toBe(false);
      expect(at(480)).toBe(true);
      expect(at(800)).toBe(false);
      // zoomed in, less of the page is seen, with no keyboard over it
      expect(at(400, 2)).toBe(false);
    });
  });
});

it("tries again when nothing answered", async () => {
  render(<AskAgain>The server could not be reached.</AskAgain>);
  await userEvent.click(button("try again"));
  expect(refreshes()).toBe(1);
});

it("shows the way in, and back", () => {
  render(<SignInFirst next="/blog/new">Sign in to write.</SignInFirst>);
  expect(screen.getByRole("link", { name: "sign in" })).toHaveAttribute("href", "/signin?next=%2Fblog%2Fnew");
  expect(screen.getByRole("link", { name: "create an account" })).toHaveAttribute("href", "/signup?next=%2Fblog%2Fnew");
});

describe("a handle, while it is typed", () => {
  it("says whether it is free, once typing pauses", async () => {
    const asked = handles();
    render(<SignUpForm next="/" />);
    await userEvent.type(field("Handle"), "annie");
    expect(await screen.findByText("annie is free")).toBeInTheDocument();
    // one question for the whole word, not one a letter
    expect(asked).toHaveBeenCalledExactlyOnceWith("annie");
  });

  it("says when somebody has it, and will not send it", async () => {
    render(<SignUpForm next="/" />);
    await userEvent.type(field("Handle"), "taken");
    await userEvent.type(field("First name"), "Ann");
    await waitFor(() => expect(said()).toEqual(["Handle: that handle is taken"]));
    expect(screen.getAllByText("that handle is taken")).toHaveLength(1);
    expect(screen.queryByText(/still needs/)).toBeNull();
    expect(button("create account")).toBeDisabled();
  });

  it("does not take a late answer for a handle no longer typed", async () => {
    const first = later<Awaited<ReturnType<typeof api.handle>>>();
    vi.spyOn(api, "handle")
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue({ handle: "bob", available: true, reason: null });
    render(<SignUpForm next="/" />);
    await userEvent.type(field("Handle"), "taken");
    await waitFor(() => expect(api.handle).toHaveBeenCalledWith("taken"));
    await userEvent.clear(field("Handle"));
    await userEvent.type(field("Handle"), "bob");
    await screen.findByText("bob is free");
    await act(async () => first.answer({ handle: "taken", available: false, reason: "that handle is taken" }));
    expect(screen.queryByText("that handle is taken")).toBeNull();
  });

  it("leaves it to sign-up when nothing answers", async () => {
    vi.spyOn(api, "handle").mockRejectedValue(new ApiError(0, "could not reach the server"));
    render(<SignUpForm next="/" />);
    await userEvent.type(field("Handle"), "annie");
    await waitFor(() => expect(screen.queryByText("checking…")).toBeNull());
    expect(screen.getByText(/^what you sign in with/)).toBeInTheDocument();
  });

});

describe("a new password", () => {
  it("that is easy to guess is said in the box only, and holds the form", async () => {
    render(<SignUpForm next="/" />);
    await userEvent.type(field("Handle"), "ann");
    await userEvent.type(field("First name"), "Ann");
    await userEvent.type(password(), "12345678");
    await screen.findByText(/^too easy to guess\./);
    expect(said()).toHaveLength(1);
    expect(screen.getAllByText(/too easy to guess/)).toHaveLength(1);
    // the field is edged, and keeps the rule under it
    expect(edged(password())).toBe(true);
    expect(screen.getByText("8 characters or more; a few uncommon words work well")).toBeInTheDocument();
    expect(button("create account")).toBeDisabled();
  });

  it("leaves the box once it is made strong", async () => {
    render(<SignUpForm next="/" />);
    await userEvent.type(password(), "12345678");
    await screen.findByText(/^too easy to guess\./);
    await userEvent.clear(password());
    await userEvent.type(password(), STRONG);
    await screen.findByText("strong enough");
    expect(box()).toBeNull();
    expect(edged(password())).toBe(false);
  });

  it("made of the person's own handle is easy to guess", async () => {
    render(<SignUpForm next="/" />);
    await userEvent.type(field("Handle"), "quarrytoad");
    await userEvent.type(password(), "quarrytoad7");
    expect(await screen.findByText(/^too easy to guess\./)).toBeInTheDocument();
  });
});

describe("changing your password", () => {
  const p = profile({ firstName: "Ann", lastName: "Lee" });
  const current = () => document.querySelector<HTMLInputElement>('input[name="current-password"]')!;
  const next = () => document.querySelector<HTMLInputElement>('input[name="new-password"]')!;
  const again = () => document.querySelector<HTMLInputElement>('input[name="confirm-password"]')!;
  const open = async () => {
    reader(p);
    vi.spyOn(api, "thread").mockResolvedValue([]);
    render(
      <>
        <ProfileView profile={p} writing={pageOf([])} />
        <Toaster />
      </>,
    );
    await userEvent.click(button("change password"));
  };

  it("needs the one you have and a strong new one", async () => {
    const change = vi.spyOn(api, "changePassword").mockResolvedValue();
    await open();
    expect(button("change password")).toBeDisabled();
    expect(box()).toBeNull();
    await userEvent.type(current(), "the old one");
    await userEvent.type(next(), "annlee12");
    expect(await screen.findByText(/^too easy to guess\./)).toBeInTheDocument();
    expect(said()).toEqual([expect.stringMatching(/^New password: too easy to guess\./)]);
    expect(edged(next())).toBe(true);
    expect(screen.getByText("other browsers will be signed out")).toBeInTheDocument();
    expect(button("change password")).toBeDisabled();
    await userEvent.clear(next());
    await userEvent.type(next(), STRONG);
    await screen.findByText("strong enough");
    // not until it is typed again
    expect(button("change password")).toBeDisabled();
    await userEvent.type(again(), `${STRONG}{Enter}`);
    await waitFor(() =>
      expect(change).toHaveBeenCalledExactlyOnceWith({ current: "the old one", new: STRONG }),
    );
    expect(await screen.findByText("Password changed")).toBeInTheDocument();
    // back to the card
    expect(screen.getByRole("heading", { name: "ann" })).toBeInTheDocument();
  });

  it("stays open and says so when the current one is wrong", async () => {
    vi.spyOn(api, "changePassword").mockRejectedValue(
      new ApiError(403, "that is not your current password"),
    );
    await open();
    await userEvent.type(current(), "a guess");
    await userEvent.type(next(), STRONG);
    await screen.findByText("strong enough");
    await userEvent.type(again(), STRONG);
    await userEvent.click(button("change password"));
    await screen.findByText("that is not your current password");
    expect(said()).toEqual(["Current password: that is not your current password"]);
    expect(edged(current())).toBe(true);
    expect(edged(next())).toBe(false);
    expect(next()).toHaveValue(STRONG);
    expect(screen.queryByRole("status")?.textContent ?? "").not.toMatch(/changed/);
  });

  it("leaves it to the API whether the new one is good enough, and says what it answers under it", async () => {
    const change = vi
      .spyOn(api, "changePassword")
      .mockRejectedValueOnce(new ApiError(422, "new: that is the password you have"))
      .mockRejectedValue(new ApiError(422, "password: too easy to guess. Add another word."));
    await open();
    // the boxes alike say nothing: what is in the current one may be a password manager's
    await userEvent.type(current(), STRONG);
    await userEvent.type(next(), STRONG);
    await screen.findByText("strong enough");
    await userEvent.type(again(), STRONG);
    expect(box()).toBeNull();
    expect(button("change password")).toBeEnabled();
    await userEvent.click(button("change password"));
    await waitFor(() => expect(said()).toEqual(["New password: that is the password you have"]));
    expect(change).toHaveBeenCalledOnce();
    expect(edged(next())).toBe(true);
    expect(edged(current())).toBe(false);
    await userEvent.click(button("change password"));
    await waitFor(() => expect(said()).toEqual(["New password: too easy to guess. Add another word."]));
  }, 10_000);

  it("names no field for a refusal that is about none", async () => {
    vi.spyOn(api, "changePassword").mockRejectedValue(new ApiError(429, "too many tries; wait a while"));
    await open();
    await userEvent.type(current(), "the old one");
    await userEvent.type(next(), STRONG);
    await screen.findByText("strong enough");
    await userEvent.type(again(), STRONG);
    await userEvent.click(button("change password"));
    await waitFor(() => expect(said()).toEqual(["too many tries; wait a while"]));
    expect(edged(current())).toBe(false);
    expect(edged(next())).toBe(false);
  }, 10_000);

  it("waits for a longer new password without calling it an error", async () => {
    await open();
    await userEvent.type(current(), "the old one");
    await userEvent.type(next(), "short");
    expect(box()).toBeNull();
    expect(screen.queryByText(/still needs/)).toBeNull();
    expect(button("change password")).toBeDisabled();
  });

  it("keeps the password you have apart from the new one", async () => {
    await open();
    const [have, choose] = screen.getAllByRole("group");
    expect(have).toHaveAccessibleName("The password you have");
    expect(choose).toHaveAccessibleName("Your new password");
    expect(have).toContainElement(current());
    expect(have).not.toContainElement(next());
    expect(choose).toContainElement(next());
    expect(choose).toContainElement(again());
    // a password manager is told which is which
    expect(current()).toHaveAttribute("autocomplete", "current-password");
    expect(next()).toHaveAttribute("autocomplete", "new-password");
    expect(again()).toHaveAttribute("autocomplete", "new-password");
  });

  it("says when the new one, typed again, does not match", async () => {
    const change = vi.spyOn(api, "changePassword");
    await open();
    await userEvent.type(current(), "the old one");
    await userEvent.type(next(), STRONG);
    await screen.findByText("strong enough");
    // part of the way there is not wrong yet
    await userEvent.type(again(), "plum vio");
    expect(box()).toBeNull();
    expect(button("change password")).toBeDisabled();
    await userEvent.type(again(), "x");
    expect(said()).toEqual(["Confirm new password: does not match the new password"]);
    expect(edged(again())).toBe(true);
    expect(edged(next())).toBe(false);
    await userEvent.type(again(), "{Enter}");
    expect(change).not.toHaveBeenCalled();
    await userEvent.clear(again());
    await userEvent.type(again(), STRONG);
    expect(box()).toBeNull();
    expect(screen.getByText("matches")).toBeInTheDocument();
    expect(button("change password")).toBeEnabled();
  }, 10_000);

  it("waits again when the new one is changed after it was typed twice", async () => {
    await open();
    await userEvent.type(current(), "the old one");
    await userEvent.type(next(), STRONG);
    await userEvent.type(again(), STRONG);
    expect(screen.getByText("matches")).toBeInTheDocument();
    // longer now: what was typed again is short of it, so it waits for more
    await userEvent.type(next(), "s");
    expect(screen.queryByText("matches")).toBeNull();
    expect(button("change password")).toBeDisabled();
    // changed where it was typed again: wrong
    await userEvent.clear(next());
    await userEvent.type(next(), "tangerine oboe glacier");
    expect(said()).toEqual(["Confirm new password: does not match the new password"]);
  });

  it("can be thought better of", async () => {
    const change = vi.spyOn(api, "changePassword");
    await open();
    await userEvent.click(button("cancel"));
    expect(change).not.toHaveBeenCalled();
    expect(button("change password")).toBeInTheDocument();
  });
});

describe("mismatch", () => {
  it.each([
    ["plum", "plums", true],
    ["plum", "PLUM", true],
    ["", "a", true],
  ])("%j typed again as %j: %s", (chosen, again, wrong) => {
    expect(mismatch(chosen, again)).toBe(wrong);
  });
});

describe("saving, said in a toast", () => {
  it("for a new account", async () => {
    vi.spyOn(api, "signUp").mockResolvedValue(profile());
    render(
      <>
        <SignUpForm next="/" />
        <Toaster />
      </>,
    );
    await fill();
    expect(await screen.findByText("Account created. Welcome, ann")).toBeInTheDocument();
  });

  it.each([
    ["nothing but the profile", undefined, "Profile saved"],
    ["a new picture", "upload", "Profile and picture saved"],
  ])("for a profile, with %s", async (_, picture, said) => {
    const p = profile({ firstName: "Ann" });
    vi.spyOn(api, "saveProfile").mockResolvedValue(p);
    vi.spyOn(api, "setAvatar").mockResolvedValue(p);
    reader(p);
    const { container } = render(
      <>
        <EditProfile profile={p} onDone={() => {}} />
        <Toaster />
      </>,
    );
    if (picture) {
      const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
      await userEvent.upload(input, new File(["x"], "a.png", { type: "image/png" }), { applyAccept: false });
    }
    await userEvent.click(button("save"));
    expect(await screen.findByText(said)).toBeInTheDocument();
  });

  /** The form with a picture chosen, saved. */
  const withPicture = async () => {
    const p = profile({ firstName: "Ann" });
    const onDone = vi.fn();
    reader(p);
    const { container } = render(
      <>
        <EditProfile profile={p} onDone={onDone} />
        <Toaster />
      </>,
    );
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(input, new File(["x"], "a.png", { type: "image/png" }), { applyAccept: false });
    expect(container.querySelector(".edit__pic img")).not.toBeNull();
    await userEvent.click(button("save"));
    return { container, onDone };
  };

  it("saves nothing, and does not say it did, when the picture is refused", async () => {
    const save = vi.spyOn(api, "saveProfile").mockResolvedValue(profile());
    vi.spyOn(api, "setAvatar").mockRejectedValue(new ApiError(422, "this picture looks explicit"));
    const { container, onDone } = await withPicture();
    await waitFor(() => expect(said()).toEqual(["Picture: this picture looks explicit"]));
    expect(screen.queryByText(/saved/i, { selector: ".toast__text" })).toBeNull();
    expect(save).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    // the refused one is let go of, so the next press saves the rest
    expect(container.querySelector(".edit__pic img")).toBeNull();
    await userEvent.click(button("save"));
    expect(await screen.findByText("Profile saved")).toBeInTheDocument();
    expect(api.setAvatar).toHaveBeenCalledTimes(1);
  });

  it("keeps the picture to send again when the server could not be reached", async () => {
    vi.spyOn(api, "saveProfile").mockResolvedValue(profile());
    vi.spyOn(api, "setAvatar").mockRejectedValueOnce(new ApiError(0, "could not reach the server; try again"))
      .mockResolvedValue(profile());
    await withPicture();
    await waitFor(() => expect(said()).toEqual(["could not reach the server; try again"]));
    await userEvent.click(button("save"));
    expect(await screen.findByText("Profile and picture saved")).toBeInTheDocument();
  });

  it("says only the picture was saved when the rest was not", async () => {
    vi.spyOn(api, "setAvatar").mockResolvedValue(profile());
    vi.spyOn(api, "saveProfile").mockRejectedValue(new ApiError(409, "that handle is taken"));
    await withPicture();
    expect(await screen.findByText("Picture saved")).toBeInTheDocument();
    expect(said()).toEqual(["that handle is taken"]);
  });
});

it("keeps what sign-up found, over an availability answer that arrives after it", async () => {
  const answer = later<Awaited<ReturnType<typeof api.handle>>>();
  vi.spyOn(api, "handle").mockReturnValue(answer.promise);
  vi.spyOn(api, "signUp").mockRejectedValue(new ApiError(409, "that handle is taken"));
  render(<SignUpForm next="/" />);
  await userEvent.type(field("Handle"), "ann");
  await waitFor(() => expect(api.handle).toHaveBeenCalledWith("ann"));
  await userEvent.type(field("First name"), "Ann");
  await userEvent.type(password(), STRONG);
  await screen.findByText("strong enough");
  await userEvent.click(button("create account"));
  await waitFor(() => expect(said()).toEqual(["Handle: that handle is taken"]));
  await act(async () => answer.answer({ handle: "ann", available: true, reason: null }));
  expect(screen.queryByText("ann is free")).toBeNull();
});
