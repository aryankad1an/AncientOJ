import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Masthead } from "@/components/Masthead";
import { ThemeProvider } from "@/components/ThemeProvider";
import { HelpPages } from "@/components/help/HelpPages";
import { HelpView } from "@/components/help/HelpView";
import { EditorToolbar } from "@/components/ui/EditorToolbar";
import { api } from "@/lib/api";
import { HELP, helpTopic } from "@/lib/help";
import { LIBRARY, TABS } from "@/lib/labs";
import { forgetMentions } from "@/lib/mentions";
import { TOOL_GROUPS } from "@/lib/mdedit";
import { visit } from "../navigation";
import { put } from "../typing";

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
    put(box, [1, 4]);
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
    expect(screen.getAllByText(/def generate\(rnd\):/).length).toBeGreaterThan(LIBRARY.generator.length);
    expect(screen.getByText("rnd.randint(lo, hi)")).toBeVisible();
    expect(screen.queryByText(/void generate/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "C++20" }));
    expect(location.search).toBe("");
    expect(screen.getByText("rnd.next(lo, hi)")).toBeVisible();
    expect(screen.queryByText(/def generate/)).toBeNull();
  });

  it("answers a question with the script it is about, open, and says so when there is none", async () => {
    visit("/help/scripts");
    render(<HelpView topic={helpTopic("scripts")!} />);
    const rows = () => screen.queryAllByRole("button", { expanded: true }).map((r) => r.id);
    expect(rows()).toEqual([]);
    const box = screen.getByRole("searchbox", { name: "Find on this page" });
    await userEvent.type(box, "How do I make a random tree?");
    // not the sorted array, which only speaks of trees
    expect(rows()).toEqual(["tree"]);
    expect(screen.queryByRole("region", { name: "The seed" })).toBeNull();
    await userEvent.click(document.getElementById("tree")!);
    expect(rows()).toEqual([]);

    await userEvent.clear(box);
    await userEvent.type(box, "hippopotamus");
    await userEvent.click(screen.getByRole("button", { name: "show everything" }));
    expect(box).toHaveValue("");
    expect(screen.getByRole("region", { name: "The seed" })).toBeVisible();
  });

  it("opens the program the address names", () => {
    visit("/help/checkers#route");
    render(<HelpView topic={helpTopic("checkers")!} />);
    expect(screen.getByRole("button", { expanded: true })).toHaveTextContent("Any shortest path in a graph");
  });

  it("leads to parts of a page that are there", () => {
    const places = (id: string) => [
      ...(helpTopic(id)?.sections ?? []).flatMap((s) => [s.id, ...(s.library ? LIBRARY[s.library].map((r) => r.id) : [])]),
    ];
    for (const topic of HELP) {
      expect(new Set(places(topic.id)).size).toBe(places(topic.id).length);
      for (const [, id, at] of JSON.stringify(topic).matchAll(/\/help\/(\w+)#(\w+)/g)) expect(places(id)).toContain(at);
    }
  });

  it("links from each page to the others, and to no page that is not there", () => {
    for (const topic of HELP) {
      visit(`/help/${topic.id}`);
      const page = render(<><HelpPages /><HelpView topic={topic} /></>);
      const nav = within(screen.getByRole("navigation", { name: "Help pages" }));
      expect(nav.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(HELP.map((t) => `/help/${t.id}`));
      expect(nav.getByRole("link", { current: "page" })).toHaveAttribute("href", `/help/${topic.id}`);
      const inside = [...page.container.querySelectorAll('a[href^="/help/"]')].map((a) => a.getAttribute("href")!.slice(6));
      expect(inside.filter((id) => !helpTopic(id.split("#")[0]))).toEqual([]);
      page.unmount();
    }
  });
});

it("is opened by the masthead at what the section of a project is about", () => {
  const place = (tab: string) => {
    visit(`/labs?project=h&tab=${tab}`);
    const { unmount } = render(<ThemeProvider><Masthead /></ThemeProvider>);
    const href = screen.getAllByRole("link", { name: "Help" })[0].getAttribute("href")!;
    unmount();
    return href;
  };
  for (const tab of [...TABS.map((t) => t.id), "checks"]) {
    const [topic, part] = place(tab).replace("/help/", "").split("#");
    expect(helpTopic(topic), tab).not.toBeNull();
    if (part) expect(helpTopic(topic)!.sections!.map((s) => s.id), tab).toContain(part);
  }
  expect([place("tests"), place("checker"), place("overview")]).toEqual(["/help/scripts", "/help/checkers", "/help/problems#overview"]);
});
