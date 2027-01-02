/** The primitives the inbox brought: a count, paging by "before", a conversation. */
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { ChatLog, CodePane, Count, DataPane, countText, FeedMore, LabelledSection, SlideToConfirm, SplitPane } from "@/components/ui";
import { media, wait } from "../things";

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

describe("FeedMore", () => {
  it("asks for more, and cannot be pressed twice while it does", async () => {
    const more = vi.fn();
    const { rerender } = render(<FeedMore more busy={false} error={null} onMore={more} />);
    await userEvent.click(screen.getByRole("button", { name: "older" }));
    expect(more).toHaveBeenCalledTimes(1);
    rerender(<FeedMore more busy error={null} onMore={more} />);
    expect(screen.getByRole("button", { name: "older" })).toBeDisabled();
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
  it("goes on to a newer line, unless it is somebody else's and the reader is further up", () => {
    const seen = vi.spyOn(Element.prototype, "scrollIntoView");
    const end = createRef<HTMLLIElement>();
    const log = (newest: string, mine = false) => <ChatLog newest={newest} mine={mine} end={end}>{null}</ChatLog>;
    const { rerender } = render(log("1"));
    expect(seen).toHaveBeenCalledTimes(1);
    rerender(log("1"));
    expect(seen).toHaveBeenCalledTimes(1);
    rerender(log("2"));
    expect(seen).toHaveBeenCalledTimes(2);
    vi.spyOn(end.current!, "getBoundingClientRect").mockReturnValue(new DOMRect(0, window.innerHeight + 500));
    fireEvent.scroll(window);
    rerender(log("3"));
    expect(seen).toHaveBeenCalledTimes(2);
    rerender(log("4", true));
    expect(seen).toHaveBeenCalledTimes(3);
  });
});

describe("a split that switches panes on a narrow screen", () => {
  /** opened with its side this far under where it is pinned to */
  const open = (left: number) => {
    media(() => true);
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView");
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 67 + left, 375, 600));
    const style = window.getComputedStyle;
    vi.spyOn(window, "getComputedStyle").mockImplementation((el) => Object.assign(style(el), { scrollMarginTop: "67px" }));
    const { container, rerender } = render(<SplitPane open={false} main="statement" side="code" />);
    rerender(<SplitPane open main="statement" side="code" />);
    const under = () => container.querySelector(".sp")!.hasAttribute("data-under");
    const was = { scrolled: scrolled.mock.calls.length, under: under() };
    rerender(<SplitPane open={false} main="statement" side="code" />);
    return { ...was, after: under() };
  };

  it("leaves the page where it is while the masthead is in view, and fits the side under it", () => {
    expect(open(60)).toEqual({ scrolled: 0, under: true, after: false });
  });

  it("brings the side up to the bar once the masthead has scrolled away", () => {
    expect(open(0)).toEqual({ scrolled: 1, under: false, after: false });
  });
});
