import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { HelpView } from "@/components/help/HelpView";
import { helpTopic } from "@/lib/help";
import { TOOL_GROUPS } from "@/lib/mdedit";

const writing = () => render(<HelpView topic={helpTopic("writing")!} />);

describe("the writing help", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads out the toolbar's own tools, each with its keys and what it writes", () => {
    writing();
    const table = screen.getByRole("columnheader", { name: "writes" }).closest("table")!;
    const rows = within(table).getAllByRole("rowheader").map((th) => th.textContent);
    expect(rows).toEqual(TOOL_GROUPS.flat().map((t) => t.label));

    const bold = within(table).getByRole("rowheader", { name: "Bold" }).closest("tr")!;
    expect([...bold.querySelectorAll(".keys__k")].map((k) => k.textContent)).toEqual(["ctrl", "B"]);
    expect(bold.querySelector("code")?.textContent).toBe("**words**");
  });

  it("puts ⌘ on the keys for a Mac", () => {
    vi.stubGlobal("navigator", { ...navigator, platform: "MacIntel" });
    writing();
    const bold = screen.getByRole("rowheader", { name: "Bold" }).closest("tr")!;
    expect([...bold.querySelectorAll(".keys__k")].map((k) => k.textContent)).toEqual(["⌘", "B"]);
  });

  it("sets an example beside its source, through the page's own renderer", () => {
    writing();
    const pair = screen.getByText(/Thanks to @aryan/).closest(".smp")!;
    expect(within(pair as HTMLElement).getByRole("link", { name: "on the blog" })).toHaveAttribute("href", "/blog");
  });
});
