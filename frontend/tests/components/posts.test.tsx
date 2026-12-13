import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeaturedFeed } from "@/components/FeaturedFeed";
import { PostList } from "@/components/PostList";
import { PostRow } from "@/components/PostRow";
import { Toaster } from "@/components/ui/Toast";
import { QueryClientProvider } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import type { PostPage } from "@/lib/content";
import { makeQueryClient } from "@/lib/query";
import { refreshes, router, visit } from "../navigation";
import { comment, head, later, pageOf, post, profile, reader } from "../things";

beforeEach(() => {
  reader(profile());
  vi.spyOn(api, "thread").mockResolvedValue([]);
});

const here = () => window.location.pathname + window.location.search;
const button = (name: string | RegExp) => screen.getByRole("button", { name });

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

  it("opens with its comments folded, and fetches them only when they are opened", async () => {
    vi.mocked(api.thread).mockResolvedValue([comment()]);
    render(<PostRow post={post({ comments: 2 })} />);
    await userEvent.click(screen.getByText("A title"));
    expect(await screen.findByRole("button", { name: "2 comments" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("A remark.")).toBeNull();
    expect(api.thread).not.toHaveBeenCalled();
    await userEvent.click(button("2 comments"));
    await screen.findByText("A remark.");
    expect(api.thread).toHaveBeenCalledExactlyOnceWith("AOJ-B029");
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

    it("shows its opening words, and asks for nothing until it is opened", () => {
      const ask = vi.spyOn(api, "post");
      render(<PostRow post={head({ excerpt: "To begin with", comments: 2 })} />);
      expect(screen.getByText("To begin with")).toBeInTheDocument();
      expect(ask).not.toHaveBeenCalled();
      expect(document.querySelector(".post")).toBeNull();
    });

    it("fetches the rest the first time it is opened, and only then", async () => {
      const whole = later<ReturnType<typeof post>>();
      const ask = vi.spyOn(api, "post").mockReturnValue(whole.promise);
      render(<PostRow post={head()} />);
      await title();
      expect(ask).toHaveBeenCalledExactlyOnceWith("AOJ-B029");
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
      const asked = screen.getByText("Delete this entry?").closest<HTMLElement>(".cfm")!;
      await userEvent.click(within(asked).getByRole("button", { name: "delete" }));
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
      await userEvent.click(screen.getAllByRole("button", { name: "delete" }).at(-1)!);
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
      await userEvent.click(screen.getAllByRole("button", { name: "delete" }).at(-1)!);
      await screen.findByText("the server fell over");
      expect(screen.getByText(mine.title)).toBeInTheDocument();
      expect(button("delete")).toBeEnabled();
    });

    it.each(["{Escape}", "keep it", "scrim"])("is kept by %s", async (how) => {
      const drop = vi.spyOn(api, "deletePost");
      render(<PostRow post={mine} collapsible={false} />);
      await userEvent.click(button("delete"));
      // the answer that keeps it is the one a stray Enter would press
      expect(button("keep it")).toHaveFocus();
      if (how === "scrim") await userEvent.click(document.querySelector(".pop__scrim")!);
      else if (how === "keep it") await userEvent.click(button(how));
      else await userEvent.keyboard(how);
      expect(screen.queryByText("Delete this entry?")).toBeNull();
      expect(drop).not.toHaveBeenCalled();
    });

    it("says why it was not deleted", async () => {
      vi.spyOn(api, "deletePost").mockRejectedValue(new ApiError(0, "could not reach the server"));
      render(<PostRow post={mine} collapsible={false} />);
      await userEvent.click(button("delete"));
      await userEvent.click(screen.getAllByRole("button", { name: "delete" }).at(-1)!);
      await screen.findByText("could not reach the server");
      expect(refreshes()).toBe(0);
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
    expect(named()).toEqual(["put on home"]);
    rerender(<PostRow post={post({ featured: true })} collapsible={false} />);
    expect(named()).toEqual(["pin to home", "take off home"]);
    rerender(<PostRow post={post({ featured: true, pinned: true })} collapsible={false} />);
    expect(named()).toEqual(["unpin", "take off home"]);
  });

  it("sit beside an operator's own edit and delete", () => {
    reader(profile({ username: "bob", operator: true }));
    render(<PostRow post={post()} collapsible={false} />);
    expect(screen.getByRole("link", { name: "edit" })).toBeInTheDocument();
    expect(named()).toEqual(["delete", "put on home"]);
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
    expect(named()).toEqual(after);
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
    expect(named()).toEqual(["put on home"]);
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
    render(<PostList posts={list} linked={[]} />);
    expect(titles()).toEqual(["Two", "One"]);
    expect(open()).toEqual([]);
  });

  it("opens what the address names, and puts in the address what is opened", async () => {
    visit("/blog?author=bob&read=b001");
    render(<PostList posts={list} linked={[]} />);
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
    render(<PostList posts={list} linked={[]} />);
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
    render(<PostList posts={list} linked={[post({ code: "AOJ-B900", title: "Far" })]} />);
    expect(titles()).toEqual(["Far", "Two", "One"]);
    expect(open()).toEqual(["entry-b900"]);
    expect(into.mock.contexts).toEqual([document.getElementById("entry-b900")]);
  });

  it("sorts and turns pages from a clean start", async () => {
    visit("/blog?author=bob&page=2&read=b001");
    render(<PostList posts={{ ...list, page: 2, pages: 3, total: 50 }} linked={[]} />);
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
    render(<PostList posts={list} linked={[]} />);
    await userEvent.click(button(/^any/));
    await userEvent.click(screen.getByRole("option", { name: /bob/ }));
    expect(here()).toBe("/blog?author=bob");
  });

  it("does not believe any old sort", () => {
    visit("/blog?sort=sideways");
    render(<PostList posts={list} linked={[]} />);
    expect(button("newest")).toHaveAttribute("data-on", "true");
  });

  it("says so when there is nothing", async () => {
    const { rerender } = render(<PostList posts={pageOf([])} linked={[]} />);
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
  return { rerender: (p: PostPage) => shown.rerender(view(p)) };
}

describe("FeaturedFeed", () => {
  it("shows entries in full, with their comments folded", () => {
    feed(pageOf([post({ comments: 4 })]));
    expect(screen.getByText("First words.")).toBeInTheDocument();
    expect(button("4 comments")).toHaveAttribute("aria-expanded", "false");
    expect(api.thread).not.toHaveBeenCalled();
  });

  it("turns pages in the address", async () => {
    feed(pageOf([post()], { pages: 2, total: 9 }));
    await userEvent.click(button("next →"));
    expect(here()).toBe("/?page=2");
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
    expect(screen.getByText("After")).toBeInTheDocument();
  });

  describe("as an operator pins and unpins", () => {
    // jsdom lays nothing out: each row stands 500px below the one before it
    beforeEach(() => {
      vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
        return ((this as HTMLElement).hidden ? [] : [{}]) as unknown as DOMRectList;
      });
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        const row = this.closest(".row");
        const at = row ? [...row.parentElement!.children].indexOf(row) : 0;
        return { top: 100 + at * 500 } as DOMRect;
      });
      reader(profile({ username: "opal", operator: true }));
    });
    afterEach(() => vi.restoreAllMocks());

    const a = post({ code: "AOJ-B001", title: "First", featured: true });
    const b = post({ code: "AOJ-B002", title: "Second", featured: true });
    /** The rows, top to bottom, with a pin where one is marked. */
    const rows = () =>
      [...document.querySelectorAll(".row")].map(
        (r) => `${r.querySelector(".row__title")?.textContent}${r.querySelector(".pinmark") ? " 📌" : ""}`,
      );
    const press = (title: string, name: RegExp | string) =>
      userEvent.click(
        within([...document.querySelectorAll<HTMLElement>(".row")].find((r) => r.textContent?.includes(title))!)
          .getByRole("button", { name }),
      );

    it("puts it at the top at once and takes the reader there, then fetches the list itself, not the page", async () => {
      const top = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
      const scroll = vi.spyOn(window, "scrollBy");
      const list = later<PostPage>();
      const fetched = vi.spyOn(api, "homePage").mockReturnValue(list.promise);
      vi.spyOn(api, "placePost").mockResolvedValueOnce({ ...b, pinned: true });
      feed(pageOf([a, b]));
      await press("Second", "pin to home");
      await waitFor(() => expect(rows()).toEqual(["Second 📌", "First"]));
      expect(top).toHaveBeenCalledExactlyOnceWith(0, 0);
      expect(fetched).toHaveBeenCalledWith(1);
      // the list comes saying the same: nothing moves again
      await act(async () => list.answer(pageOf([{ ...b, pinned: true }, a])));
      expect(rows()).toEqual(["Second 📌", "First"]);
      expect(top).toHaveBeenCalledTimes(1);
      expect(scroll).not.toHaveBeenCalled();
      expect(refreshes()).toBe(0);
    });

    it("follows it back down when it is unpinned, once the list says where", async () => {
      const top = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
      const scroll = vi.spyOn(window, "scrollBy");
      vi.spyOn(api, "homePage").mockResolvedValue(pageOf([a, b]));
      vi.spyOn(api, "placePost").mockResolvedValueOnce({ ...b, pinned: false });
      feed(pageOf([{ ...b, pinned: true }, a]));
      await press("Second", "unpin");
      await waitFor(() => expect(rows()).toEqual(["First", "Second"]));
      expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 500);
      expect(top).not.toHaveBeenCalled();
      expect(refreshes()).toBe(0);
    });

    it("leaves everything where it was when it is refused", async () => {
      const top = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
      const scroll = vi.spyOn(window, "scrollBy");
      const fetched = vi.spyOn(api, "homePage");
      vi.spyOn(api, "placePost").mockRejectedValue(new ApiError(403, "only an operator can do that"));
      feed(pageOf([a, b]));
      await press("Second", "pin to home");
      await screen.findByText("only an operator can do that");
      expect(rows()).toEqual(["First", "Second"]);
      expect(scroll).not.toHaveBeenCalled();
      expect(top).not.toHaveBeenCalled();
      expect(fetched).not.toHaveBeenCalled();
    });

    it("keeps the list on screen when fetching it again fails, and never loads the whole page again", async () => {
      vi.spyOn(window, "scrollTo").mockImplementation(() => {});
      vi.spyOn(api, "homePage").mockRejectedValue(new ApiError(0, "could not reach the server; try again"));
      vi.spyOn(api, "placePost").mockResolvedValueOnce({ ...b, pinned: true });
      feed(pageOf([a, b]));
      await press("Second", "pin to home");
      await waitFor(() => expect(api.homePage).toHaveBeenCalled());
      await waitFor(() => expect(button("unpin")).toBeEnabled());
      expect(rows()).toEqual(["Second 📌", "First"]);
      expect(router.replace).not.toHaveBeenCalled();
      expect(router.push).not.toHaveBeenCalled();
    });

    it("shows the latest list when an older answer comes after it", async () => {
      vi.spyOn(window, "scrollTo").mockImplementation(() => {});
      const first = later<PostPage>();
      const second = later<PostPage>();
      vi.spyOn(api, "homePage").mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      vi.spyOn(api, "placePost")
        .mockResolvedValueOnce({ ...a, pinned: true })
        .mockResolvedValueOnce({ ...b, pinned: true });
      feed(pageOf([a, b]));
      await press("First", "pin to home");
      await press("Second", "pin to home");
      await act(async () => second.answer(pageOf([{ ...b, pinned: true }, { ...a, pinned: true }])));
      // the first answer, from before the second pin, is not shown over it
      await act(async () => first.answer(pageOf([{ ...a, pinned: true }, b])));
      expect(rows()).toEqual(["Second 📌", "First 📌"]);
    });

    it("fetches the list itself again after a delete, not the page", async () => {
      reader(profile({ username: "bob", operator: false }));
      vi.spyOn(api, "deletePost").mockResolvedValue(undefined);
      const fetched = vi.spyOn(api, "homePage").mockResolvedValue(pageOf([b]));
      feed(pageOf([a, b]));
      await press("First", "delete");
      const first = document.querySelectorAll<HTMLElement>(".row")[0];
      await userEvent.click(within(first).getAllByRole("button", { name: "delete" }).at(-1)!);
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
