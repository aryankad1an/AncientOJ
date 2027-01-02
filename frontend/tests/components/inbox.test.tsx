import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApprovalsView } from "@/components/Approvals";
import { AlertsView, ChatsView, InboxBar, THREAD_POLL, ThreadView } from "@/components/Inbox";
import { Masthead, UNREAD_POLL } from "@/components/Masthead";
import { PersonView } from "@/components/ProfileView";
import { useMentions } from "@/components/ui/MentionMenu";
import { ApiError, api, type Alert, type Chat, type Message, type Waiting, type Who } from "@/lib/api";
import { refreshUnread } from "@/lib/inbox";
import type { FullProblem } from "@/lib/content";
import { graphFetch } from "../graph";
import { router, visit } from "../navigation";
import { button, cached, comment, later, pageOf, post, profile, reader, slide } from "../things";

vi.mock("@/components/ui/MarkdownEditor", () => import("../things"));

const who = (handle: string, over: Partial<Who> = {}): Who => ({
  handle,
  firstName: handle[0].toUpperCase() + handle.slice(1),
  lastName: "",
  avatar: null,
  ...over,
});

const alert = (over: Partial<Alert> = {}): Alert => ({
  id: "1",
  kind: "comment",
  actor: who("bob"),
  post: "AOJ-B007",
  title: "Round seven",
  comment: "9",
  excerpt: "Nice round.",
  date: "2026-12-01T10:00:00Z",
  read: false,
  ...over,
});

const line = (id: string, body: string, mine = false): Message => ({
  id,
  mine,
  body,
  date: "2026-12-01T10:00:00Z",
});


beforeEach(() => {
  reader(profile({ username: "ann" }));
  vi.spyOn(api, "unread").mockResolvedValue({ alerts: 0, messages: 0, approvals: 0 });
});

/* ----------------------------------------------------------------- mentions */

/** A plain box with the mention menu, standing in for the live editor's text. */
function Box() {
  const [src, setSrc] = useState("");
  const m = useMentions((from, to, text) => setSrc((s) => s.slice(0, from) + text + s.slice(to)));
  return (
    <>
      <textarea
        aria-label="text"
        value={src}
        onChange={(e) => {
          setSrc(e.target.value);
          m.look(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => m.key(e)}
      />
      {m.menu}
    </>
  );
}

describe("the mention menu", () => {
  const box = () => screen.getByLabelText("text") as HTMLTextAreaElement;
  const options = () => screen.queryAllByRole("option").map((o) => o.textContent);

  beforeEach(() => {
    // a caret on screen to hang the menu under
    vi.spyOn(window, "getSelection").mockReturnValue({
      rangeCount: 1,
      getRangeAt: () => ({ getBoundingClientRect: () => ({ left: 40, bottom: 100 }) }),
    } as unknown as Selection);
  });

  it("opens on the @ itself, narrows as letters follow, and puts the one chosen in", async () => {
    const ask = vi.spyOn(api, "users").mockImplementation(async (q) =>
      q ? [who("aryan"), who("arya", { lastName: "Stark" })] : [who("ann"), who("aryan"), who("bob")],
    );
    render(<Box />);
    await userEvent.type(box(), "hi @");
    await waitFor(() => expect(options()).toEqual(["@annAnn", "@aryanAryan", "@bobBob"]));
    await userEvent.type(box(), "ar");
    await waitFor(() => expect(options()).toEqual(["@aryanAryan", "@aryaArya Stark"]));
    // asked for the @ alone, then once more for what was there when typing paused
    expect(ask.mock.calls).toEqual([[""], ["ar"]]);
    expect(screen.getByRole("listbox")).toHaveStyle({ top: "104px", left: "40px" });
    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");

    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    expect(box().value).toBe("hi @arya ");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("goes round at either end", async () => {
    vi.spyOn(api, "users").mockResolvedValue([who("aryan"), who("arya")]);
    render(<Box />);
    await userEvent.type(box(), "@a");
    await screen.findByRole("listbox");
    await userEvent.keyboard("{ArrowUp}");
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");
  });

  it("is set in the page, not the window, so it scrolls with the text; a box scrolling under it moves it too", async () => {
    vi.spyOn(api, "users").mockResolvedValue([who("aryan")]);
    vi.stubGlobal("scrollY", 300);
    render(<Box />);
    await userEvent.type(box(), "@a");
    const menu = await screen.findByRole("listbox");
    expect(menu.parentElement).toBe(document.body);
    expect(menu).toHaveStyle({ top: "404px", left: "40px" });

    vi.spyOn(window, "getSelection").mockReturnValue({
      rangeCount: 1,
      getRangeAt: () => ({ getBoundingClientRect: () => ({ left: 40, bottom: 60 }) }),
    } as unknown as Selection);
    // the menu listens from its first paint on; a scroll before that is the opening's own
    await waitFor(() => {
      fireEvent.scroll(box());
      expect(menu).toHaveStyle({ top: "364px" });
    });
  });

  it("takes Tab, and a click, as a choice", async () => {
    vi.spyOn(api, "users").mockResolvedValue([who("aryan")]);
    render(<Box />);
    await userEvent.type(box(), "@a");
    await screen.findByRole("listbox");
    await userEvent.keyboard("{Tab}");
    expect(box().value).toBe("@aryan ");
    await userEvent.type(box(), "and @a");
    await userEvent.click(await screen.findByRole("button", { name: /@aryan/ }));
    expect(box().value).toBe("@aryan and @aryan ");
  });

  it("is put away by Escape, and Enter is then the text's again", async () => {
    vi.spyOn(api, "users").mockResolvedValue([who("aryan")]);
    render(<Box />);
    await userEvent.type(box(), "@a");
    await screen.findByRole("listbox");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    await userEvent.keyboard("{Enter}");
    expect(box().value).toBe("@a\n");
  });

  it("goes once the word is finished, and says nothing when nobody matches", async () => {
    const ask = vi.spyOn(api, "users").mockImplementation(async (q) => (q === "zz" ? [] : [who("aryan")]));
    render(<Box />);
    await userEvent.type(box(), "@a");
    await screen.findByRole("listbox");
    await userEvent.type(box(), " ");
    expect(screen.queryByRole("listbox")).toBeNull();
    await userEvent.type(box(), "@zz");
    await waitFor(() => expect(ask).toHaveBeenCalledWith("zz"));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("drops an answer a later keystroke has overtaken", async () => {
    let answer!: (w: Who[]) => void;
    vi.spyOn(api, "users")
      .mockImplementationOnce(() => new Promise((r) => (answer = r)))
      .mockResolvedValue([who("bob")]);
    render(<Box />);
    await userEvent.type(box(), "@a");
    await waitFor(() => expect(api.users).toHaveBeenCalledTimes(1));
    fireEvent.change(box(), { target: { value: "@b", selectionStart: 2 } });
    await waitFor(() => expect(options()).toEqual(["@bobBob"]));
    await act(async () => answer([who("aryan")]));
    expect(options()).toEqual(["@bobBob"]);
  });
});

/* ------------------------------------------------------------------- alerts */

describe("the alerts", () => {
  const one = (over: Partial<Alert>) => {
    vi.spyOn(api, "readAlerts").mockResolvedValue();
    render(<AlertsView page={{ items: [alert(over)], more: false }} />);
    return document.querySelector<HTMLElement>(".feed > .row")!;
  };

  it("open in place onto the whole entry a mention is in, fetched once", async () => {
    vi.spyOn(api, "post").mockResolvedValue(post({ code: "AOJ-B007", body: "Opening.\n\nLater, thanks to @ann." }));
    const row = one({ kind: "mention", comment: null, excerpt: "Later, thanks to @ann." });
    expect(row).toHaveAttribute("aria-expanded", "false");
    expect(api.post).not.toHaveBeenCalled();
    await userEvent.click(row);
    await waitFor(() => expect(row.querySelector(".row__panel")).toHaveTextContent("Opening."));
    await userEvent.click(row);
    await userEvent.click(row);
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith("AOJ-B007", true);
  });

  it("opens a long mentioned entry in a new tab via read more", async () => {
    vi.spyOn(api, "post").mockResolvedValue(post({ code: "AOJ-B007", body: "Long preview...", truncated: true }));
    const row = one({ kind: "mention", comment: null });
    await userEvent.click(row);
    const link = await screen.findByRole("link", { name: "read more" });
    expect(link).toHaveAttribute("href", "/blog/b007");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("open onto the whole comment, found in its thread, with the way to its entry", async () => {
    const reply = comment({ id: "9", body: "Nice round.\n\nThe second part, too." });
    vi.spyOn(api, "commentDetail").mockResolvedValue(reply);
    const row = one({ kind: "reply", comment: "9" });
    await userEvent.click(row);
    const panel = row.querySelector<HTMLElement>(".row__panel")!;
    await waitFor(() => expect(panel).toHaveTextContent("The second part, too."));
    expect(await within(panel).findByRole("link", { name: "open the entry" })).toHaveAttribute("href", "/blog?read=b007");
  });

  it("say so when what they are about has gone, and try again", async () => {
    vi.spyOn(api, "commentDetail").mockRejectedValueOnce(new Error("gone")).mockResolvedValue(comment({ id: "9", body: "Back." }));
    const row = one({ comment: "9" });
    await userEvent.click(row);
    await screen.findByText(/could not be fetched/);
    await userEvent.click(await screen.findByRole("button", { name: "try again" }));
    await waitFor(() => expect(row.querySelector(".row__panel")).toHaveTextContent("Back."));
  });

  it("set what they quote as the page does, on one line, rather than as typed", () => {
    vi.spyOn(api, "readAlerts").mockResolvedValue();
    const excerpt = "Then *thanks* to @ann for $x^2$,\nwho found it.";
    render(<AlertsView page={{ items: [alert({ kind: "mention", excerpt })], more: false }} />);
    const said = document.querySelector(".row__body")!;
    expect(said.querySelector("em")).toHaveTextContent("thanks");
    expect(said.querySelector(".katex")).not.toBeNull();
    expect(said.textContent).not.toMatch(/[*$\n]/);
    expect(said).toHaveTextContent(/^Then thanks to @ann for .+, who found it\.$/);
  });

  it("say who did what, where, in their words, and link both", () => {
    vi.spyOn(api, "readAlerts").mockResolvedValue();
    render(
      <AlertsView
        page={{
          items: [
            alert({ id: "3", kind: "mention", actor: who("cy"), excerpt: "Ask @ann." }),
            alert({ id: "2", kind: "reply" }),
            alert({ id: "1", read: true }),
          ],
          more: false,
        }}
      />,
    );
    const rows = [...document.querySelectorAll(".feed > .row")];
    expect(rows.map((r) => r.querySelector(".row__title")!.textContent)).toEqual([
      "cy mentioned you in Round seven",
      "bob replied to you under Round seven",
      "bob commented on Round seven",
    ]);
    expect(rows[0]).toHaveTextContent("Ask @ann.");
    expect(within(rows[0] as HTMLElement).getByRole("link", { name: "cy" })).toHaveAttribute("href", "/profile/cy");
    expect(within(rows[0] as HTMLElement).getByRole("link", { name: "Round seven" })).toHaveAttribute(
      "href",
      "/blog?read=b007",
    );
    // what was new is marked, and stays marked while the page is open
    expect(rows.map((r) => r.hasAttribute("data-marked"))).toEqual([true, true, false]);
  });

  it("read up to the newest shown, and the badge is told", async () => {
    const read = vi.spyOn(api, "readAlerts").mockResolvedValue();
    render(<AlertsView page={{ items: [alert({ id: "5" }), alert({ id: "4" })], more: false }} />);
    await waitFor(() => expect(read).toHaveBeenCalledExactlyOnceWith("5"));
    await waitFor(() => expect(api.unread).toHaveBeenCalled());
  });

  it("ask nothing when there is nothing new", () => {
    const read = vi.spyOn(api, "readAlerts");
    render(<AlertsView page={{ items: [alert({ read: true })], more: false }} />);
    expect(read).not.toHaveBeenCalled();
  });

  it("fetch older ones below", async () => {
    vi.spyOn(api, "readAlerts").mockResolvedValue();
    const older = vi
      .spyOn(api, "alerts")
      .mockResolvedValue({ items: [alert({ id: "1", title: "Older", read: true })], more: false });
    render(<AlertsView page={{ items: [alert({ id: "2" })], more: true }} />);
    await userEvent.click(button("older"));
    expect(older).toHaveBeenCalledExactlyOnceWith("2");
    expect(await screen.findByText("Older")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "older" })).toBeNull();
  });

  it("say why older ones did not come", async () => {
    vi.spyOn(api, "alerts").mockRejectedValue(new ApiError(0, "could not reach the server"));
    render(<AlertsView page={{ items: [alert({ read: true })], more: true }} />);
    await userEvent.click(button("older"));
    expect(await screen.findByText("could not reach the server")).toBeInTheDocument();
  });

  it("say so only when there is nothing", () => {
    const { rerender } = render(<AlertsView page={{ items: [], more: false }} />);
    expect(screen.getByText(/^Nothing yet/)).toBeVisible();
    rerender(<AlertsView key="some" page={{ items: [alert({})], more: false }} />);
    expect(screen.queryByText(/^Nothing yet/)).toBeNull();
  });
});

describe("the inbox's bar", () => {
  const choices = () => [...document.querySelectorAll<HTMLAnchorElement>(".bar .seg a")];
  const state = () => choices().map((a) => [a.textContent, a.getAttribute("href"), a.dataset.on]);

  it("is one choice between its halves, as links, the one shown marked", () => {
    visit("/inbox/messages/bob");
    render(<InboxBar />);
    expect(state()).toEqual([
      ["alerts", "/inbox", "false"],
      ["messages", "/inbox/messages", "true"],
    ]);
    expect(screen.getByRole("link", { name: "messages" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Show")).toBeInTheDocument();
  });

  it("moves its fill the moment a half is chosen, not when the page comes", async () => {
    visit("/inbox");
    const { rerender } = render(<InboxBar />);
    fireEvent.click(screen.getByRole("link", { name: "messages" }));
    expect(state().map((c) => c[2])).toEqual(["false", "true"]);
    // the page that came says where you are
    visit("/inbox/messages");
    rerender(<InboxBar />);
    expect(state().map((c) => c[2])).toEqual(["false", "true"]);
    expect(screen.getByRole("link", { name: "messages" })).toHaveAttribute("aria-current", "page");
  });

  it("leaves a new tab's click alone", () => {
    visit("/inbox");
    render(<InboxBar />);
    fireEvent.click(screen.getByRole("link", { name: "messages" }), { metaKey: true });
    expect(state().map((c) => c[2])).toEqual(["true", "false"]);
  });

  it("says what is unread in each half", async () => {
    vi.mocked(api.unread).mockResolvedValue({ alerts: 3, messages: 120, approvals: 2 });
    render(<InboxBar />);
    await refreshUnread();
    await waitFor(() => expect(choices().map((a) => a.textContent)).toEqual(["alerts · 3", "messages · 99+"]));

    // what waits for approval is there for who can approve it
    reader(profile({ username: "ann", operator: true }));
    expect(state()[2]).toEqual(["approvals · 2", "/inbox/approvals", "false"]);
  });

  it("is not there for nobody", () => {
    reader(null);
    render(<InboxBar />);
    expect(choices()).toEqual([]);
  });
});

/* ---------------------------------------------------------------- approvals */

describe("the problems waiting for approval", () => {
  const sum: Waiting = { code: "AOJ-P004", title: "Ternary Search", author: "bob", edition: 3, newer: false, date: "2026-12-01" };
  const sums: Waiting = { code: "AOJ-P001", title: "Sums", author: "cat", edition: 8, newer: true, date: "2026-12-02" };
  const row = (title: string) => screen.queryByText(title)?.closest<HTMLElement>(".row") ?? null;

  beforeEach(() => reader(profile({ username: "ann", operator: true })));

  it("are approved from the list, which each then leaves", async () => {
    const approve = vi.spyOn(api, "approveProblem").mockRejectedValueOnce(new ApiError(409, "the problem changed"));
    approve.mockResolvedValue({ approved: true } as FullProblem);
    render(<ApprovalsView waiting={[sum, sums]} />, { wrapper: cached() });
    const answer = async () => {
      await userEvent.click(within(row("Sums")!).getByRole("button", { name: "approve" }));
      // the question is the button's, and does not open the row under it
      await userEvent.click(screen.getByText("Approve this version?"));
      expect(row("Sums")).toHaveAttribute("aria-expanded", "false");
      await slide("approve");
    };
    // its setter published it again meanwhile: it stays, and the list is asked for afresh
    await answer();
    expect(row("Sums")).not.toBeNull();
    expect(router.replace).toHaveBeenCalledTimes(1);

    await answer();
    expect(approve).toHaveBeenLastCalledWith("AOJ-P001", true, 8);
    await waitFor(() => expect(row("Sums")).toBeNull());
    expect(row("Ternary Search")).not.toBeNull();
    expect(api.unread).toHaveBeenCalledTimes(2);
  });

  it("open in place onto the version that waits", async () => {
    const asked: unknown[] = [];
    vi.stubGlobal("fetch", graphFetch(async ({ operationName, variables }) => {
      if (operationName !== "problem") return Response.json(null);
      asked.push(variables);
      return Response.json({
        ...sums, tags: [], org: null, added: "2026-12-01", solved: 0, acceptance: 0, approved: false,
        waiting: true, origin: [], limits: { timeMs: 1000, memoryMb: 64 }, checker: { kind: "tokens" },
        statement: [{ k: "p", s: [{ t: "Add them up." }] }], input: [], output: [], samples: [],
      });
    }));
    render(<ApprovalsView waiting={[sums]} />, { wrapper: cached() });
    expect(asked).toEqual([]);
    await userEvent.click(screen.getByText("Sums"));
    expect(await screen.findByText("Add them up.")).toBeInTheDocument();
    expect(asked).toEqual([{ code: "AOJ-P001", waiting: true }]);
    expect(await screen.findByRole("link", { name: "open the problem" })).toHaveAttribute("href", "/problemset/p001?version=waiting");
  });
});

/* ----------------------------------------------------------------- messages */

const chat = (handle: string, over: Partial<Chat> = {}): Chat => ({
  peer: who(handle),
  last: line("1", "hello there"),
  unread: 0,
  ...over,
});

describe("the conversations", () => {
  it("list who, the latest line, and how many are new", () => {
    render(
      <ChatsView
        chats={[
          chat("cy", { unread: 2, peer: who("cy", { firstName: "Cy", lastName: "Twombly" }) }),
          chat("bob", { last: line("1", "see you", true) }),
        ]}
      />,
    );
    const rows = [...document.querySelectorAll(".feed > .row")];
    expect(rows[0]).toHaveTextContent("Cy Twombly @cy");
    expect(rows[0]).toHaveTextContent("2 new");
    expect(rows[0]).toHaveAttribute("data-marked");
    expect(rows[1]).toHaveTextContent("you: see you");
    expect(rows[1]).not.toHaveAttribute("data-marked");
    expect(screen.getByRole("link", { name: /Cy Twombly/ })).toHaveAttribute("href", "/inbox/messages/cy");
  });

  it("pages through conversations beyond the first 50 without duplicating peers", async () => {
    const chats = Array.from({ length: 50 }, (_, i) => chat("pal" + i, { last: line(String(51 - i), "hi") }));
    const load = vi.spyOn(api, "chats").mockResolvedValue([chats[0], chat("oldest")]);
    render(<ChatsView chats={chats} />);
    await userEvent.click(button("older"));
    expect(load).toHaveBeenCalledWith("2");
    expect(await screen.findByText(/@oldest/)).toBeVisible();
    expect(document.querySelectorAll(".feed > .row")).toHaveLength(51);
    expect(screen.queryByRole("button", { name: "older" })).toBeNull();
  });

  it.each([50, 101])("keeps all %i peers reachable when the oldest moves to the top", async (count) => {
    const all = Array.from({ length: count }, (_, i) => chat("pal" + i, { last: line(String(count - i), "hi") }));
    const moved = [chat("pal" + (count - 1), { last: line("200", "just in") }), ...all.slice(0, -1)];
    vi.spyOn(api, "chats").mockImplementation(async (before) =>
      moved.filter((c) => !before || Number(c.last.id) < Number(before)).slice(0, 50));
    render(<ChatsView chats={all.slice(0, 50)} />);
    for (let page = 0; page < 3 && screen.queryByRole("button", { name: "older" }); page++) {
      await userEvent.click(button("older"));
    }
    const peers = [...document.querySelectorAll(".feed > .row a")].map((a) => a.getAttribute("href"));
    expect(peers).toHaveLength(count);
    expect(new Set(peers).size).toBe(count);
    expect(peers[0]).toBe("/inbox/messages/pal" + (count - 1));
  });

  it("say how to start one", () => {
    render(<ChatsView chats={[]} />);
    expect(screen.getByText(/from their profile/)).toBeInTheDocument();
  });
});

describe("a conversation", () => {
  const page = (items: Message[], more = false) => ({ peer: who("bob"), items, more });

  it.each([true, false])("merges overlapping sends and polls, poll first = %s", async (pollFirst) => {
    vi.useFakeTimers();
    const ack = later<Message>();
    const sent = line("9007199254740993", "third", true);
    vi.spyOn(api, "send").mockReturnValue(ack.promise);
    vi.spyOn(api, "chat").mockResolvedValue(page([line("9007199254740992", "second"), sent]));
    render(<ThreadView page={page([line("1", "first")])} />);
    const box = screen.getByLabelText("Message to bob");
    fireEvent.change(box, { target: { value: "third" } });
    fireEvent.click(button("send"));
    fireEvent.change(box, { target: { value: "unsent" } });
    if (pollFirst) await act(() => vi.advanceTimersByTimeAsync(THREAD_POLL));
    await act(async () => ack.answer(sent));
    await act(() => vi.advanceTimersByTimeAsync(THREAD_POLL));
    expect(box).toHaveValue("unsent");
    expect([...document.querySelectorAll(".chat__body")].map((m) => m.textContent))
      .toEqual(["first", "second", "third"]);
  });

  it("fills a gap when more than a page arrives between polls", async () => {
    vi.useFakeTimers();
    const ask = vi.spyOn(api, "chat")
      .mockResolvedValueOnce(page([line("4", "four")], true))
      .mockResolvedValueOnce(page([line("2", "two"), line("3", "three")], true))
      .mockResolvedValueOnce(page([line("1", "one")]));
    render(<ThreadView page={page([line("1", "one")])} />);
    await act(() => vi.advanceTimersByTimeAsync(THREAD_POLL));
    expect(ask).toHaveBeenLastCalledWith("bob", "2");
    expect(document.querySelectorAll(".chat__line")).toHaveLength(4);
  });

  it("shows its lines on their writers' sides, set as Markdown", () => {
    render(<ThreadView page={page([line("1", "**hi**"), line("2", "hey", true)])} />);
    const lines = [...document.querySelectorAll(".chat__line")];
    expect(lines.map((l) => l.getAttribute("data-mine"))).toEqual(["false", "true"]);
    expect(lines[0].querySelector("strong")).toHaveTextContent("hi");
  });

  it("sends what is written, and adds it below", async () => {
    const send = vi.spyOn(api, "send").mockResolvedValue(line("3", "on my way", true));
    render(<ThreadView page={page([line("1", "hi")])} />);
    await userEvent.type(screen.getByLabelText("Message to bob"), "  on my way  ");
    await userEvent.click(button("send"));
    expect(send).toHaveBeenCalledExactlyOnceWith("bob", "on my way");
    await waitFor(() => expect(document.querySelectorAll(".chat__line")).toHaveLength(2));
    expect(screen.getByLabelText("Message to bob")).toHaveValue("");
  });

  it("keeps what was written, and says why, when it is refused", async () => {
    vi.spyOn(api, "send").mockRejectedValue(new ApiError(429, "that is a lot of messages at once; wait a minute"));
    render(<ThreadView page={page([])} />);
    await userEvent.type(screen.getByLabelText("Message to bob"), "again");
    await userEvent.click(button("send"));
    expect(await screen.findByText(/wait a minute/)).toBeInTheDocument();
    expect(screen.getByLabelText("Message to bob")).toHaveValue("again");
  });

  it("fetches older lines above, and stays at the ones being read", async () => {
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    // every line is 40 tall, so what is under them goes down by as much
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() =>
      new DOMRect(0, 40 * document.querySelectorAll(".chat__line").length));
    const held = vi.spyOn(window, "scrollBy");
    const newest = vi.spyOn(Element.prototype, "scrollIntoView");
    const older = vi.spyOn(api, "chat").mockResolvedValue(page([line("1", "first")]));
    render(<ThreadView page={page([line("2", "second")], true)} />);
    newest.mockClear();
    await userEvent.click(button("older"));
    expect(older).toHaveBeenCalledExactlyOnceWith("bob", "2");
    await waitFor(() =>
      expect([...document.querySelectorAll(".chat__line")].map((m) => m.textContent)).toEqual([
        expect.stringContaining("first"),
        expect.stringContaining("second"),
      ]),
    );
    expect(held).toHaveBeenCalledExactlyOnceWith(0, 40);
    expect(newest).not.toHaveBeenCalled();
  });

  it("looks for new lines while it is open, and adds only those", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const look = vi.spyOn(api, "chat").mockResolvedValue(page([line("1", "hi"), line("2", "still there?")]));
    render(<ThreadView page={page([line("1", "hi")])} />);
    await act(() => vi.advanceTimersByTimeAsync(THREAD_POLL));
    expect(look).toHaveBeenCalledWith("bob");
    await waitFor(() => expect(document.querySelectorAll(".chat__line")).toHaveLength(2));
    await act(() => vi.advanceTimersByTimeAsync(THREAD_POLL));
    expect(document.querySelectorAll(".chat__line")).toHaveLength(2);
  });
});

/* ---------------------------------------------------------- around the site */

describe("the inbox in the masthead", () => {
  const show = () => render(<Masthead />);
  const inbox = () => document.querySelector<HTMLAnchorElement>('header nav.nav a[href="/inbox"]');

  it("says how much is unread, and waits for approval, together", async () => {
    vi.mocked(api.unread).mockResolvedValue({ alerts: 2, messages: 1, approvals: 4 });
    show();
    await waitFor(() => expect(inbox()).toHaveTextContent("Inbox7"));
    expect(inbox()!.querySelector(".count")).toHaveAttribute("aria-label", "7 unread");
    // on a phone the inbox is under More, which says it too
    expect(screen.getByRole("button", { name: "More, 7 unread" })).toHaveTextContent("7");
  });

  it("asks again each minute, and stops for nobody", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    show();
    await waitFor(() => expect(api.unread).toHaveBeenCalledTimes(1));
    await act(() => vi.advanceTimersByTimeAsync(UNREAD_POLL));
    expect(api.unread).toHaveBeenCalledTimes(2);
    reader(null);
    await act(() => vi.advanceTimersByTimeAsync(UNREAD_POLL * 3));
    expect(api.unread).toHaveBeenCalledTimes(2);
  });
});

describe("somebody's profile", () => {
  it("offers to write to them", () => {
    render(<PersonView profile={profile({ username: "bob" })} writing={pageOf([])} />);
    expect(screen.getByRole("link", { name: "message" })).toHaveAttribute("href", "/inbox/messages/bob");
  });

  it("offers nothing to nobody", () => {
    reader(null);
    render(<PersonView profile={profile({ username: "bob" })} writing={pageOf([])} />);
    expect(screen.queryByRole("link", { name: "message" })).toBeNull();
  });
});
