/** The primitives the inbox brought: a count, a marked row, paging by "before", a conversation, a choice of pages. */
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ChatLine, ChatLog, CodePane, Count, DataPane, countText, Feed, FeedMore, FeedRow, LabelledSection, Segmented, SlideToConfirm } from "@/components/ui";

describe("Count", () => {
  const label = (n: number) => `${n} unread`;

  it.each([
    [99, "99"],
    [100, "99+"],
  ])("writes %i as %s", (n, said) => {
    expect(countText(n)).toBe(said);
    render(<Count n={n} label={label} />);
    expect(screen.getByLabelText(`${n} unread`)).toHaveTextContent(said);
  });

  it("is not there at none", () => {
    const { container } = render(<Count n={0} label={label} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is a new element when what it says changes, so it steps up again", () => {
    const { rerender } = render(<Count n={2} label={label} />);
    const first = screen.getByLabelText("2 unread");
    rerender(<Count n={3} label={label} />);
    expect(screen.getByLabelText("3 unread")).not.toBe(first);
    const third = screen.getByLabelText("3 unread");
    rerender(<Count n={3} label={label} />);
    expect(screen.getByLabelText("3 unread")).toBe(third);
  });
});

describe("FeedRow", () => {
  it("is marked only when asked", () => {
    render(
      <Feed>
        <FeedRow lead="1" title="new" marked />
        <FeedRow lead="2" title="old" />
      </Feed>,
    );
    const rows = [...document.querySelectorAll(".row")];
    expect(rows.map((r) => r.hasAttribute("data-marked"))).toEqual([true, false]);
  });
});

describe("FeedMore", () => {
  it("asks for more, and cannot be pressed twice while it does", async () => {
    const more = vi.fn();
    const { rerender } = render(<FeedMore more busy={false} error={null} onMore={more} />);
    await userEvent.click(screen.getByRole("button", { name: "older" }));
    expect(more).toHaveBeenCalledTimes(1);
    rerender(<FeedMore more busy error={null} onMore={more} />);
    expect(screen.getByRole("button", { name: "fetching…" })).toBeDisabled();
  });

  it("says why, and is gone when there is nothing more", () => {
    const { container, rerender } = render(<FeedMore more={false} busy={false} error="no answer" onMore={() => {}} />);
    expect(screen.getByText("no answer")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<FeedMore more={false} busy={false} error={null} onMore={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("a conversation", () => {
  it("sets each line on its writer's side, with when it was said", () => {
    render(
      <ChatLog count={2}>
        <ChatLine mine={false} date="2026-12-01T10:00:00Z">hi</ChatLine>
        <ChatLine mine date="2026-12-01T10:01:00Z">hello</ChatLine>
      </ChatLog>,
    );
    const lines = [...document.querySelectorAll(".chat__line")];
    expect(lines.map((l) => [l.querySelector(".chat__body")!.textContent, l.getAttribute("data-mine")])).toEqual([
      ["hi", "false"],
      ["hello", "true"],
    ]);
    expect(lines[1].querySelector("time")).toHaveAttribute("dateTime", "2026-12-01T10:01:00Z");
  });

  it("keeps its newest line in view as lines come", () => {
    const seen = vi.spyOn(Element.prototype, "scrollIntoView");
    const { rerender } = render(<ChatLog count={1}>{null}</ChatLog>);
    expect(seen).toHaveBeenCalledTimes(1);
    rerender(<ChatLog count={1}>{null}</ChatLog>);
    expect(seen).toHaveBeenCalledTimes(1);
    rerender(<ChatLog count={2}>{null}</ChatLog>);
    expect(seen).toHaveBeenCalledTimes(2);
  });
});

describe("Segmented", () => {
  it("is buttons that choose, by default", async () => {
    const chose = vi.fn();
    render(<Segmented options={["newest", "top"] as const} value="newest" onChange={chose} />);
    await userEvent.click(screen.getByRole("button", { name: "top" }));
    expect(chose).toHaveBeenCalledExactlyOnceWith("top");
  });

  it("is links with href, each saying what it likes", () => {
    render(
      <Segmented
        options={["a", "b"] as const}
        value="a"
        href={(o) => `/${o}`}
        label={(o) => o.toUpperCase()}
      />,
    );
    expect(screen.getByRole("link", { name: "A" })).toHaveAttribute("href", "/a");
    expect(screen.getByRole("link", { name: "A" })).toHaveAttribute("data-on", "true");
    fireEvent.click(screen.getByRole("link", { name: "B" }));
    expect(screen.getByRole("link", { name: "B" })).toHaveAttribute("data-on", "true");
    expect(screen.getByRole("link", { name: "A" })).toHaveAttribute("aria-current", "page");
  });
});

describe("a numbered code pane", () => {
  it("counts each line once, a final newline adding none, and keeps the numbers out of the text", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { container } = render(<CodePane label="input" text={"3\n1 2 3\n"} numbered />);
    const lines = [...container.querySelectorAll(".cpane__ln")];
    expect(lines.map((l) => l.textContent)).toEqual(["3\n", "1 2 3"]);
    expect(container.querySelector(".cpane__lines")).toHaveStyle({ "--digits": "1" });
    expect(container.querySelector(".cpane__body")).toHaveTextContent(/^3 1 2 3$/);
    await userEvent.click(screen.getByRole("button", { name: "copy" }));
    expect(writeText).toHaveBeenCalledWith("3\n1 2 3\n");
  });
});

describe("a file's pane", () => {
  it("shows a short file whole and only the first bytes of a long one, with the rest to save", async () => {
    const saved: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(URL, {
      createObjectURL: (b: Blob) => { saved.push(b); return "blob:x"; }, revokeObjectURL: () => {},
    }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { container, rerender } = render(<DataPane label="input" text="1 2" />);
    expect(screen.queryByRole("button", { name: "download input" })).toBeNull();
    expect(screen.queryByText(/truncated/)).toBeNull();

    const long = "é".repeat(2000);
    rerender(<DataPane label="input" text={long} limit={101} />);
    // half a character is no character
    expect(container.querySelector(".cpane__body")!.textContent).toBe("é".repeat(50));
    expect(screen.getByText("truncated · first 101 B of 4 kB")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "download input" }));
    expect(saved[0].size).toBe(4000);
    click.mockRestore();
  });
});

describe("a labelled section", () => {
  it("is a heading over its text, and says a count of none rather than dropping it", () => {
    render(<LabelledSection label="Samples" meta={0}><p>body</p></LabelledSection>);
    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading).toHaveTextContent(/^Samples0$/);
    expect(heading.closest("section")).toContainElement(screen.getByText("body"));
  });
});

describe("SlideToConfirm", () => {
  it("says yes only when the handle is let go at the far end", () => {
    vi.useFakeTimers();
    const yes = vi.fn();
    render(<SlideToConfirm onConfirm={yes}>publish</SlideToConfirm>);
    const handle = screen.getByRole("slider", { name: "slide to publish" });
    vi.spyOn(handle.closest(".slc")!, "clientWidth", "get").mockReturnValue(300);
    vi.spyOn(handle, "offsetWidth", "get").mockReturnValue(50);
    const drag = (to: number) => {
      fireEvent.pointerDown(handle, { clientX: 10, button: 0 });
      fireEvent.pointerMove(handle, { clientX: to });
      const reached = handle.getAttribute("aria-valuenow");
      fireEvent.pointerUp(handle, { clientX: to });
      act(() => void vi.advanceTimersByTime(1000));
      return reached;
    };
    expect(drag(210)).toBe("80");
    expect(handle).toHaveAttribute("aria-valuenow", "0");
    expect(yes).not.toHaveBeenCalled();
    expect(drag(400)).toBe("100");
    expect(yes).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("takes the focus when pressed, and leaves the page's text unselected", () => {
    render(<SlideToConfirm onConfirm={() => {}}>publish</SlideToConfirm>);
    const allowed = fireEvent.mouseDown(screen.getByText("slide to publish"));
    expect(allowed).toBe(false);
    expect(screen.getByRole("slider")).toHaveFocus();
  });

  it("moves by the arrow keys, goes back when left, and stays put while it cannot be used", async () => {
    const user = userEvent.setup();
    const yes = vi.fn();
    const { rerender } = render(<SlideToConfirm onConfirm={yes}>publish</SlideToConfirm>);
    await user.tab();
    await user.keyboard("{ArrowRight>3/}");
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "75");
    await user.tab();
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "0");
    rerender(<SlideToConfirm onConfirm={yes} disabled="not yet">publish</SlideToConfirm>);
    fireEvent.keyDown(screen.getByRole("slider"), { key: "End" });
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "0");
    expect(yes).not.toHaveBeenCalled();
  });
});
