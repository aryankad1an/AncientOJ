import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FeaturedFeed } from "@/components/FeaturedFeed";
import { PostList } from "@/components/PostList";
import { PostRow } from "@/components/PostRow";
import { Toaster } from "@/components/ui/Toast";
import { ApiError, api } from "@/lib/api";
import type { Post } from "@/lib/content";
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

describe("FeaturedFeed", () => {
  it("shows entries in full, with their comments folded", () => {
    render(<FeaturedFeed posts={pageOf([post({ comments: 4 })])} />);
    expect(screen.getByText("First words.")).toBeInTheDocument();
    expect(button("4 comments")).toHaveAttribute("aria-expanded", "false");
    expect(api.thread).not.toHaveBeenCalled();
  });

  it("turns pages in the address", async () => {
    render(<FeaturedFeed posts={pageOf([post()], { pages: 2, total: 9 })} />);
    await userEvent.click(button("next →"));
    expect(here()).toBe("/?page=2");
  });

  /** The rows, top to bottom: title, and whether it is marked pinned. */
  const rows = () =>
    [...document.querySelectorAll(".row")].map(
      (r) => `${r.querySelector(".row__title")?.textContent}${r.querySelector(".pinmark") ? " 📌" : ""}`,
    );

  const held = post({ code: "AOJ-B001", title: "Held", featured: true, pinned: true });
  const not = post({ code: "AOJ-B002", title: "Not", featured: true });

  it("heads the page with what is pinned, and leaves it in its place as well, marked both times", () => {
    render(<FeaturedFeed posts={pageOf([not, held])} pinned={[held]} />);
    expect(rows()).toEqual(["Held 📌", "Not", "Held 📌"]);
    expect(screen.getAllByText("pinned")).toHaveLength(2);
  });

  it("shows the pins on the first page only", () => {
    render(<FeaturedFeed posts={pageOf([held], { page: 2, pages: 2, total: 9 })} pinned={[]} />);
    expect(rows()).toEqual(["Held 📌"]);
  });

  describe("as an operator pins and unpins", () => {
    beforeEach(() => reader(profile({ username: "opal", operator: true })));
    const a = post({ code: "AOJ-B001", title: "First", featured: true });
    const b = post({ code: "AOJ-B002", title: "Second", featured: true });
    /** a button of the row at `i`, counted from the top */
    const pressIn = (i: number, name: string | RegExp) =>
      userEvent.click(within(document.querySelectorAll<HTMLElement>(".row")[i]).getByRole("button", { name }));

    it("puts a copy at the top at once, and leaves the entry where it was, marked", async () => {
      const told = later<Post>();
      vi.spyOn(api, "placePost").mockReturnValue(told.promise);
      const { rerender } = render(<FeaturedFeed posts={pageOf([a, b])} pinned={[]} />);
      await pressIn(1, "pin to home");
      // nothing moves until the server agrees
      expect(rows()).toEqual(["First", "Second"]);
      await act(async () => told.answer({ ...b, pinned: true }));
      expect(rows()).toEqual(["Second 📌", "First", "Second 📌"]);
      expect(refreshes()).toBe(1);
      // the lists come again saying the same: nothing moves
      rerender(<FeaturedFeed posts={pageOf([a, { ...b, pinned: true }])} pinned={[{ ...b, pinned: true }]} />);
      expect(rows()).toEqual(["Second 📌", "First", "Second 📌"]);
    });

    it("puts the latest pin first", async () => {
      vi.spyOn(api, "placePost").mockResolvedValue({ ...a, pinned: true });
      const pinnedB = { ...b, pinned: true };
      render(<FeaturedFeed posts={pageOf([a, pinnedB])} pinned={[pinnedB]} />);
      expect(rows()).toEqual(["Second 📌", "First", "Second 📌"]);
      await pressIn(1, "pin to home");
      await waitFor(() => expect(rows()).toEqual(["First 📌", "Second 📌", "First 📌", "Second 📌"]));
    });

    it("takes the copy away at once when it is unpinned, from either", async () => {
      const pinnedB = { ...b, pinned: true };
      vi.spyOn(api, "placePost").mockResolvedValue({ ...b, pinned: false });
      render(<FeaturedFeed posts={pageOf([a, pinnedB])} pinned={[pinnedB]} />);
      await pressIn(2, "unpin");
      await waitFor(() => expect(rows()).toEqual(["First", "Second"]));
      expect(screen.queryByText("pinned")).toBeNull();
    });

    it("has both copies say the same, whichever was pressed", async () => {
      const pinnedB = { ...b, pinned: true };
      vi.spyOn(api, "placePost").mockResolvedValue({ ...b, pinned: false });
      render(<FeaturedFeed posts={pageOf([pinnedB])} pinned={[pinnedB]} />);
      expect(screen.getAllByRole("button", { name: "unpin" })).toHaveLength(2);
      await pressIn(0, "unpin");
      await waitFor(() => expect(rows()).toEqual(["Second"]));
      expect(screen.getByRole("button", { name: "pin to home" })).toBeInTheDocument();
    });

    it("leaves everything where it was when it is refused", async () => {
      vi.spyOn(api, "placePost").mockRejectedValue(new ApiError(403, "only an operator can do that"));
      render(<FeaturedFeed posts={pageOf([a, b])} pinned={[]} />);
      await pressIn(1, "pin to home");
      await screen.findByText("only an operator can do that");
      expect(rows()).toEqual(["First", "Second"]);
    });

    it("gives each copy its own comment box, and one vote between them", async () => {
      const pinnedB = { ...b, pinned: true, comments: 0, up: 3, down: 0, vote: 0 as const };
      const vote = vi.spyOn(api, "vote").mockResolvedValue({ up: 4, down: 0, vote: 1 });
      render(<FeaturedFeed posts={pageOf([pinnedB])} pinned={[pinnedB]} />);
      const [top, inPlace] = document.querySelectorAll<HTMLElement>(".row");
      await userEvent.click(within(inPlace).getByRole("button", { name: "add comment" }));
      expect(within(inPlace).queryAllByLabelText("Comment").length).toBeGreaterThan(0);
      expect(within(top).queryAllByLabelText("Comment")).toHaveLength(0);
      await userEvent.click(within(top).getByRole("button", { name: /^Upvote/ }));
      await waitFor(() => expect(within(inPlace).getByRole("button", { name: /^Upvote/ })).toHaveAccessibleName("Upvote · 4"));
      expect(within(top).getByRole("button", { name: /^Upvote/ })).toHaveAccessibleName("Upvote · 4");
      expect(vote).toHaveBeenCalledTimes(1);
    });
  });

  describe("keeps the entry under the pointer as the page changes round it", () => {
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
    const inPlace = () => [...document.querySelectorAll<HTMLElement>(".row")].at(-1)!;

    it("as its copy joins the top, and as it leaves", async () => {
      const scroll = vi.spyOn(window, "scrollBy");
      vi.spyOn(api, "placePost").mockResolvedValueOnce({ ...b, pinned: true });
      render(<FeaturedFeed posts={pageOf([a, b])} pinned={[]} />);
      await userEvent.click(within(inPlace()).getByRole("button", { name: "pin to home" }));
      // a row came in above it: the page goes down with it
      await waitFor(() => expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 500));

      vi.mocked(api.placePost).mockResolvedValueOnce({ ...b, pinned: false });
      await userEvent.click(within(inPlace()).getByRole("button", { name: "unpin" }));
      await waitFor(() => expect(scroll).toHaveBeenLastCalledWith(0, -500));
    });

    it("but not when it was refused", async () => {
      const scroll = vi.spyOn(window, "scrollBy");
      vi.spyOn(api, "placePost").mockRejectedValue(new ApiError(403, "only an operator can do that"));
      render(<FeaturedFeed posts={pageOf([a, b])} pinned={[]} />);
      await userEvent.click(within(inPlace()).getByRole("button", { name: "pin to home" }));
      await screen.findByText("only an operator can do that");
      expect(scroll).not.toHaveBeenCalled();
    });
  });

  it("says so when there is nothing", () => {
    render(<FeaturedFeed posts={pageOf([])} />);
    expect(screen.getByText("Nothing is featured yet.")).toBeInTheDocument();
  });
});
