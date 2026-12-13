import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PostEditor } from "@/components/PostEditor";
import { Toaster } from "@/components/ui/Toast";
import { ApiError, api } from "@/lib/api";
import { usePostDraft, type PostDraft } from "@/lib/posts";
import { router, visit } from "../navigation";
import { later, post, profile, reader } from "../things";

vi.mock("@/components/ui/MarkdownEditor", () => import("../things"));

const draft = () => renderHook(() => usePostDraft()).result.current;
const write = (words: Partial<PostDraft>) => {
  const { patch } = draft();
  act(() => patch(words));
};

beforeEach(() => {
  reader(profile());
  const { reset } = draft();
  act(reset);
});

const title = () => screen.getByLabelText("Entry title");
const body = () => screen.getByLabelText("Entry body");
const button = (name: string) => screen.getByRole("button", { name });

describe("a new entry", () => {
  beforeEach(() => visit("/blog/new"));

  it("says what it still needs", async () => {
    render(<PostEditor handle="ann" />);
    expect(screen.getByText("still needs a title")).toBeInTheDocument();
    expect(button("publish entry")).toBeDisabled();
    await userEvent.type(title(), "   ");
    expect(screen.getByText("still needs a title")).toBeInTheDocument();
    await userEvent.type(title(), "T");
    expect(screen.getByText("still needs a body")).toBeInTheDocument();
    await userEvent.type(body(), "B");
    expect(screen.getByText(/^ready · published as ann/)).toBeInTheDocument();
    expect(button("publish entry")).toBeEnabled();
  });

  it("is published, and the draft goes", async () => {
    const publish = vi.spyOn(api, "publish").mockResolvedValue(post({ code: "AOJ-B031", title: "T" }));
    render(
      <>
        <PostEditor handle="ann" />
        <Toaster />
      </>,
    );
    await userEvent.type(title(), "  T  ");
    await userEvent.type(body(), "Some words");
    await userEvent.click(button("publish entry"));
    await screen.findByText("Published · B031");
    expect(screen.getByRole("status")).toHaveTextContent("Published B031");
    expect(publish).toHaveBeenCalledExactlyOnceWith({ title: "T", body: "Some words" });
    expect(screen.getByRole("link", { name: "read it on the blog" })).toHaveAttribute("href", "/blog?read=b031");
    expect(draft().value).toEqual({ title: "", body: "" });
    expect(router.refresh).toHaveBeenCalled();
    await userEvent.click(button("write another"));
    expect(title()).toHaveValue("");
  });

  it("is published from the keyboard", async () => {
    const publish = vi.spyOn(api, "publish").mockResolvedValue(post());
    render(<PostEditor handle="ann" />);
    await userEvent.type(body(), "B{Meta>}{Enter}{/Meta}");
    expect(publish).not.toHaveBeenCalled();
    await userEvent.type(title(), "T");
    await userEvent.type(body(), "{Control>}{Enter}{/Control}");
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
  });

  it("is not published twice", async () => {
    const publish = vi.spyOn(api, "publish").mockReturnValue(later<ReturnType<typeof post>>().promise);
    render(<PostEditor handle="ann" />);
    await userEvent.type(title(), "T");
    await userEvent.type(body(), "B{Meta>}{Enter}{Enter}{/Meta}");
    expect(button("sending…")).toBeDisabled();
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("keeps the draft, and says why, when it is refused", async () => {
    vi.spyOn(api, "publish").mockRejectedValue(new ApiError(422, "title: too long"));
    render(<PostEditor handle="ann" />);
    await userEvent.type(title(), "T");
    await userEvent.type(body(), "B");
    await userEvent.click(button("publish entry"));
    await screen.findByText("title: too long");
    expect(draft().value).toEqual({ title: "T", body: "B" });
  });

  it("keeps the draft through signing in again", async () => {
    vi.spyOn(api, "publish").mockRejectedValue(new ApiError(401, "sign in first"));
    render(<PostEditor handle="ann" />);
    await userEvent.type(title(), "T");
    await userEvent.type(body(), "B");
    await userEvent.click(button("publish entry"));
    await waitFor(() => expect(window.location.pathname).toBe("/signin"));
    expect(window.location.search).toBe("?next=%2Fblog%2Fnew");
    expect(draft().value).toEqual({ title: "T", body: "B" });
  });

  it("picks up a draft, or throws it away", async () => {
    write({ title: "Kept", body: "Words" });
    render(<PostEditor handle="ann" />);
    expect([title(), body()].map((e) => (e as HTMLTextAreaElement).value)).toEqual(["Kept", "Words"]);
    await userEvent.click(button("discard"));
    expect(title()).toHaveValue("Kept");
    await userEvent.click(screen.getAllByRole("button", { name: "discard" }).at(-1)!);
    expect(title()).toHaveValue("");
    expect(body()).toHaveValue("");
    expect(button("discard")).toBeDisabled();
  });

  it("has a title of one line, however it is pasted", async () => {
    render(<PostEditor handle="ann" />);
    fireEvent.change(title(), { target: { value: "one\n  two\r\nthree" } });
    expect(title()).toHaveValue("one two three");
    await userEvent.type(title(), "{Enter}");
    expect(title()).toHaveValue("one two three");
  });
});

describe("an entry being changed", () => {
  const entry = post({ author: "ann", title: "Old", body: "Old words" });

  it("starts as it is, and leaves the draft of a new one alone", async () => {
    write({ title: "Unfinished" });
    render(<PostEditor handle="ann" entry={entry} />);
    expect(title()).toHaveValue("Old");
    await userEvent.type(title(), "er");
    expect(title()).toHaveValue("Older");
    expect(draft().value.title).toBe("Unfinished");
  });

  it("is saved, and shown", async () => {
    const save = vi.spyOn(api, "savePost").mockResolvedValue(entry);
    const publish = vi.spyOn(api, "publish");
    render(
      <>
        <PostEditor handle="ann" entry={entry} />
        <Toaster />
      </>,
    );
    await userEvent.type(body(), " and new");
    await userEvent.click(button("save entry"));
    await waitFor(() => expect(router.push).toHaveBeenCalledExactlyOnceWith("/blog?read=b029"));
    expect(save).toHaveBeenCalledExactlyOnceWith("AOJ-B029", { title: "Old", body: "Old words and new" });
    expect(router.refresh).toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Entry saved");
  });

  it("is not sent again while the page moves to it", async () => {
    const save = vi.spyOn(api, "savePost").mockResolvedValue(entry);
    render(<PostEditor handle="ann" entry={entry} />);
    await userEvent.type(body(), "!");
    await userEvent.click(button("save entry"));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    // the next page is still on its way from a slow server
    expect(button("saved")).toBeDisabled();
    await userEvent.click(button("saved"));
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("stays on the page with what was typed when it is refused", async () => {
    vi.spyOn(api, "savePost").mockRejectedValue(new ApiError(403, "that is somebody else's writing"));
    render(<PostEditor handle="ann" entry={entry} />);
    await userEvent.type(body(), "!");
    await userEvent.click(button("save entry"));
    await screen.findByText("that is somebody else's writing");
    expect(body()).toHaveValue("Old words!");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("cannot be saved empty", async () => {
    render(<PostEditor handle="ann" entry={entry} />);
    await userEvent.clear(body());
    expect(button("save entry")).toBeDisabled();
    expect(screen.getByText("still needs a body")).toBeInTheDocument();
  });

  it("can be left as it was", () => {
    render(<PostEditor handle="ann" entry={entry} />);
    expect(screen.getByRole("link", { name: "cancel" })).toHaveAttribute("href", "/blog?read=b029");
  });
});
