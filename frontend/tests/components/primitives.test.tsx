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

it("keeps the paragraph being read where it is as the side opens beside it", () => {
  vi.useFakeTimers();
  let resized = () => {};
  vi.stubGlobal("ResizeObserver", class { constructor(f: () => void) { resized = f; } observe() {} disconnect() {} });
  vi.stubGlobal("scrollY", 900);
  const scrolled = vi.spyOn(window, "scrollBy");
  const { container } = render(<SplitPane open={false} main={<><p>gone by</p><p>being read</p></>} side="code" />);
  const [before, read] = container.querySelectorAll("p");
  vi.spyOn(before, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -300, 800, 200));
  const at = vi.spyOn(read, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 150, 800, 200));
  fireEvent.scroll(window);
  vi.runAllTimers();
  // its lines break anew in half the width, and so do those above it
  vi.spyOn(container.querySelector(".sp__main")!, "clientWidth", "get").mockReturnValue(400);
  at.mockReturnValue(new DOMRect(0, 420, 400, 400));
  resized();
  expect(scrolled).toHaveBeenCalledExactlyOnceWith(0, 270);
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

  it("colours code by its language, a comment on each line it runs over, and leaves what is in none plain", () => {
    const text = "/* two\nlines */\nreturn 0;";
    const { container, rerender } = render(<CodePane label="code" text={text} lang="cpp20" numbered />);
    const tints = () =>
      [...container.querySelectorAll(".cpane__ln")].map((l) => [...l.querySelectorAll("[data-t]")].map((t) => `${t.getAttribute("data-t")} ${t.textContent}`));
    expect(tints()).toEqual([["c /* two"], ["c lines */"], ["k return", "n 0"]]);
    expect(container.querySelector(".cpane__body")!.textContent).toBe(text);
    rerender(<CodePane label="code" text={text} numbered />);
    expect(tints()).toEqual([[], [], []]);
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
      wait(1000);
      return reached;
    };
    expect(drag(210)).toBe("80");
    expect(handle).toHaveAttribute("aria-valuenow", "0");
    expect(yes).not.toHaveBeenCalled();
    expect(drag(400)).toBe("100");
    expect(yes).toHaveBeenCalledOnce();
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
