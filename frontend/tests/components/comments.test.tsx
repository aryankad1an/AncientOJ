import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Comments } from "@/components/ui/Comments";
import { Toaster } from "@/components/ui/Toast";
import { ApiError, api } from "@/lib/api";
import type { Comment } from "@/lib/content";
import { comment, later, profile, reader } from "../things";

vi.mock("@/components/ui/MarkdownEditor", () => import("../things"));

// drafts are remembered by entry, so every test is under a new one
let n = 0;
let entry: string;
beforeEach(() => {
  entry = `AOJ-T${n++}`;
  reader(profile());
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
/** what the toasts say, newest last */
const toasts = () => [...document.querySelectorAll(".toast__text")].map((t) => t.textContent);
const said = () => [...document.querySelectorAll(".cmt__body")].map((e) => e.textContent);
/** One comment, without its replies. */
const row = (text: string) => {
  const li = screen.getByText(text).closest("li")!;
  return within(li.querySelector<HTMLElement>(".cmt__acts")!);
};

/** The thread, opened the way a reader opens it, unless told to leave it shut. */
async function show(list: Comment[], props: Partial<Parameters<typeof Comments>[0]> = {}) {
  const thread = vi.spyOn(api, "thread").mockResolvedValue(list);
  render(
    <>
      <Comments entry={entry} count={list.length} {...props} />
      <Toaster />
    </>,
  );
  if (list.length && props.shown !== false && props.defaultOpen !== false) {
    if (!props.defaultOpen) await press(/^\d+ comments?$/);
    await waitFor(() => expect(said().length).toBeGreaterThan(0));
  }
  return thread;
}

describe("the thread", () => {
  it("starts folded, and is fetched only when it is opened", async () => {
    const thread = vi.spyOn(api, "thread").mockResolvedValue([comment()]);
    render(<Comments entry={entry} count={1} />);
    expect(button("1 comment")).toHaveAttribute("aria-expanded", "false");
    expect(button("Expand all comments")).toBeInTheDocument();
    expect(said()).toEqual([]);
    expect(thread).not.toHaveBeenCalled();
    await press("1 comment");
    await waitFor(() => expect(said()).toEqual(["A remark."]));
    expect(thread).toHaveBeenCalledExactlyOnceWith(entry);
  });

  it("is fetched once it is on screen and open, and once only", async () => {
    const thread = vi.spyOn(api, "thread").mockResolvedValue([comment()]);
    const props = { entry, count: 1 };
    const { rerender } = render(<Comments {...props} shown={false} defaultOpen={false} />);
    expect(thread).not.toHaveBeenCalled();
    rerender(<Comments {...props} shown defaultOpen={false} />);
    expect(thread).not.toHaveBeenCalled();
    await press("1 comment");
    await waitFor(() => expect(said()).toEqual(["A remark."]));
    await press("1 comment");
    await press("1 comment");
    expect(thread).toHaveBeenCalledTimes(1);
  });

  it("keeps waiting on the same answer when it is shut and opened again before it comes", async () => {
    const slow = later<Comment[]>();
    const thread = vi.spyOn(api, "thread").mockReturnValue(slow.promise);
    render(<Comments entry={entry} count={1} />);
    await press("1 comment");
    expect(screen.getByText("Fetching comments")).toBeInTheDocument();
    await press("1 comment");
    await press("1 comment");
    expect(thread).toHaveBeenCalledTimes(1);
    await act(async () => slow.answer([comment()]));
    expect(said()).toEqual(["A remark."]);
  });

  it("is kept when it comes while it is shut, and shown when it is opened", async () => {
    const slow = later<Comment[]>();
    const thread = vi.spyOn(api, "thread").mockReturnValue(slow.promise);
    render(<Comments entry={entry} count={1} />);
    await press("1 comment");
    await press("1 comment");
    await act(async () => slow.answer([comment()]));
    expect(button("1 comment")).toHaveAttribute("aria-expanded", "false");
    await press("1 comment");
    expect(said()).toEqual(["A remark."]);
    expect(thread).toHaveBeenCalledTimes(1);
  });

  it("is not asked for when there is nothing in it", async () => {
    const thread = await show([]);
    expect(thread).not.toHaveBeenCalled();
    expect(screen.getByText("0 comments")).toBeInTheDocument();
  });

  it("can be asked for again when it does not come", async () => {
    const thread = vi.spyOn(api, "thread").mockRejectedValueOnce(new ApiError(500, "no"));
    render(<Comments entry={entry} count={3} />);
    await press("3 comments");
    await screen.findByText("The comments could not be fetched.");
    thread.mockResolvedValue([comment()]);
    await press("try again");
    await waitFor(() => expect(said()).toEqual(["A remark."]));
  });

  it("shows the replies under what they answer", async () => {
    await show([comment({ replies: [comment({ id: "2", body: "An answer.", author: "cat" })] })]);
    const outer = screen.getByText("A remark.").closest("li")!;
    expect(within(outer).getByText("An answer.")).toBeInTheDocument();
    expect(button("2 comments")).toBeInTheDocument();
  });

  it("says how many replies it folds away", async () => {
    await show([comment({ replies: [comment({ id: "2", body: "x" }), comment({ id: "3", body: "y" })] })]);
    await userEvent.click(screen.getAllByRole("button", { name: "Collapse thread by bob" })[0]);
    expect(screen.getByText("2 replies hidden")).toBeInTheDocument();
  });

  it("keeps the place of a deleted comment, with nothing to do to it", async () => {
    await show([
      comment({ author: null, deleted: true, body: "", replies: [comment({ id: "2", body: "Still here." })] }),
    ]);
    expect(said()).toEqual(["Still here."]);
    expect(screen.getByText("deleted")).toBeInTheDocument();
    expect(button("1 comment")).toBeInTheDocument();
    expect(screen.getAllByText("reply")).toHaveLength(1);
  });

  it("links the mentions that are somebody", async () => {
    await show([comment({ body: "hi @ann and @ghost", mentions: ["ann"] })]);
    expect(screen.getByRole("link", { name: "@ann" })).toHaveAttribute("href", "/profile/ann");
    expect(screen.queryByRole("link", { name: "@ghost" })).toBeNull();
  });

  it("shows what is written as text, whatever it is", async () => {
    await show([comment({ body: '<img src=x onerror="alert(1)"><script>alert(1)</script>' })]);
    const body = document.querySelector(".cmt__body")!;
    expect(body.querySelector("img, script")).toBeNull();
    expect(body.textContent).toContain("<script>");
  });
});

describe("adding one", () => {
  it("puts it at the top, and counts it", async () => {
    await show([comment()]);
    const send = vi.spyOn(api, "comment").mockResolvedValue(comment({ id: "9", body: "New.", author: "ann" }));
    await press("add comment");
    await userEvent.type(screen.getByLabelText("Comment"), "  New.  ");
    await press("comment");
    await waitFor(() => expect(said()).toEqual(["New.", "A remark."]));
    expect(send).toHaveBeenCalledExactlyOnceWith(entry, "New.");
    expect(toasts()).toEqual(["Comment posted"]);
    expect(button("2 comments")).toBeInTheDocument();
    expect(screen.queryByLabelText("Comment")).toBeNull();
    // and it is not still there as a draft
    await press("add comment");
    expect(screen.getByLabelText("Comment")).toHaveValue("");
  });

  it("works on the first one", async () => {
    await show([]);
    vi.spyOn(api, "comment").mockResolvedValue(comment({ id: "9", body: "First." }));
    vi.spyOn(api, "thread").mockResolvedValue([comment({ id: "9", body: "First." })]);
    await press("add comment");
    await userEvent.type(screen.getByLabelText("Comment"), "First.");
    await press("comment");
    await waitFor(() => expect(said()).toEqual(["First."]));
  });

  it("brings the rest with it when the thread was shut", async () => {
    await show([comment()], { defaultOpen: false });
    vi.spyOn(api, "comment").mockResolvedValue(comment({ id: "9", body: "New." }));
    vi.spyOn(api, "thread").mockResolvedValue([comment({ id: "9", body: "New." }), comment()]);
    await press("add comment");
    await userEvent.type(screen.getByLabelText("Comment"), "New.");
    await press("comment");
    await waitFor(() => expect(said()).toEqual(["New.", "A remark."]));
    expect(button("Collapse all comments")).toBeInTheDocument();
  });

  it("does not invite sending it twice when it was made but the rest did not come", async () => {
    await show([comment()], { defaultOpen: false });
    const send = vi.spyOn(api, "comment").mockResolvedValue(comment({ id: "9" }));
    vi.spyOn(api, "thread").mockRejectedValue(new ApiError(500, "no"));
    await press("add comment");
    await userEvent.type(screen.getByLabelText("Comment"), "New.");
    await press("comment");
    await screen.findByText("The comments could not be fetched.");
    expect(screen.queryByLabelText("Comment")).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("keeps the words, and says why, when it is refused", async () => {
    await show([]);
    vi.spyOn(api, "comment").mockRejectedValue(new ApiError(422, "body: too long"));
    await press("add comment");
    await userEvent.type(screen.getByLabelText("Comment"), "Words.");
    await press("comment");
    await screen.findByText("body: too long");
    expect(screen.getByLabelText("Comment")).toHaveValue("Words.");
  });

  it("is not sent twice while it is on its way", async () => {
    await show([]);
    const send = vi.spyOn(api, "comment").mockReturnValue(later<Comment>().promise);
    await press("add comment");
    await userEvent.type(screen.getByLabelText("Comment"), "Words.{Meta>}{Enter}{Enter}{/Meta}");
    expect(button("sending…")).toBeDisabled();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("is not sent empty", async () => {
    await show([]);
    const send = vi.spyOn(api, "comment");
    await press("add comment");
    await userEvent.type(screen.getByLabelText("Comment"), "   {Control>}{Enter}{/Control}");
    expect(button("comment")).toBeDisabled();
    expect(send).not.toHaveBeenCalled();
  });

  it("is for members", async () => {
    reader(null);
    await show([]);
    await press("add comment");
    expect(window.location.pathname).toBe("/signin");
    expect(screen.queryByLabelText("Comment")).toBeNull();
  });

  it("keeps a draft through closing the box, until it is thrown away twice over", async () => {
    await show([]);
    await press("add comment");
    await userEvent.type(screen.getByLabelText("Comment"), "Half a{Escape}");
    expect(screen.queryByLabelText("Comment")).toBeNull();
    await press("add comment · draft");
    expect(screen.getByLabelText("Comment")).toHaveValue("Half a");
    const kept = () => document.querySelector(".composer__head [role=status]");
    expect(kept()).toHaveTextContent("draft saved");

    await press("discard");
    await press("keep it");
    expect(screen.getByLabelText("Comment")).toHaveValue("Half a");
    await press("discard");
    await userEvent.click(screen.getAllByRole("button", { name: "discard" }).at(-1)!);
    expect(screen.getByLabelText("Comment")).toHaveValue("");
    expect(kept()).toBeEmptyDOMElement();
    expect(screen.getByText("comment missing")).toBeInTheDocument();
    expect(button("discard")).toBeDisabled();
  });

  it("is read as it will print before it goes, and can be sent from there", async () => {
    await show([]);
    const send = vi.spyOn(api, "comment").mockResolvedValue(comment({ id: "9", body: "**Sure.**" }));
    await press("add comment");
    await userEvent.type(screen.getByLabelText("Comment"), "**Sure.**");
    await press("preview");

    const page = screen.getByRole("group", { name: "Comment, as it will read" });
    expect(page.querySelector("strong")).toHaveTextContent("Sure.");
    // the switch still has the keys
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
    expect(send).toHaveBeenCalledExactlyOnceWith(entry, "**Sure.**");
  });
});

describe("answering one", () => {
  const thread = () => [comment({ id: "1", replies: [comment({ id: "2", body: "Second." })] })];
  const answer = async (to: string, name: string, text: string) => {
    await userEvent.click(row(to).getByRole("button", { name: "reply" }));
    await userEvent.type(screen.getByLabelText(`Reply to ${name}`), text);
    const box = screen.getByLabelText(`Reply to ${name}`).closest<HTMLElement>(".composer")!;
    await userEvent.click(within(box).getByRole("button", { name: "reply" }));
  };

  it("puts it last under what it answers", async () => {
    await show(thread());
    const send = vi
      .spyOn(api, "comment")
      .mockResolvedValue(comment({ id: "3", parent: "1", body: "Third.", author: "ann" }));
    await answer("A remark.", "bob", "Third.");
    await waitFor(() => expect(said()).toEqual(["A remark.", "Second.", "Third."]));
    expect(send).toHaveBeenCalledExactlyOnceWith(entry, "Third.", "1");
    expect(toasts()).toEqual(["Reply posted"]);
  });

  it("goes where the API put it, in a thread as deep as they go", async () => {
    await show(thread());
    vi.spyOn(api, "comment").mockResolvedValue(comment({ id: "3", parent: "1", body: "Third." }));
    await answer("Second.", "bob", "Third.");
    await waitFor(() => expect(said()).toHaveLength(3));
    const second = screen.getByText("Second.").closest("li")!;
    expect(within(second).queryByText("Third.")).toBeNull();
  });

  it("opens one box at a time", async () => {
    await show(thread());
    await press("add comment");
    await userEvent.click(row("Second.").getByRole("button", { name: "reply" }));
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
  });
});

describe("your own", () => {
  const mine = () => [comment({ id: "1", author: "ann", body: "Mine." }), comment({ id: "2" })];

  it("is the only one you can change", async () => {
    await show(mine());
    expect(row("Mine.").getByRole("button", { name: "edit" })).toBeInTheDocument();
    expect(row("A remark.").queryByRole("button", { name: "edit" })).toBeNull();
    expect(row("Mine.").getByRole("button", { name: /^Upvote/ })).toBeDisabled();
    expect(row("A remark.").getByRole("button", { name: /^Upvote/ })).toBeEnabled();
  });

  it("is changed, and keeps its replies", async () => {
    await show([comment({ id: "1", author: "ann", body: "Mine.", replies: [comment({ id: "2" })] })]);
    const save = vi.spyOn(api, "saveComment").mockResolvedValue(
      // what the API answers has no replies in it
      comment({ id: "1", author: "ann", body: "Better.", edited: "2026-01-12T10:00:00Z", replies: [] }),
    );
    await userEvent.click(row("Mine.").getByRole("button", { name: "edit" }));
    const box = screen.getByLabelText("Edit comment");
    await userEvent.clear(box);
    await userEvent.type(box, "Better.");
    await press("save");
    await waitFor(() => expect(said()).toEqual(["Better.", "A remark."]));
    expect(save).toHaveBeenCalledExactlyOnceWith("1", "Better.");
    expect(toasts()).toEqual(["Comment saved"]);
    expect(screen.getByText(/· edited/)).toBeInTheDocument();
  });

  it("stays as it was when the change is dropped or refused", async () => {
    await show(mine());
    vi.spyOn(api, "saveComment").mockRejectedValue(new ApiError(403, "no"));
    await userEvent.click(row("Mine.").getByRole("button", { name: "edit" }));
    await userEvent.type(screen.getByLabelText("Edit comment"), " More");
    await press("save");
    await screen.findByText("no");
    expect(toasts()).toEqual([]);
    await press("close");
    expect(said()).toEqual(["Mine.", "A remark."]);
    expect(row("Mine.").getByRole("button", { name: "edit · draft" })).toBeInTheDocument();
  });

  it("is deleted once it is asked twice", async () => {
    await show(mine());
    const drop = vi.spyOn(api, "deleteComment").mockResolvedValue();
    await userEvent.click(row("Mine.").getByRole("button", { name: "delete" }));
    expect(drop).not.toHaveBeenCalled();
    await press("keep it");
    expect(said()).toHaveLength(2);
    await userEvent.click(row("Mine.").getByRole("button", { name: "delete" }));
    await userEvent.click(screen.getAllByRole("button", { name: "delete" }).at(-1)!);
    await waitFor(() => expect(said()).toEqual(["A remark."]));
    expect(drop).toHaveBeenCalledExactlyOnceWith("1");
    expect(toasts()).toEqual(["Comment deleted"]);
    expect(button("1 comment")).toBeInTheDocument();
  });

  it("is still there when deleting it fails", async () => {
    await show(mine());
    vi.spyOn(api, "deleteComment").mockRejectedValue(new ApiError(0, "could not reach the server"));
    await userEvent.click(row("Mine.").getByRole("button", { name: "delete" }));
    await userEvent.click(screen.getAllByRole("button", { name: "delete" }).at(-1)!);
    await screen.findByText("could not reach the server");
    expect(said()).toHaveLength(2);
  });
});

it("does nothing to a page that has gone by the time the thread comes", async () => {
  const thread = later<Comment[]>();
  vi.spyOn(api, "thread").mockReturnValue(thread.promise);
  const { unmount } = render(<Comments entry={entry} count={1} />);
  unmount();
  await act(async () => thread.answer([comment()]));
});

it("keeps the box somebody is writing in when another entry goes", async () => {
  const row = (code: string) => <Comments key={code} entry={code} count={0} />;
  const { rerender } = render([row(`${entry}a`), row(`${entry}b`)]);
  await userEvent.click(screen.getAllByRole("button", { name: "add comment" })[0]);
  rerender([row(`${entry}a`)]);
  expect(screen.getByLabelText("Comment")).toBeInTheDocument();
});
