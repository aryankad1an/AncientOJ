import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HelpView } from "@/components/help/HelpView";
import { EditorToolbar } from "@/components/ui/EditorToolbar";
import { api } from "@/lib/api";
import { HELP, helpTopic } from "@/lib/help";
import { forgetMentions } from "@/lib/mentions";
import { TOOL_GROUPS } from "@/lib/mdedit";
import { visit } from "../navigation";

const writing = () => render(<HelpView topic={helpTopic("writing")!} />);
/** One example: the box it is typed in, and the page it makes. */
const example = (what: string) => {
  const box = screen.getByRole("textbox", { name: `${what}, as typed` });
  const row = box.closest(".syn__row") as HTMLElement;
  return { box, row, page: () => within(row).getByRole("group", { name: `${what}, as it reads` }) };
};
/** Writes `src` over what the box holds, as typing does. */
const write = (box: HTMLElement, src: string) => {
  box.textContent = src;
  fireEvent.input(box);
};

describe("the writing help", () => {
  it("sets what is typed as the page sets it, and follows it as it changes", () => {
    writing();
    const { box, page } = example("bold and italic");
    expect(box.textContent).toBe("Print **-1** when there is *no* answer.");
    expect(page().querySelector("strong")?.textContent).toBe("-1");

    write(box, "Now *only* this.");
    expect(page().textContent).toBe("Now only this.");
    expect(page().querySelector("em")?.textContent).toBe("only");
  });

  it("nests a list item on Tab, and Escape lets go of the box", () => {
    writing();
    const { box, page } = example("bullet list");
    act(() => box.focus());
    getSelection()!.collapse(box.querySelectorAll(".lv")[1].lastChild, 2);
    expect(fireEvent.keyDown(box, { key: "Tab" })).toBe(false);
    expect(page().querySelector("li ul")).toHaveTextContent("sweep once");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box).not.toHaveFocus();
  });

  it("puts every example back at once, and undo brings back what was written over one", async () => {
    writing();
    const reset = () => screen.getByRole("button", { name: "reset all" });
    expect(reset()).toBeDisabled();
    const { box, page } = example("bold and italic");
    const other = example("paragraph").box;
    const was = other.textContent;
    write(box, "Changed.");
    write(box, "Print **-1** when there is *no* answer.");
    expect(reset()).toBeDisabled();
    write(box, "Mine.");
    write(other, "Also mine.");
    expect(reset()).toBeEnabled();

    await userEvent.click(reset());
    expect(box.textContent).toBe("Print **-1** when there is *no* answer.");
    expect(other.textContent).toBe(was);
    expect(reset()).toBeDisabled();

    act(() => box.focus());
    fireEvent.keyDown(box, { key: "z", metaKey: true });
    expect(box.textContent).toBe("Mine.");
    expect(page().textContent).toBe("Mine.");
  });

  it("offers handles on an @, as the editor does, and puts the one chosen in", async () => {
    forgetMentions();
    vi.spyOn(api, "users").mockResolvedValue([{ handle: "ann", firstName: "Ann", lastName: "", avatar: null }]);
    // jsdom lays nothing out: a caret on screen for the menu to hang under
    Range.prototype.getBoundingClientRect ??= () => new DOMRect(40, 90, 0, 10);
    writing();
    const { box, page } = example("bold and italic");
    act(() => box.focus());
    // typed: the caret is left after the @
    box.textContent = "Ask @";
    getSelection()!.collapse(box.firstChild!, 5);
    fireEvent.input(box);

    await waitFor(() => expect(screen.getByRole("option")).toHaveTextContent("@ann"));
    fireEvent.keyDown(box, { key: "Enter" });
    expect(box.textContent).toBe("Ask @ann ");
    expect(page().textContent).toBe("Ask @ann");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("shows the group the address asks for, and keeps what was tried in the others", async () => {
    visit("/help/writing?show=maths");
    writing();
    const shown = () =>
      [...document.querySelectorAll<HTMLElement>("section[aria-label]")].filter((s) => !s.hidden).map((s) => s.ariaLabel);
    expect(shown()).toEqual(["Maths"]);

    await userEvent.click(screen.getByRole("button", { name: "all" }));
    expect(location.search).toBe("");
    expect(shown()).toEqual(["Structure", "Text", "Lists", "Tables", "Code", "Maths"]);
    write(example("bold and italic").box, "Kept.");
    await userEvent.click(screen.getByRole("button", { name: "maths" }));
    await userEvent.click(screen.getByRole("button", { name: "all" }));
    expect(example("bold and italic").box.textContent).toBe("Kept.");
  });
});

describe("the editor's tools", () => {
  afterEach(() => vi.unstubAllGlobals());

  const tools = () => render(<EditorToolbar label="Body" onTool={() => {}} />);
  /** What a tool's label says: its name, its keys, and the Markdown it writes. */
  const tip = (name: string) => {
    const t = screen.getByRole("button", { name }).querySelector(".mde__tip")!;
    return [
      t.querySelector(".mde__tip-name")?.firstChild?.textContent,
      [...t.querySelectorAll(".keys__k")].map((k) => k.textContent),
      t.querySelector(".mde__tip-md")?.textContent,
    ];
  };

  it("each say what they are, the keys for them, and what they write", () => {
    tools();
    const said = TOOL_GROUPS.flat().map((t) => [
      t.label,
      screen.getByRole("button", { name: t.label }).getAttribute("aria-keyshortcuts"),
    ]);
    expect(said).toEqual(TOOL_GROUPS.flat().map((t) => [t.label, t.key ? `Control+${t.key}` : null]));
    expect(tip("Bold")).toEqual(["Bold", ["ctrl", "B"], "**words**"]);
    expect(tip("Quote")).toEqual(["Quote", [], "> "]);
  });

  it("put ⌘ on the keys for a Mac", () => {
    vi.stubGlobal("navigator", { ...navigator, platform: "MacIntel" });
    tools();
    expect(tip("Bold")[1]).toEqual(["⌘", "B"]);
    expect(screen.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-keyshortcuts", "Meta+B");
  });
});

describe("the guides", () => {
  it("sets every example in the language the address asks for, toolkit and all", async () => {
    visit("/help/scripts?lang=python3");
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    render(<HelpView topic={helpTopic("scripts")!} />);
    expect(screen.getAllByText(/def generate\(rnd\):/).length).toBeGreaterThan(1);
    expect(screen.getByText("rnd.randint(lo, hi)")).toBeVisible();
    expect(screen.queryByText(/void generate/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "C++20" }));
    expect(location.search).toBe("");
    expect(screen.getByText("rnd.next(lo, hi)")).toBeVisible();
    expect(screen.queryByText(/def generate/)).toBeNull();
  });

  it("links from each page to the others, and to no page that is not there", () => {
    for (const topic of HELP) {
      const page = render(<HelpView topic={topic} />);
      const nav = within(screen.getByRole("navigation", { name: "Help pages" }));
      expect(nav.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(HELP.map((t) => `/help/${t.id}`));
      expect(nav.getByRole("link", { current: "page" })).toHaveAttribute("href", `/help/${topic.id}`);
      const inside = [...page.container.querySelectorAll('a[href^="/help/"]')].map((a) => a.getAttribute("href")!.slice(6));
      expect(inside.filter((id) => !helpTopic(id))).toEqual([]);
      page.unmount();
    }
  });
});
