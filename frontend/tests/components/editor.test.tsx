import { act, fireEvent, renderHook, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { usePostDraft } from "@/lib/posts";
import { PostEditor } from "@/components/PostEditor";
import { Toaster } from "@/components/ui/Toast";
import { ApiError, api, type Draft } from "@/lib/api";
import { LIMITS } from "@/lib/limits";
import { router, visit } from "../navigation";
import { button, cached, later, post, profile, reader, slide } from "../things";

vi.mock("@/components/ui/MarkdownEditor", () => import("../things"));

const NONE: Draft = { title: "", body: "", saved: null };
const kept = (title: string, body: string): Draft => ({ title, body, saved: "2026-01-10T10:00:00Z" });

let saveDraft: MockInstance<typeof api.saveDraft>;

beforeEach(() => {
  reader(profile());
  vi.spyOn(api, "draft").mockResolvedValue(NONE);
  saveDraft = vi.spyOn(api, "saveDraft").mockImplementation(async (w) => kept(w.title, w.body));
});

const open = (entry?: ReturnType<typeof post>) =>
  render(
    <>
      <PostEditor handle="ann" entry={entry} />
      <Toaster />
    </>,
    { wrapper: cached() },
  );
/** A new entry, once the account has answered with the draft there is. */
const opened = async () => {
  open();
  await screen.findByLabelText("Entry title");
};

const title = () => screen.getByLabelText("Entry title");
const body = () => screen.getByLabelText("Entry body");
const says = () => document.querySelector("[role=status].mono.dim")?.textContent;

describe("a new entry", () => {
  beforeEach(() => visit("/blog/new"));

  it("leaves a title as written: the system's autocorrect is off", async () => {
    await opened();
    expect(title()).toHaveAttribute("autocorrect", "off");
  });

  it("says only which part is missing", async () => {
    await opened();
    expect(screen.getByText("title missing · body missing")).toBeInTheDocument();
    expect(button("publish entry")).toBeDisabled();
    await userEvent.type(title(), "   ");
    expect(screen.getByText("title missing · body missing")).toBeInTheDocument();
    await userEvent.type(title(), "T");
    expect(screen.getByText("body missing")).toBeInTheDocument();
    await userEvent.clear(title());
    await userEvent.type(body(), "B");
    expect(screen.getByText("title missing")).toBeInTheDocument();
    await userEvent.type(title(), "T");
    expect(screen.getByText(/^ready · publishing as ann/)).toBeInTheDocument();
    expect(button("publish entry")).toBeEnabled();
  });

  it("cannot be published while its body is too long", async () => {
    await opened();
    await userEvent.type(title(), "T");
    fireEvent.change(body(), { target: { value: "x".repeat(LIMITS.entry.body + 1) } });
    expect(screen.getByText("the body is 1 over the limit of 100,000 characters")).toBeInTheDocument();
    expect(button("publish entry")).toBeDisabled();
    fireEvent.change(body(), { target: { value: "x".repeat(LIMITS.entry.body) } });
    expect(button("publish entry")).toBeEnabled();
  });

  it("is kept in the account once typing pauses, and says only that", async () => {
    await opened();
    expect(says()).toBe("");
    await userEvent.type(title(), "Two");
    expect(says()).toBe("saving draft…");
    expect(saveDraft).not.toHaveBeenCalled();
    await waitFor(() => expect(says()).toBe("draft saved"));
    // one save for the whole word, not one a letter
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith({ title: "Two", body: "" });
  });

  it("says so when the draft could not be kept", async () => {
    saveDraft.mockRejectedValue(new ApiError(0, "could not reach the server; try again"));
    await opened();
    await userEvent.type(title(), "T");
    await waitFor(() => expect(says()).toBe("draft not saved"));
  });

  it("sends what could not be sent once there is a connection, without another key pressed", async () => {
    saveDraft.mockRejectedValueOnce(new ApiError(0, "could not reach the server; try again"));
    await opened();
    await userEvent.type(title(), "T");
    await waitFor(() => expect(says()).toBe("draft not saved"));
    fireEvent(window, new Event("online"));
    await waitFor(() => expect(says()).toBe("draft saved"));
    expect(saveDraft).toHaveBeenLastCalledWith({ title: "T", body: "" });
    expect(localStorage.getItem("aoj:of:ann:post-draft")).toBeNull();
  });

  it("has what never got there when the page is next opened, unless the account's is newer", async () => {
    vi.mocked(api.draft).mockResolvedValue(kept("Old", ""));
    saveDraft.mockRejectedValue(new ApiError(0, "could not reach the server; try again"));
    const first = open();
    await waitFor(() => expect(title()).toHaveValue("Old"));
    await userEvent.type(title(), "er");
    await waitFor(() => expect(says()).toBe("draft not saved"));
    first.unmount();
    saveDraft.mockImplementation(async (w) => kept(w.title, w.body));
    const second = open();
    await waitFor(() => expect(title()).toHaveValue("Older"));
    second.unmount();

    localStorage.setItem("aoj:of:ann:post-draft", JSON.stringify({ title: "Stale", body: "", at: Date.parse("2026-01-09T10:00:00Z") }));
    open();
    await waitFor(() => expect(title()).toHaveValue("Old"));
  });

  it("saves the draft at once when asked", async () => {
    await opened();
    expect(button("save draft")).toBeDisabled();
    await userEvent.type(body(), "Words");
    await userEvent.click(button("save draft"));
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith({ title: "", body: "Words" });
    expect(await screen.findByText("Draft saved")).toBeInTheDocument();
    expect(says()).toBe("draft saved");
  });

  it("is published, and the draft goes", async () => {
    const publish = vi.spyOn(api, "publish").mockResolvedValue(post({ code: "AOJ-B031", title: "T" }));
    await opened();
    await userEvent.type(title(), "  T  ");
    await userEvent.type(body(), "Some words");
    await userEvent.click(button("publish entry"));
    await screen.findByText("Published · B031");
    expect(screen.getByText("Published B031")).toBeInTheDocument();
    expect(publish).toHaveBeenCalledExactlyOnceWith({ title: "T", body: "Some words" });
    // what was typed went first, so nothing lands after the entry and brings the draft back
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith({ title: "  T  ", body: "Some words" });
    expect(saveDraft.mock.invocationCallOrder[0]).toBeLessThan(publish.mock.invocationCallOrder[0]);
    expect(screen.getByRole("link", { name: "read it on the blog" })).toHaveAttribute("href", "/blog?read=b031");
    expect(router.refresh).toHaveBeenCalled();
    await userEvent.click(button("write another"));
    expect(title()).toHaveValue("");
    expect(body()).toHaveValue("");
  });

  it("is published from the keyboard", async () => {
    const publish = vi.spyOn(api, "publish").mockResolvedValue(post());
    await opened();
    await userEvent.type(body(), "B{Meta>}{Enter}{/Meta}");
    expect(publish).not.toHaveBeenCalled();
    await userEvent.type(title(), "T");
    await userEvent.type(body(), "{Control>}{Enter}{/Control}");
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
  });

  it("is not published twice", async () => {
    const publish = vi.spyOn(api, "publish").mockReturnValue(later<ReturnType<typeof post>>().promise);
    await opened();
    await userEvent.type(title(), "T");
    await userEvent.type(body(), "B{Meta>}{Enter}{Enter}{/Meta}");
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    expect(button("publish entry")).toBeDisabled();
    await userEvent.type(body(), "{Meta>}{Enter}{/Meta}");
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it("keeps the draft, and says why, when it is refused", async () => {
    vi.spyOn(api, "publish").mockRejectedValue(new ApiError(422, "title: too long"));
    await opened();
    await userEvent.type(title(), "T");
    await userEvent.type(body(), "B");
    await userEvent.click(button("publish entry"));
    await screen.findByText("title: too long");
    expect([title(), body()].map((e) => (e as HTMLTextAreaElement).value)).toEqual(["T", "B"]);
  });

  it("keeps the draft through signing in again", async () => {
    vi.spyOn(api, "publish").mockRejectedValue(new ApiError(401, "sign in first"));
    await opened();
    await userEvent.type(title(), "T");
    await userEvent.type(body(), "B");
    await userEvent.click(button("publish entry"));
    await waitFor(() => expect(window.location.pathname).toBe("/signin"));
    expect(window.location.search).toBe("?next=%2Fblog%2Fnew");
    expect(saveDraft).toHaveBeenLastCalledWith({ title: "T", body: "B" });
  });

  it("picks up the account's draft, or throws it away", async () => {
    vi.mocked(api.draft).mockResolvedValue(kept("Kept", "Words"));
    const drop = vi.spyOn(api, "dropDraft").mockResolvedValue();
    await opened();
    expect([title(), body()].map((e) => (e as HTMLTextAreaElement).value)).toEqual(["Kept", "Words"]);
    expect(says()).toBe("draft saved");
    await userEvent.click(button("discard"));
    expect(title()).toHaveValue("Kept");
    await slide("discard");
    expect(title()).toHaveValue("");
    expect(body()).toHaveValue("");
    expect(drop).toHaveBeenCalledTimes(1);
    expect(button("discard")).toBeDisabled();
    expect(says()).toBe("");
  });

  it("shows the draft again when the account could not let it go", async () => {
    vi.mocked(api.draft).mockResolvedValue(kept("Kept", "Words"));
    vi.spyOn(api, "dropDraft").mockRejectedValue(new ApiError(503, "try again shortly"));
    await opened();
    await userEvent.click(button("discard"));
    await slide("discard");
    expect(await screen.findByText("try again shortly")).toBeInTheDocument();
    await waitFor(() => expect(title()).toHaveValue("Kept"));
    expect(body()).toHaveValue("Words");
    // and what is typed next is typed into it
    fireEvent.change(title(), { target: { value: "Kept on" } });
    await userEvent.click(button("save draft"));
    expect(saveDraft).toHaveBeenLastCalledWith({ title: "Kept on", body: "Words" });
    // words not sent yet are the only copy there is
    fireEvent.change(title(), { target: { value: "Kept on and on" } });
    await userEvent.click(button("discard"));
    await slide("discard");
    await waitFor(() => expect(title()).toHaveValue("Kept on and on"));
    expect(says()).toBe("draft not saved");
  });

  it("saves what was just typed when the tab closes, and when the writer goes to another page", async () => {
    const { unmount } = open();
    await screen.findByLabelText("Entry title");
    fireEvent.change(title(), { target: { value: "Half" } });
    fireEvent(window, new Event("pagehide"));
    // a request that outlives its page
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith({ title: "Half", body: "" }, true);
    fireEvent.change(body(), { target: { value: "a word" } });
    unmount();
    // at once, without waiting for the pause to be over
    await act(async () => {});
    expect(saveDraft).toHaveBeenCalledTimes(2);
    expect(saveDraft).toHaveBeenLastCalledWith({ title: "Half", body: "a word" });
    fireEvent(window, new Event("pagehide"));
    expect(saveDraft).toHaveBeenCalledTimes(2);
  });

  it("moves a draft this browser kept into the account", async () => {
    localStorage.setItem("aoj:of:ann:post-draft", JSON.stringify({ title: "Local", body: "words" }));
    await opened();
    await waitFor(() => expect(title()).toHaveValue("Local"));
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith({ title: "Local", body: "words" });
    expect(localStorage.getItem("aoj:of:ann:post-draft")).toBeNull();
  });

  it("is not opened over a draft the account could not be asked for", async () => {
    vi.mocked(api.draft).mockRejectedValueOnce(new ApiError(0, "could not reach the server; try again"));
    open();
    await screen.findByText("The draft could not be fetched.");
    expect(screen.queryByLabelText("Entry title")).toBeNull();
    await userEvent.click(button("try again"));
    expect(await screen.findByLabelText("Entry title")).toBeInTheDocument();
  });

  it("shows the entry as it will be read, maths set", async () => {
    await opened();
    await userEvent.type(title(), "Sums");
    fireEvent.change(body(), { target: { value: "Gauss:\n\n$$\n\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}\n$$" } });
    await userEvent.click(button("preview"));
    expect(screen.queryByLabelText("Entry body")).toBeNull();
    expect(document.querySelector(".row__title")).toHaveTextContent("Sums");
    expect(document.querySelector(".row__lead")).toBeNull();
    expect(screen.getByText("Gauss:")).toBeInTheDocument();
    const set = document.querySelector(".rt__math .katex-display");
    expect(set?.querySelector("math annotation")).toHaveTextContent("\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}");
    expect(document.querySelector(".katex-error")).toBeNull();
    await userEvent.click(button("write"));
    expect(body()).toHaveValue("Gauss:\n\n$$\n\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}\n$$");
  });

  it("has a title of one line, however it is pasted", async () => {
    await opened();
    fireEvent.change(title(), { target: { value: "one\n  two\r\nthree" } });
    expect(title()).toHaveValue("one two three");
    await userEvent.type(title(), "{Enter}");
    expect(title()).toHaveValue("one two three");
  });
});

describe("an entry being changed", () => {
  const entry = post({ author: "ann", title: "Old", body: "Old words" });

  it("starts as it is, and leaves the draft of a new one alone", async () => {
    open(entry);
    expect(title()).toHaveValue("Old");
    await userEvent.type(title(), "er");
    expect(title()).toHaveValue("Older");
    expect(api.draft).not.toHaveBeenCalled();
    expect(saveDraft).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "save draft" })).toBeNull();
  });

  it("is saved, and shown", async () => {
    const save = vi.spyOn(api, "savePost").mockResolvedValue(entry);
    const publish = vi.spyOn(api, "publish");
    open(entry);
    await userEvent.type(body(), " and new");
    await userEvent.click(button("save entry"));
    await waitFor(() => expect(router.push).toHaveBeenCalledExactlyOnceWith("/blog?read=b029"));
    expect(save).toHaveBeenCalledExactlyOnceWith("AOJ-B029", { title: "Old", body: "Old words and new" });
    expect(router.refresh).toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    expect(screen.getByText("Entry saved")).toBeInTheDocument();
  });

  it("is not sent again while the page moves to it", async () => {
    const save = vi.spyOn(api, "savePost").mockResolvedValue(entry);
    open(entry);
    await userEvent.type(body(), "!");
    await userEvent.click(button("save entry"));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    // the next page is still on its way from a slow server
    expect(button("save entry")).toBeDisabled();
    await userEvent.click(button("save entry"));
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("stays on the page with what was typed when it is refused", async () => {
    vi.spyOn(api, "savePost").mockRejectedValue(new ApiError(403, "that is somebody else's writing"));
    open(entry);
    await userEvent.type(body(), "!");
    await userEvent.click(button("save entry"));
    await screen.findByText("that is somebody else's writing");
    expect(body()).toHaveValue("Old words!");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("cannot be saved empty", async () => {
    open(entry);
    await userEvent.clear(body());
    expect(button("save entry")).toBeDisabled();
    expect(screen.getByText("body missing")).toBeInTheDocument();
  });
});

it("locks title and body during publication and unlocks on failure", async () => {
  vi.mocked(api.draft).mockResolvedValue(kept("Old", "Body"));
  const delayed = later<ReturnType<typeof post>>();
  const publish = vi.spyOn(api, "publish").mockReturnValue(delayed.promise);
  await opened();
  fireEvent.click(button("publish entry"));
  await waitFor(() => expect(publish).toHaveBeenCalled());
  expect(title()).toHaveAttribute("readonly");
  fireEvent.change(title(), { target: { value: "New" } });
  fireEvent.change(body(), { target: { value: "Changed" } });
  expect(title()).toHaveValue("Old");
  expect(body()).toHaveValue("Body");
  await act(async () => delayed.refuse(new Error("offline")));
  expect(title()).not.toHaveAttribute("readonly");
});

it("does not put a discarded draft back when its save finishes", async () => {
  const wrapper = cached();
  vi.mocked(api.draft).mockResolvedValue(kept("Old", "Body"));
  const delayed = later<Draft>();
  saveDraft.mockReturnValue(delayed.promise);
  vi.spyOn(api, "dropDraft").mockResolvedValue(undefined);
  const hook = renderHook(() => usePostDraft(), { wrapper });
  await waitFor(() => expect(hook.result.current.value?.title).toBe("Old"));
  await act(async () => { void hook.result.current.save(); });
  await act(async () => {
    const done = hook.result.current.discard();
    delayed.answer(kept("Old", "Body"));
    await done;
  });
  hook.unmount();
  const next = renderHook(() => usePostDraft(), { wrapper });
  expect(next.result.current.value?.title).toBe("");
});

it("loads the next account’s draft without flushing the old account’s typing", async () => {
  const wrapper = cached();
  vi.mocked(api.draft).mockResolvedValueOnce(kept("First", "Body")).mockResolvedValue(kept("Second", "Body"));
  render(<PostEditor handle="ann" />, { wrapper });
  await screen.findByDisplayValue("First");
  fireEvent.change(title(), { target: { value: "Private" } });
  reader(null);
  reader(profile({ username: "bob" }));
  await screen.findByDisplayValue("Second");
  expect(saveDraft).not.toHaveBeenCalled();
});

it("opens on the words that never got there, and does not send them for another account", async () => {
  const wrapper = cached();
  vi.mocked(api.draft).mockResolvedValue(kept("First", "Body"));
  const lost = later<Draft>();
  saveDraft.mockReturnValueOnce(lost.promise);
  const first = render(<PostEditor handle="ann" />, { wrapper });
  await screen.findByDisplayValue("First");
  fireEvent.change(title(), { target: { value: "Offline" } });
  first.unmount();
  await waitFor(() => expect(saveDraft).toHaveBeenCalledTimes(1));
  await act(async () => lost.refuse(new ApiError(0, "could not reach the server; try again")));

  render(<PostEditor handle="ann" />, { wrapper });
  await screen.findByDisplayValue("Offline");
  expect(saveDraft).toHaveBeenLastCalledWith({ title: "Offline", body: "Body" });

  const late = later<Draft>();
  saveDraft.mockReturnValueOnce(late.promise);
  fireEvent.change(title(), { target: { value: "Private" } });
  await waitFor(() => expect(saveDraft).toHaveBeenLastCalledWith({ title: "Private", body: "Body" }));
  const sent = saveDraft.mock.calls.length;
  vi.mocked(api.draft).mockResolvedValue(kept("Second", "Body"));
  reader(null);
  reader(profile({ username: "bob" }));
  await screen.findByDisplayValue("Second");
  await act(async () => late.refuse(new ApiError(0, "could not reach the server; try again")));
  fireEvent(window, new Event("online"));
  fireEvent(window, new Event("pagehide"));
  expect(saveDraft).toHaveBeenCalledTimes(sent);
});
