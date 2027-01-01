import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FeaturedFeed } from "@/components/FeaturedFeed";
import { PostList } from "@/components/PostList";
import { PostRow } from "@/components/PostRow";
import { SinglePost } from "@/components/SinglePost";
import { Toaster, forgetToasts } from "@/components/ui/Toast";
import { QueryClientProvider } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import type { PostPage } from "@/lib/content";
import { makeQueryClient } from "@/lib/query";
import { ownKey } from "@/lib/drafts";
import { wholePage } from "@/lib/refresh";
import { refreshes, router, visit } from "../navigation";
import { graphFetch } from "../graph";
import { button, cached, comment, head, later, pageOf, post, profile, reader, slide } from "../things";

beforeEach(() => {
  reader(profile());
  vi.spyOn(api, "thread").mockResolvedValue([]);
});

const here = () => window.location.pathname + window.location.search;

describe("PostRow", () => {
  it("opens and closes where it is pressed", async () => {
    render(<PostRow post={post()} />);
    const row = document.getElementById("entry-b029")!;
    expect(row).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByText("A title"));
    expect(row).toHaveAttribute("aria-expanded", "true");
    row.focus();
    await userEvent.keyboard("{Enter}");
    expect(row).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard(" ");
    expect(row).toHaveAttribute("aria-expanded", "true");
  });

  it("does not open for a press on something inside it", async () => {
    vi.spyOn(api, "vote").mockResolvedValue({ up: 6, down: 2, vote: 1 });
    render(<PostRow post={post()} />);
    await userEvent.click(button(/^Upvote/));
    expect(document.getElementById("entry-b029")).toHaveAttribute("aria-expanded", "false");
  });

  it("fetches each entry's comments by themselves", async () => {
    vi.mocked(api.thread).mockResolvedValue([comment()]);
    render(
      <>
        <PostRow post={post({ code: "AOJ-B001", title: "One", comments: 1 })} collapsible={false} />
        <PostRow post={post({ code: "AOJ-B002", title: "Two", comments: 1 })} collapsible={false} />
      </>,
    );
    expect(api.thread).not.toHaveBeenCalled();
    const entry = (title: string) => screen.getByText(title).closest<HTMLElement>(".row")!;
    const two = entry("Two");
    await userEvent.click(within(two).getByRole("button", { name: "1 comment" }));
    await within(two).findByText("A remark.");
    expect(api.thread).toHaveBeenCalledExactlyOnceWith("AOJ-B002");
    expect(within(entry("One")).queryByText("A remark.")).toBeNull();
  });

  it("says it is pinned only where pins lead the list", () => {
    const pinned = post({ featured: true, pinned: true });
    const { rerender } = render(<PostRow post={pinned} />);
    expect(screen.queryByText(/pinned/)).toBeNull();
    rerender(<PostRow post={pinned} pins />);
    expect(screen.getByText(/pinned/)).toBeInTheDocument();
  });

  it("says who, and whether it was changed since", () => {
    const { rerender } = render(<PostRow post={post()} />);
    expect(screen.getByRole("link", { name: "bob" })).toHaveAttribute("href", "/profile/bob");
    expect(screen.queryByText(/edited/)).toBeNull();
    rerender(<PostRow post={post({ edited: "2026-01-11T10:00:00Z" })} />);
    expect(screen.getByText(/edited/)).toBeInTheDocument();
  });

  it("shows a fetched change straight away", () => {
    const { rerender } = render(<PostRow post={post()} />);
    rerender(<PostRow post={post({ body: "Other words." })} />);
    expect(screen.getAllByText("Other words.").length).toBeGreaterThan(0);
    expect(screen.queryByText("First words.")).toBeNull();
  });

  describe("with only its head", () => {
    const title = () => userEvent.click(screen.getByText("A title"));

    it("fetches the rest the first time it is opened, and only then", async () => {
      const whole = later<ReturnType<typeof post>>();
      const ask = vi.spyOn(api, "post").mockReturnValue(whole.promise);
      render(<PostRow post={head()} />);
      await title();
      expect(ask).toHaveBeenCalledExactlyOnceWith("AOJ-B029", true);
      expect(await screen.findByRole("status")).toHaveTextContent("Opening");
      whole.answer(post({ body: "All of it.", comments: 1 }));
      await screen.findByText("All of it.");
      await title();
      await title();
      expect(ask).toHaveBeenCalledTimes(1);
      // its comments wait to be opened
      expect(api.thread).not.toHaveBeenCalled();
    });

    it("unfolds as soon as the entry comes, without waiting on its comments", async () => {
      const whole = later<ReturnType<typeof post>>();
      vi.spyOn(api, "post").mockReturnValue(whole.promise);
      render(<PostRow post={head({ comments: 1 })} />);
      const fold = document.querySelector(".row__panel > .disc")!;
      await title();
      expect(fold).not.toHaveAttribute("data-open");
      whole.answer(post({ body: "All of it.", comments: 1 }));
      await waitFor(() => expect(fold).toHaveAttribute("data-open"));
      expect(screen.getByText("All of it.")).toBeInTheDocument();
      expect(button("1 comment")).toHaveAttribute("aria-expanded", "false");
      expect(api.thread).not.toHaveBeenCalled();
    });

    it("asks once when it is shut and opened again before the answer", async () => {
      const whole = later<ReturnType<typeof post>>();
      vi.spyOn(api, "post").mockReturnValue(whole.promise);
      render(<PostRow post={head()} />);
      await title();
      await title();
      whole.answer(post({ body: "All of it." }));
      await title();
      await screen.findByText("All of it.");
      expect(api.post).toHaveBeenCalledTimes(1);
    });

    it("says when it could not be fetched, and tries again when asked", async () => {
      const ask = vi.spyOn(api, "post").mockRejectedValueOnce(new ApiError(0, "no"));
      render(<PostRow post={head()} />);
      await title();
      await screen.findByText("The entry could not be fetched.");
      expect(ask).toHaveBeenCalledTimes(1);
      ask.mockResolvedValue(post({ body: "All of it." }));
      await userEvent.click(await screen.findByRole("button", { name: "try again" }));
      await screen.findByText("All of it.");
      expect(ask).toHaveBeenCalledTimes(2);
    });

    it("is fetched again once it has been edited", async () => {
      const ask = vi.spyOn(api, "post").mockResolvedValue(post({ body: "Old words." }));
      const { rerender } = render(<PostRow post={head()} />);
      await title();
      await screen.findByText("Old words.");
      const edited = "2026-01-11T10:00:00Z";
      ask.mockResolvedValue(post({ body: "New words.", edited }));
      rerender(<PostRow post={head({ edited })} />);
      await screen.findByText("New words.");
      expect(screen.queryByText("Old words.")).toBeNull();
      expect(ask).toHaveBeenCalledTimes(2);
    });

    it("does not need asking for what the page already sent", async () => {
      const ask = vi.spyOn(api, "post");
      const { rerender } = render(<PostRow post={head()} />);
      rerender(<PostRow post={post()} />);
      await title();
      expect(document.querySelector(".post")).toHaveTextContent("First words.");
      expect(ask).not.toHaveBeenCalled();
    });
  });

  describe("of your own", () => {
    const mine = post({ author: "ann" });

    it("can be edited and deleted, and not voted on; anybody else's is the other way about", () => {
      const { rerender } = render(<PostRow post={mine} collapsible={false} />);
      expect(screen.getByRole("link", { name: "edit" })).toHaveAttribute("href", "/blog/b029/edit");
      expect(button(/^Upvote/)).toBeDisabled();
      rerender(<PostRow post={post()} collapsible={false} />);
      expect(screen.queryByRole("link", { name: "edit" })).toBeNull();
      expect(screen.queryByRole("button", { name: "delete" })).toBeNull();
      expect(button(/^Upvote/)).toBeEnabled();
    });

    it("is deleted once it is asked twice, and the list fetched again", async () => {
      const gone = later<void>();
      const drop = vi.spyOn(api, "deletePost").mockReturnValue(gone.promise);
      render(
        <>
          <PostRow post={mine} collapsible={false} />
          <Toaster />
        </>,
      );
      await userEvent.click(button("delete"));
      expect(drop).not.toHaveBeenCalled();
      await slide("delete");
      expect(drop).toHaveBeenCalledExactlyOnceWith("AOJ-B029");
      expect(button("delete")).toBeDisabled();
      expect(refreshes()).toBe(0);
      expect(screen.queryByText("Entry deleted")).toBeNull();
      gone.answer();
      await waitFor(() => expect(refreshes()).toBe(1));
      expect(screen.getByText("Entry deleted")).toBeInTheDocument();
    });

    it("leaves the list as soon as it is deleted, not when the list comes back", async () => {
      const gone = later<void>();
      vi.spyOn(api, "deletePost").mockReturnValue(gone.promise);
      render(
        <>
          <PostRow post={mine} collapsible={false} />
          <PostRow post={post({ code: "AOJ-B030", title: "Another" })} collapsible={false} />
        </>,
      );
      await userEvent.click(button("delete"));
      await slide("delete");
      // a slow server: still on its way, so still there to see
      expect(screen.getByText(mine.title)).toBeInTheDocument();
      gone.answer();
      await waitFor(() => expect(screen.queryByText(mine.title)).toBeNull());
      // nothing left of it to press a second time, while the list is fetched again
      expect(screen.queryByRole("button", { name: "delete" })).toBeNull();
      expect(screen.getByText("Another")).toBeInTheDocument();
      expect(refreshes()).toBe(1);
    });

    it("stays when deleting it fails", async () => {
      vi.spyOn(api, "deletePost").mockRejectedValue(new ApiError(500, "the server fell over"));
      render(<PostRow post={mine} collapsible={false} />);
      await userEvent.click(button("delete"));
      await slide("delete");
      await screen.findByText("the server fell over");
      expect(screen.getByText(mine.title)).toBeInTheDocument();
      expect(button("delete")).toBeEnabled();
      expect(refreshes()).toBe(0);
    });

    it.each(["{Escape}", "scrim"])("is kept by %s", async (how) => {
      const drop = vi.spyOn(api, "deletePost");
      render(<PostRow post={mine} collapsible={false} />);
      await userEvent.click(button("delete"));
      // a stray press of a key answers nothing
      expect(screen.getByRole("slider", { name: "slide to delete" })).toHaveFocus();
      await userEvent.keyboard("{Enter} ");
      if (how === "scrim") await userEvent.click(document.querySelector(".pop__scrim")!);
      else await userEvent.keyboard(how);
      expect(screen.queryByText("Delete this entry?")).toBeNull();
      expect(drop).not.toHaveBeenCalled();
    });
  });
});

describe("an operator's controls", () => {
  const op = () => reader(profile({ username: "opal", operator: true }));
  const placed = (over: { featured: boolean; pinned: boolean }) =>
    vi.spyOn(api, "placePost").mockResolvedValue(post(over));
  const shown = (p = post()) =>
    render(
      <>
        <PostRow post={p} collapsible={false} />
        <Toaster />
      </>,
    );
  const named = () =>
    [...document.querySelectorAll(".post__acts button")].map((b) => b.textContent);

  it("are not for anybody else, the author included", () => {
    const { rerender } = render(<PostRow post={post({ author: "ann" })} collapsible={false} />);
    expect(named()).toEqual(["delete"]);
    rerender(<PostRow post={post()} collapsible={false} />);
    expect(document.querySelector(".post__acts")).toBeNull();
  });

  it("are not offered to a reader signed out", () => {
    reader(null);
    render(<PostRow post={post()} collapsible={false} />);
    expect(screen.queryByRole("button", { name: "put on home" })).toBeNull();
  });

  it("say what can be done from where it is", () => {
    op();
    const { rerender } = render(<PostRow post={post()} collapsible={false} />);
    expect(named()).toEqual(["delete", "put on home"]);
    rerender(<PostRow post={post({ featured: true })} collapsible={false} />);
    expect(named()).toEqual(["delete", "pin to home", "take off home"]);
    rerender(<PostRow post={post({ featured: true, pinned: true })} collapsible={false} />);
    expect(named()).toEqual(["delete", "unpin", "take off home"]);
  });

  it.each([
    [
      { featured: false, pinned: false },
      "put on home",
      { home: true, pinned: false },
      { featured: true, pinned: false },
      "Put on the home page",
      ["pin to home", "take off home"],
    ],
    [
      { featured: true, pinned: false },
      "pin to home",
      { home: true, pinned: true },
      { featured: true, pinned: true },
      "Pinned to the home page",
      ["unpin", "take off home"],
    ],
    [
      { featured: true, pinned: true },
      "unpin",
      { home: true, pinned: false },
      { featured: true, pinned: false },
      "Unpinned",
      ["pin to home", "take off home"],
    ],
    [
      { featured: true, pinned: true },
      "take off home",
      { home: false, pinned: false },
      { featured: false, pinned: false },
      "Taken off the home page",
      ["put on home"],
    ],
  ])("from %o, %s asks for %o and says so", async (from, press, asked, got, said, after) => {
    op();
    const send = placed(got);
    shown(post(from));
    await userEvent.click(button(press));
    expect(send).toHaveBeenCalledExactlyOnceWith("AOJ-B029", asked);
    expect(await screen.findByText(said)).toBeInTheDocument();
    // the buttons follow straight away, before the list is fetched again
    expect(named()).toEqual(["delete", ...after]);
    expect(refreshes()).toBe(1);
  });

  it("wait while it is being placed", async () => {
    op();
    const going = later<ReturnType<typeof post>>();
    vi.spyOn(api, "placePost").mockReturnValue(going.promise);
    shown();
    await userEvent.click(button("put on home"));
    expect(button("put on home")).toBeDisabled();
    going.answer(post({ featured: true }));
    expect(await screen.findByRole("button", { name: "pin to home" })).toBeEnabled();
  });

  it("say why it was not placed, and leave it where it was", async () => {
    op();
    vi.spyOn(api, "placePost").mockRejectedValue(new ApiError(403, "only an operator can do that"));
    shown();
    await userEvent.click(button("put on home"));
    expect(await screen.findByText("only an operator can do that")).toBeInTheDocument();
    expect(named()).toEqual(["delete", "put on home"]);
    expect(refreshes()).toBe(0);
  });
});

describe("PostList", () => {
  const list = pageOf(
    [post({ code: "AOJ-B002", title: "Two" }), post({ code: "AOJ-B001", title: "One" })],
    {
      authors: [
        { handle: "ann", count: 3 },
        { handle: "bob", count: 2 },
      ],
    },
  );
  const titles = () => [...document.querySelectorAll(".row__title")].map((e) => e.textContent);
  const open = () => [...document.querySelectorAll('.row[aria-expanded="true"]')].map((e) => e.id);

  it("lists them as they came", () => {
    render(<PostList posts={list} linked={[]} />, { wrapper: cached() });
    expect(titles()).toEqual(["Two", "One"]);
    expect(open()).toEqual([]);
  });

  it("has the reset come on the left of the sort, which stays where it was pressed", async () => {
    visit("/blog?sort=top");
    render(<PostList posts={list} linked={[]} />, { wrapper: cached() });
    const end = screen.getByRole("button", { name: "newest" }).closest<HTMLElement>(".bar__end")!;
    expect(within(end).getAllByRole("button").map((b) => b.textContent)).toEqual(["reset", "newest", "oldest", "top"]);
  });

  it("opens what the address names, and puts in the address what is opened", async () => {
    visit("/blog?author=bob&read=b001");
    render(<PostList posts={list} linked={[]} />, { wrapper: cached() });
    expect(open()).toEqual(["entry-b001"]);
    await userEvent.click(screen.getByText("Two"));
    expect(here()).toBe("/blog?author=bob&read=b001&read=b002");
    await userEvent.click(screen.getByText("One"));
    expect(here()).toBe("/blog?author=bob&read=b002");
    expect(open()).toEqual(["entry-b002"]);
    // which the server need not hear of
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("puts an entry on the home page without losing the reader's place, with others open", async () => {
    reader(profile({ username: "opal", operator: true }));
    vi.spyOn(api, "placePost").mockResolvedValue(post({ code: "AOJ-B001", title: "One", featured: true }));
    visit("/blog?page=2");
    render(<PostList posts={list} linked={[]} />, { wrapper: cached() });
    // opened in the page only: the router never heard of either
    await userEvent.click(screen.getByText("Two"));
    await userEvent.click(screen.getByText("One"));
    expect(router.replace).not.toHaveBeenCalled();
    const one = document.getElementById("entry-b001")!;
    await userEvent.click(await within(one).findByRole("button", { name: "put on home" }));
    // fetched again at the address as it really is, and never with a scroll
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledExactlyOnceWith("/blog?page=2&read=b002&read=b001", { scroll: false }),
    );
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("brings a linked entry into view, wherever in the list it would be", () => {
    visit("/blog?read=b900");
    const into = vi.spyOn(Element.prototype, "scrollIntoView");
    render(<PostList posts={list} linked={[post({ code: "AOJ-B900", title: "Far" })]} />, { wrapper: cached() });
    expect(titles()).toEqual(["Far", "Two", "One"]);
    expect(open()).toEqual(["entry-b900"]);
    expect(into.mock.contexts).toEqual([document.getElementById("entry-b900")]);
  });

  it("sorts and turns pages from a clean start", async () => {
    visit("/blog?author=bob&page=2&read=b001");
    render(<PostList posts={{ ...list, page: 2, pages: 3, total: 50 }} linked={[]} />, { wrapper: cached() });
    await userEvent.click(button("top"));
    expect(here()).toBe("/blog?author=bob&sort=top");
    await userEvent.click(button("3"));
    expect(here()).toBe("/blog?author=bob&sort=top&page=3");
    await userEvent.click(button("newest"));
    expect(here()).toBe("/blog?author=bob");
    await userEvent.click(button("← prev"));
    expect(here()).toBe("/blog?author=bob");
  });

  it("narrows to one author", async () => {
    visit("/blog?page=2");
    render(<PostList posts={list} linked={[]} />, { wrapper: cached() });
    await userEvent.click(button(/^any/));
    await userEvent.click(screen.getByRole("option", { name: /bob/ }));
    expect(here()).toBe("/blog?author=bob");
  });

  it("does not believe any old sort", () => {
    visit("/blog?sort=sideways");
    render(<PostList posts={list} linked={[]} />, { wrapper: cached() });
    expect(button("newest")).toHaveAttribute("data-on", "true");
  });

  it("offers to carry on with a draft the account keeps", async () => {
    reader(profile());
    vi.spyOn(api, "draft").mockResolvedValue({ title: "Half", body: "", saved: "2026-01-10T10:00:00Z" });
    render(<PostList posts={list} linked={[]} />, { wrapper: cached() });
    const carryOn = await screen.findByRole("link", { name: "continue draft" });
    expect(carryOn).toHaveAttribute("href", "/blog/new");
    // it is the filled one; a new entry is beside it, and would cost the draft
    expect(carryOn).toHaveAttribute("data-on", "true");
    expect(button("new entry")).not.toHaveAttribute("data-on", "true");
    const drop = vi.spyOn(api, "dropDraft").mockResolvedValue(true as never);
    await userEvent.click(button("new entry"));
    expect(screen.getByText(/“Half” will be discarded/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    expect(drop).not.toHaveBeenCalled();
    await userEvent.click(button("new entry"));
    await slide("discard and start");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/blog/new"));
    expect(drop).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "write entry" })).toBeVisible();
  });

  it("says so when there is nothing", async () => {
    const { rerender } = render(<PostList posts={pageOf([])} linked={[]} />, { wrapper: cached() });
    expect(screen.getByText("Nothing has been written yet.")).toBeInTheDocument();
    visit("/blog?author=cat");
    rerender(<PostList posts={pageOf([])} linked={[]} />);
    expect(screen.getByText("No entries match those filters.")).toBeInTheDocument();
    await userEvent.click(button("clear filters"));
    expect(here()).toBe("/blog");
  });
});

/** The home feed, with a cache of its own as the site's layout gives it one. */
function feed(page: PostPage) {
  const client = makeQueryClient();
  client.setDefaultOptions({ queries: { retry: false, staleTime: 30_000 } });
  const view = (p: PostPage) => (
    <QueryClientProvider client={client}>
      <FeaturedFeed posts={p} />
    </QueryClientProvider>
  );
  const shown = render(view(page));
  return { rerender: (p: PostPage) => shown.rerender(view(p)), unmount: shown.unmount };
}

describe("FeaturedFeed", () => {
  beforeEach(() => {
    vi.spyOn(api, "draft").mockResolvedValue({ title: "", body: "", saved: null });
    vi.stubGlobal("fetch", graphFetch(request => Response.json(request.operationName === "homeSummary" ? { authored: false, pending: false, unsolved: null, draft: false } : [])));
  });

  it("keeps featured titles in order and centers the current one where possible", async () => {
    const entries = Array.from({ length: 7 }, (_, i) =>
      post({ code: `AOJ-B00${i + 1}`, title: `Entry ${i + 1}` }));
    const second = pageOf(entries.slice(5), { total: 7, page: 2, pages: 2 });
    const fetch = vi.spyOn(api, "homeIndex").mockResolvedValue(second);
    feed(pageOf(entries.slice(0, 5), { total: 7, pages: 2 }));
    const index = within(screen.getByRole("navigation", { name: "Featured posts" }));
    const links = () => index.getAllByRole("link").map(a => a.getAttribute("href"));
    expect(index.queryByRole("button")).toBeNull();
    const firstFive = entries.slice(0, 5).map((_, i) => `#entry-b00${i + 1}`);
    const current = () => index.getByRole("link", { current: "location" });
    expect(links()).toEqual(firstFive);
    expect(current()).toBe(index.getAllByRole("link")[0]);

    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(5000);
    document.querySelectorAll(".row--post").forEach((row, i) =>
      vi.spyOn(row, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, 78 + i * 800 - window.scrollY, 800, 800))
    );
    const scrollToPost = (i: number) => {
      vi.spyOn(window, "scrollY", "get").mockReturnValue(i * 800);
      fireEvent.scroll(window);
    };
    scrollToPost(2);
    expect(links()).toEqual(firstFive);
    expect(current()).toBe(index.getAllByRole("link")[2]);
    scrollToPost(4);
    await index.findByRole("link", { name: "Entry 7" });
    expect(links()).toEqual(["#entry-b003", "#entry-b004", "#entry-b005", "/?page=2#entry-b006", "/?page=2#entry-b007"]);
    expect(current()).toHaveAttribute("href", "#entry-b005");
    scrollToPost(1);
    expect(links()).toEqual(firstFive);
    expect(current()).toHaveAttribute("href", "#entry-b002");
    expect(fetch).toHaveBeenCalledExactlyOnceWith(2);
    expect(document.getElementById("entry-b001")).toBeInTheDocument();
  });

  it("keeps the last post at the bottom on a short final page", async () => {
    const entries = Array.from({ length: 6 }, (_, i) =>
      post({ code: `AOJ-B00${i + 1}`, title: `Entry ${i + 1}` }));
    vi.spyOn(api, "homeIndex").mockResolvedValue(pageOf(entries.slice(0, 5), { total: 6, pages: 2 }));
    feed(pageOf(entries.slice(5), { total: 6, page: 2, pages: 2 }));
    const index = within(screen.getByRole("navigation", { name: "Featured posts" }));
    expect(await index.findByRole("link", { name: "Entry 2" })).toHaveAttribute("href", "/#entry-b002");
    const links = index.getAllByRole("link");
    expect(links).toHaveLength(5);
    expect(links[4]).toHaveAttribute("aria-current", "location");
    expect(links[4]).toHaveAttribute("href", "#entry-b006");
  });

  it("suggests actions for the viewer and offers to continue an existing draft", async () => {
    vi.stubGlobal("fetch", graphFetch(() => Response.json({ authored: false, pending: false, unsolved: null, draft: true })));
    feed(pageOf([]));
    const actions = within(screen.getByRole("navigation", { name: "Suggested actions" }));
    expect(actions.getByRole("link", { name: "Set a profile picture" })).toHaveAttribute("href", "/profile?edit=1");
    expect(await actions.findByRole("link", { name: "Problemsetting walkthrough" })).toHaveAttribute("href", "/help/problems#walkthrough");
    expect(await actions.findByRole("link", { name: "Continue your draft" })).toHaveAttribute("href", "/blog/new");
  });

  it("replaces completed suggestions and keeps walkthrough progress separate by account", async () => {
    localStorage.setItem(ownKey("seen-problem-walkthrough", "ann"), "1");
    reader(profile({ avatar: "/avatar.png" }));
    feed(pageOf([]));
    const actions = within(screen.getByRole("navigation", { name: "Suggested actions" }));
    expect(actions.getAllByRole("link").map(a => a.getAttribute("href"))).toEqual([
      "/problemset?sort=solved", "/labs", "/blog/new",
    ]);
    reader(profile({ username: "bob" }));
    expect(await actions.findByRole("link", { name: "Problemsetting walkthrough" })).toBeVisible();
    expect(actions.getByRole("link", { name: "Set a profile picture" })).toBeVisible();
  });

  it("uses authored problems and unsolved attempts even in a fresh browser", async () => {
    reader(profile({ username: "ann", avatar: "/avatar.png" }));
    vi.stubGlobal("fetch", graphFetch(request => {
      expect(request.operationName).toBe("homeSummary");
      return Response.json({ authored: true, pending: false, unsolved: "AOJ-P003", draft: false });
    }));
    feed(pageOf([]));
    const actions = within(screen.getByRole("navigation", { name: "Suggested actions" }));
    expect(await actions.findByRole("link", { name: "View your problems" })).toHaveAttribute("href", "/profile?tab=problems");
    expect(await actions.findByRole("link", { name: "Try P003 again" })).toHaveAttribute("href", "/problemset/p003");
    expect(actions.queryByText("Problemsetting walkthrough")).toBeNull();
    expect(actions.queryByText("Try P002 again")).toBeNull();
  });

  it("points a setter to pending work instead of the walkthrough", async () => {
    vi.stubGlobal("fetch", graphFetch(request => Response.json(request.operationName === "homeSummary"
      ? { authored: true, pending: true, unsolved: null, draft: false } : [])));
    feed(pageOf([]));
    const actions = within(screen.getByRole("navigation", { name: "Suggested actions" }));
    expect(await actions.findByRole("link", { name: "Check problems awaiting approval" })).toHaveAttribute("href", "/profile?tab=problems");
    expect(actions.queryByText("Problemsetting walkthrough")).toBeNull();
  });

  it("suggests public destinations for guests without requesting a draft", () => {
    reader(null);
    feed(pageOf([]));
    const actions = within(screen.getByRole("navigation", { name: "Suggested actions" }));
    expect(actions.getAllByRole("link").map(a => a.getAttribute("href"))).toEqual([
      "/help/problems#walkthrough", "/problemset?sort=solved", "/blog?sort=top",
    ]);
    expect(api.draft).not.toHaveBeenCalled();
  });

  it("shows entries in full, with their comments folded", () => {
    feed(pageOf([post({ comments: 4 })]));
    expect(screen.getByText("First words.")).toBeInTheDocument();
    expect(button("4 comments")).toHaveAttribute("aria-expanded", "false");
    expect(api.thread).not.toHaveBeenCalled();
  });

  it("finds another member by handle without a profile section", async () => {
    reader(profile({ username: "opal" }));
    const users = vi.spyOn(api, "users").mockResolvedValue([
      { handle: "alice", firstName: "Alice", lastName: "", avatar: null },
      { handle: "alex", firstName: "Alex", lastName: "", avatar: null },
    ]);
    feed(pageOf([]));
    expect(screen.queryByText("Your profile")).toBeNull();
    await userEvent.type(screen.getByRole("combobox"), "@AL");
    await screen.findByText("@alice");
    expect(users).toHaveBeenCalledWith("al", 20);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(router.push).toHaveBeenCalledWith("/profile/alex");
  });

  it("lets guests search, including when Enter precedes the response", async () => {
    reader(null);
    vi.spyOn(api, "users").mockResolvedValue([{ handle: "cat", firstName: "", lastName: "", avatar: null }]);
    feed(pageOf([]));
    expect(screen.queryByText("Your profile")).toBeNull();
    await userEvent.type(screen.getByRole("combobox"), "cat{Enter}");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/profile/cat"));
  });

  it("starts a new page at the top once its posts arrive", async () => {
    const scroll = vi.spyOn(window, "scrollTo");
    const entries = Array.from({ length: 6 }, (_, i) => post({ code: `AOJ-B00${i + 1}` }));
    const next = pageOf(entries.slice(5), { page: 2, pages: 2, total: 6 });
    vi.spyOn(api, "homeIndex").mockResolvedValue(next);
    const { rerender } = feed(pageOf(entries.slice(0, 5), { pages: 2, total: 6 }));
    await userEvent.click(button("next →"));
    expect(here()).toBe("/?page=2");
    expect(scroll).not.toHaveBeenCalled();
    rerender(next);
    expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: "instant" });
  });

  it("marks what is pinned, and nothing else", () => {
    feed(
      pageOf([
        post({ code: "AOJ-B001", title: "Held", featured: true, pinned: true }),
        post({ code: "AOJ-B002", title: "Not", featured: true }),
      ]),
    );
    const marks = document.querySelectorAll(".pinmark");
    expect(marks).toHaveLength(1);
    expect(marks[0].closest(".row")).toHaveTextContent("Held");
  });

  it("takes in the page the server renders again", () => {
    const { rerender } = feed(pageOf([post({ title: "Before" })]));
    rerender(pageOf([post({ title: "After" })]));
    expect(screen.getByText("After", { selector: ".row__title" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "After" })).toHaveAttribute("href", "#entry-b029");
    expect(screen.queryByText("Before")).toBeNull();
  });

  describe("as entries are pinned, unpinned and deleted", () => {
    beforeEach(() => reader(profile({ username: "opal", operator: true })));

    const a = post({ code: "AOJ-B001", title: "First", featured: true });
    const b = post({ code: "AOJ-B002", title: "Second", featured: true });
    const row = (title: string) =>
      [...document.querySelectorAll<HTMLElement>(".row")].find((r) => r.textContent?.includes(title))!;
    const placing = (title: string) =>
      [...row(title).querySelectorAll<HTMLButtonElement>(".post__acts button")].filter((b) => b.textContent !== "delete");
    const rows = () => [...document.querySelectorAll(".row .row__title")].map((t) => t.textContent);
    const press = (title: string, name: string) => userEvent.click(within(row(title)).getByRole("button", { name }));

    it.each([
      [{ pinned: false }, "pin to home", { home: true, pinned: true }, "Pinned to the home page"],
      [{ pinned: true }, "unpin", { home: true, pinned: false }, "Unpinned"],
      [{ pinned: true }, "take off home", { home: false, pinned: false }, "Taken off the home page"],
    ])("from %o, %s loads the whole page again from its top, and says so there once", async (from, name, asked, said) => {
      const reload = vi.spyOn(wholePage, "reloadFromTop").mockImplementation(() => {});
      const fetched = vi.spyOn(api, "homePage");
      const send = vi.spyOn(api, "placePost").mockResolvedValue({ ...b, ...asked, featured: asked.home });
      const { unmount } = feed(pageOf([a, { ...b, ...from }]));
      await press("Second", name);
      await waitFor(() => expect(reload).toHaveBeenCalledOnce());
      expect(send).toHaveBeenCalledExactlyOnceWith("AOJ-B002", asked);
      // nothing more to press on it while the page goes, and nothing fetched in it
      expect(placing("Second").map((x) => x.disabled)).toEqual([true, true]);
      expect(fetched).not.toHaveBeenCalled();
      expect(refreshes()).toBe(0);
      // the page that comes says what was done, and the one after that does not
      unmount();
      const again = render(<Toaster />);
      expect(await screen.findByText(said)).toBeInTheDocument();
      again.unmount();
      forgetToasts();
      render(<Toaster />);
      expect(screen.queryByText(said)).toBeNull();
    });

    it("loads nothing again when it is refused, and says why", async () => {
      const reload = vi.spyOn(wholePage, "reloadFromTop").mockImplementation(() => {});
      vi.spyOn(api, "placePost").mockRejectedValue(new ApiError(403, "only an operator can do that"));
      feed(pageOf([a, b]));
      await press("Second", "pin to home");
      await screen.findByText("only an operator can do that");
      expect(reload).not.toHaveBeenCalled();
      expect(placing("Second").map((x) => x.disabled)).toEqual([false, false]);
    });

    it("fetches the list itself again after a delete, not the page", async () => {
      reader(profile({ username: "bob", operator: false }));
      vi.spyOn(api, "deletePost").mockResolvedValue(undefined);
      const fetched = vi.spyOn(api, "homePage").mockResolvedValue(pageOf([b]));
      feed(pageOf([a, b]));
      await press("First", "delete");
      const first = document.querySelectorAll<HTMLElement>(".row")[0];
      expect(within(first).getByRole("slider")).toBeVisible();
      await slide("delete");
      await waitFor(() => expect(fetched).toHaveBeenCalled());
      expect(rows()).toEqual(["Second"]);
      expect(refreshes()).toBe(0);
    });
  });

  it("says so when there is nothing", () => {
    feed(pageOf([]));
    expect(screen.getByText("Nothing is featured yet.")).toBeInTheDocument();
  });
});

describe("long entry previews", () => {
  it("shows a capped featured preview with a non-prefetched link to the standalone page", () => {
    const request = vi.spyOn(api, "post");
    render(<PostRow post={post({ body: "First ten thousand characters...", truncated: true })} collapsible={false} />);
    expect(screen.getByText("First ten thousand characters...")).toBeVisible();
    expect(screen.getByRole("link", { name: "read more" })).toHaveAttribute("href", "/blog/b029");
    expect(screen.getByRole("link", { name: "A title" })).toHaveAttribute("href", "/blog/b029");
    for (const name of ["read more", "A title"]) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    expect(request).not.toHaveBeenCalled();
  });

  it("expands a long list entry inline with only its capped body, and keeps it when folded", async () => {
    const request = vi.spyOn(api, "post").mockResolvedValue(post({ body: "Long preview...", truncated: true }));
    render(<PostRow post={head({ truncated: true })} />);
    const row = document.getElementById("entry-b029")!;
    const title = () => userEvent.click(screen.getByText("A title"));
    expect(row).toHaveAttribute("aria-expanded", "false");
    expect(request).not.toHaveBeenCalled();
    await title();
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByRole("link", { name: "read more" })).toHaveAttribute("href", "/blog/b029");
    expect(screen.getByRole("link", { name: "read more" })).toHaveAttribute("target", "_blank");
    expect(screen.getByText("Long preview...")).toBeVisible();
    await title();
    expect(row).toHaveAttribute("aria-expanded", "false");
    await title();
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(request).toHaveBeenCalledExactlyOnceWith("AOJ-B029", true);
  });

  it("uses the capped preview already supplied to a pre-opened long row", () => {
    const request = vi.spyOn(api, "post");
    render(<PostRow post={post({ body: "Long preview...", truncated: true })} open />);
    expect(within(document.querySelector<HTMLElement>(".post")!).getByText("Long preview...")).toBeVisible();
    expect(screen.getByRole("link", { name: "read more" })).toHaveAttribute("target", "_blank");
    expect(request).not.toHaveBeenCalled();
  });

  it("displays the standalone entry without a back to blog button", () => {
    render(<SinglePost post={post({ body: "Complete entry." })} />);
    expect(screen.getByText("Complete entry.")).toBeVisible();
    expect(screen.queryByRole("link", { name: /back to blog/i })).not.toBeInTheDocument();
  });
});

it("opens only a capped preview if the entry grew past the limit after the list was rendered", async () => {
  const request = vi.spyOn(api, "post").mockResolvedValue(post({ body: "Now a long preview...", truncated: true }));
  render(<PostRow post={head()} />);
  await userEvent.click(screen.getByText("A title"));
  expect(await screen.findByRole("link", { name: "read more" })).toHaveAttribute("href", "/blog/b029");
  expect(screen.getByText("Now a long preview...")).toBeVisible();
  expect(request).toHaveBeenCalledExactlyOnceWith("AOJ-B029", true);
});
