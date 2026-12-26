import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { UnderConstruction } from "@/components/UnderConstruction";
import { Pagination } from "@/components/ui/Pagination";
import { RichText } from "@/components/ui/RichText";
import { When } from "@/components/ui/When";
import { parseMarkdown } from "@/lib/markdown";

const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("RichText", () => {
  const show = (src: string, known?: string[]) =>
    render(<RichText blocks={parseMarkdown(src)} known={known} />).container;

  it("links a handle only when it is somebody", () => {
    show("@ann @ghost", ["ann"]);
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual(["@ann"]);
  });

  it("marks a mention, but does not link it, where nobody said who is known", () => {
    show("@ann @nobody_at_all");
    expect(screen.queryByRole("link")).toBeNull();
    expect([...document.querySelectorAll(".mention")].map((e) => e.textContent)).toEqual([
      "@ann",
      "@nobody_at_all",
    ]);
  });

  it("opens a link to elsewhere without handing it this page", () => {
    show("[out](https://x.test) [in](/blog)");
    expect(screen.getByText("out")).toHaveAttribute("rel", "noreferrer");
    expect(screen.getByText("in")).not.toHaveAttribute("target");
  });

  it("never makes anything of HTML", () => {
    const el = show('<script>x</script> <img src=x onerror=y> **<b>b</b>**\n\n| <i>a</i> | b |\n|---|---|\n| <u>c</u> | d |');
    expect(el.querySelector("script, img, b, i, u")).toBeNull();
  });

  it("makes no link of an address that could run something", () => {
    const el = show("[a](javascript:alert(1)) [b](data:text/html,x) [c](//evil.test)");
    expect(el.querySelector("a")).toBeNull();
  });

  it("comes up whatever the maths is", () => {
    for (const src of ["\\sqrt{".repeat(5000), "{".repeat(5000), "\\frac".repeat(5000), "x^{".repeat(5000)])
      expect(() => show(`$${src}$\n\n$$${src}$$`).remove()).not.toThrow();
  });
});

it("dates what it shows", () => {
  render(<When iso="2020-03-04T05:06:07Z" />);
  const time = screen.getByText("04 Mar 2020");
  expect(time).toHaveAttribute("datetime", "2020-03-04T05:06:07Z");
});

describe("Pagination", () => {
  const show = (page: number, pages: number) => {
    const onPage = vi.fn();
    const { container } = render(<Pagination page={page} pages={pages} onPage={onPage} />);
    return { onPage, container };
  };

  it("is not there for one page", () => expect(show(1, 1).container).toBeEmptyDOMElement());

  it("stops at either end", async () => {
    const first = show(1, 3);
    await userEvent.click(button("← prev"));
    expect(first.onPage).not.toHaveBeenCalled();
    await userEvent.click(button("next →"));
    await userEvent.click(button("3"));
    expect(first.onPage.mock.calls).toEqual([[2], [3]]);
  });

  it("keeps its place on screen as the page under it changes", async () => {
    let top = 600;
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => ({ top }) as DOMRect);
    const scroll = vi.spyOn(window, "scrollBy");
    const onPage = vi.fn();
    const { rerender } = render(<Pagination page={1} pages={3} onPage={onPage} />);
    await userEvent.click(button("2"));
    top = 1400;
    rerender(<Pagination page={2} pages={3} onPage={onPage} />);
    expect(scroll).toHaveBeenCalledExactlyOnceWith(0, 800);
  });

  it("does not pass the last", async () => {
    const { onPage } = show(3, 3);
    await userEvent.click(button("next →"));
    expect(onPage).not.toHaveBeenCalled();
  });
});

it("says a section is being built, and shows nothing else of it", () => {
  const still = vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("matchMedia", still);
  const frame = vi.spyOn(window, "requestAnimationFrame");
  const { container } = render(<UnderConstruction section="Labs" />);
  // nothing moves for a reader who asked for that: the tree stands finished
  expect(frame).not.toHaveBeenCalled();
  expect(container.querySelector(".bsite__say")).toHaveTextContent("attempt 1");
  expect(container.querySelectorAll(".bsite svg circle")).toHaveLength(8);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Under construction");
  expect(screen.getByText("Labs")).toBeInTheDocument();
  expect(screen.queryAllByRole("link")).toEqual([]);
});
