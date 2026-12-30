import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { FeaturedFeed } from "@/components/FeaturedFeed";
import { BarButton } from "@/components/ui/BarButton";
import { Composer } from "@/components/ui/Composer";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { useFileSource } from "@/components/ui/FileDrop";
import { useCommentDraft } from "@/lib/comments";
import { homeKey, makeQueryClient } from "@/lib/query";
import { useCase, useSubmission } from "@/lib/submissions";
import { graphFetch } from "../graph";
import { cached, later, pageOf, post } from "../things";

vi.mock("@/components/ui/MarkdownEditor", () => import("../things"));
afterEach(() => { vi.useRealTimers(); });

it("does not execute a confirmation disabled during its delay", async () => {
  vi.useFakeTimers();
  const action = vi.fn();
  const view = (disabled?: string) => <ConfirmButton onConfirm={action} disabled={disabled}>remove</ConfirmButton>;
  const { rerender } = render(view());
  fireEvent.click(screen.getByRole("button", { name: "remove" }));
  fireEvent.keyDown(screen.getByRole("slider"), { key: "End" });
  rerender(view("wait"));
  rerender(view());
  await act(() => vi.advanceTimersByTimeAsync(400));
  expect(action).not.toHaveBeenCalled();
  expect(screen.queryByRole("slider")).toBeNull();
});

it("shows a pressed button is at work until it is done, and is not pressed twice", async () => {
  vi.useFakeTimers();
  const work = later<void>();
  const action = vi.fn(() => work.promise);
  render(<BarButton on onClick={action}>save</BarButton>);
  const button = screen.getByRole("button", { name: "save" });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(action).toHaveBeenCalledTimes(1);
  expect(button).toHaveAttribute("aria-busy", "true");
  expect(button).toHaveAttribute("data-busy");
  // an answer that comes at once is still seen to have been worked for
  await act(async () => { work.answer(); });
  expect(button).not.toHaveAttribute("aria-busy");
  expect(button).toHaveAttribute("data-busy");
  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(button).not.toHaveAttribute("data-busy");
  fireEvent.click(button);
  expect(action).toHaveBeenCalledTimes(2);
});

it("shows on the button that asked what a confirmed action is still doing", async () => {
  const work = later<void>();
  render(<ConfirmButton onConfirm={() => work.promise}>remove</ConfirmButton>);
  const button = screen.getByRole("button", { name: "remove" });
  fireEvent.click(button);
  expect(button).not.toHaveAttribute("aria-busy");
  fireEvent.keyDown(screen.getByRole("slider"), { key: "End" });
  await waitFor(() => expect(button).toHaveAttribute("aria-busy", "true"));
  expect(screen.queryByRole("slider")).toBeNull();
  await act(async () => { work.answer(); });
  expect(button).not.toHaveAttribute("aria-busy");
});

it.each([false, true])("ignores an older file result, rejected = %s", async (reject) => {
  const pending = later<string>();
  const old = new File(["1"], "old.py");
  const next = new File(["2"], "new.py");
  Object.assign(old, { text: () => pending.promise });
  Object.assign(next, { text: async () => "2" });
  const onLoad = vi.fn();
  const { result } = renderHook(() => useFileSource({ onLoad, maxBytes: 4096, accept: [".py"] }));
  await act(async () => {
    const loading = result.current.take(old, "submit");
    await result.current.take(next, "load");
    if (reject) pending.refuse(new Error("read failed"));
    else pending.answer("1");
    await loading;
  });
  expect(onLoad).toHaveBeenCalledExactlyOnceWith({ name: "new.py", text: "2", intent: "load" });
  expect(result.current.error).toBeNull();
});

it("puts nothing in the editor from a file too long or not text, and says which", async () => {
  const onLoad = vi.fn();
  const { result } = renderHook(() => useFileSource({ onLoad, maxBytes: 1024, accept: [".py"] }));
  const give = (name: string, text: string) =>
    act(() => result.current.take(Object.assign(new File([text], name), { text: async () => text }), "load"));
  await give("long.py", "x".repeat(1025));
  expect(result.current.error).toBe("long.py is 2 kB — the limit is 1 kB");
  await give("a.out", "\u007fELF\u0000");
  expect(result.current.error).toBe("a.out is not a text file");
  expect(onLoad).not.toHaveBeenCalled();
});

it("reports a failed draft write and clears the warning after a successful retry", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("full"); });
  function Note() {
    const draft = useCommentDraft("storage-failure");
    return <Composer label="My note" most={100} value={draft.text} onChange={draft.set} saved={draft.saved}
      onDiscard={draft.clear} onSubmit={() => {}} />;
  }
  render(<Note />);
  const box = screen.getByLabelText("My note");
  fireEvent.change(box, { target: { value: "draft" } });
  expect(screen.getByText("draft not saved")).toBeVisible();
  expect(box).toHaveValue("draft");
  expect(localStorage.getItem("storage-failure")).toBeNull();
  fireEvent.change(box, { target: { value: "retry" } });
  expect(screen.getByText("draft saved")).toBeVisible();
  expect(localStorage.getItem("storage-failure")).toContain("retry");
});

it("uses newer server data on remount but preserves a later client update", () => {
  const client = makeQueryClient();
  const view = (title: string, at: number) => (
    <QueryClientProvider client={client}>
      <FeaturedFeed posts={pageOf([post({ title })])} requestedAt={at} />
    </QueryClientProvider>
  );
  const now = Date.now();
  render(view("First title", now - 500)).unmount();
  render(view("Revised title", now - 250));
  expect(screen.getByText("Revised title")).toBeVisible();
  expect(screen.queryByText("First title")).toBeNull();
  const local = pageOf([post({ title: "Local update" })]);
  client.setQueryData(homeKey(local.page), local);
  const old = render(view("Superseded", now - 100));
  expect(old.container).toHaveTextContent("Local update");
});

it("refreshes reports and cases after a rejudge, keeping the source", async () => {
  const wrapper = cached();
  let verdict = "WA";
  const fetch = vi.fn(graphFetch(({ operationName }) => Response.json(
    operationName === "submissionReport" ? { cases: [{ verdict }] }
      : operationName === "submissionCase" ? { output: verdict } : "source",
  )));
  vi.stubGlobal("fetch", fetch);
  const get = () => renderHook(() => ({
    report: useSubmission("7", "report"), detail: useCase("7", 1, true), source: useSubmission("7", "source"),
  }), { wrapper });
  const first = get();
  await waitFor(() => expect(first.result.current.detail.data?.output).toBe("WA"));
  first.unmount();
  verdict = "AC";
  const next = get();
  await waitFor(() => expect(next.result.current.report.data?.cases[0].verdict).toBe("AC"));
  expect(next.result.current.detail.data?.output).toBe("AC");
  expect(next.result.current.source.data).toBe("source");
  expect(fetch).toHaveBeenCalledTimes(5);
});

it("keeps the whole of a text that is too long, and sends it only once it fits", () => {
  const send = vi.fn();
  function Note() {
    const [text, setText] = useState("");
    return <Composer label="Long note" noun="note" most={20} value={text} onChange={setText} onSubmit={send} />;
  }
  render(<Note />);
  const box = screen.getByLabelText("Long note");
  const type = (value: string) => {
    fireEvent.change(box, { target: { value } });
    fireEvent.keyDown(box, { key: "Enter", metaKey: true });
  };
  type("x".repeat(23));
  expect(box).toHaveValue("x".repeat(23));
  expect(screen.getByText("3 over the limit of 20 characters")).toBeVisible();
  expect(send).not.toHaveBeenCalled();
  type("x".repeat(19));
  expect(screen.getByText(/1 character left/)).toBeVisible();
  expect(send).toHaveBeenCalledExactlyOnceWith("x".repeat(19));
});
