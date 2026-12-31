import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Masthead } from "@/components/Masthead";
import { HelpHome } from "@/components/help/HelpHome";
import { HelpPages } from "@/components/help/HelpPages";
import { HelpView } from "@/components/help/HelpView";
import { EditorToolbar } from "@/components/ui/EditorToolbar";
import { api } from "@/lib/api";
import { ASKED, HELP, helpTopic, searchHelp } from "@/lib/help";
import { helpAbout } from "@/lib/helplinks";
import { LIBRARY, SYNTAX, TABS } from "@/lib/labs";
import { TOOL_GROUPS } from "@/lib/mdedit";
import { visit } from "../navigation";
import { put } from "../typing";

/** A guide under the bar, which holds the box its question is asked in. */
const guide = (id: string) => render(<><HelpPages /><HelpView topic={helpTopic(id)!} /></>);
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

  it("shows only the examples a question is about, and keeps what was tried in the others", async () => {
    visit("/help/writing");
    guide("writing");
    const { box, row } = example("bold and italic");
    write(box, "Kept.");
    const ask = screen.getByRole("searchbox", { name: "Find on this page" });
    await userEvent.type(ask, "bullet");
    expect(example("bullet list").row).toBeVisible();
    expect(row).not.toBeVisible();

    await userEvent.clear(ask);
    expect(row).toBeVisible();
    expect(box.textContent).toBe("Kept.");
  });
});

describe("the editor's tools", () => {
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
    render(<HelpView topic={helpTopic("scripts")!} />);
    const programs = (says: string) => [...document.querySelectorAll(".cpane__body")].filter((p) => p.textContent!.includes(says)).length;
    expect(programs("def generate(rnd):")).toBeGreaterThan(LIBRARY.generator.length);
    expect(screen.getByText("rnd.randint(lo, hi)")).toBeVisible();
    expect(programs("void generate")).toBe(0);
    await userEvent.click(screen.getByRole("button", { name: "C++20" }));
    expect(location.search).toBe("");
    expect(screen.getByText("rnd.next(lo, hi)")).toBeVisible();
    expect(programs("def generate")).toBe(0);
  });

  it("answers a question with the script it is about, open, and says so when there is none", async () => {
    visit("/help/scripts?lang=python3");
    guide("scripts");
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
    // the rest of the help may know
    expect(screen.getByRole("link", { name: "search all the help" })).toHaveAttribute("href", "/help?q=hippopotamus&lang=python3");
    await userEvent.click(screen.getByRole("button", { name: "show everything" }));
    expect(box).toHaveValue("");
    expect(screen.getByRole("region", { name: "The seed" })).toBeVisible();
  });

  it.each(HELP.filter((t) => t.sections).map((t) => t.id))("says one thing at a time in %s, with the rest under it", (id) => {
    render(<HelpView topic={helpTopic(id)!} />);
    const long = [...document.querySelectorAll(".rt p, .rt li, .rt td")].flatMap((el) => {
      const own = el.cloneNode(true) as Element;
      own.querySelectorAll("ul, ol").forEach((list) => list.remove());
      const text = own.textContent!.trim();
      return text.length > 150 ? [`${text.length}: ${text}`] : [];
    });
    expect(long).toEqual([]);
  });

  it("finds a part by what one of its steps says, and sets their programs in the language asked for", async () => {
    visit("/help/problems?lang=python3");
    guide("problems");
    await userEvent.type(screen.getByRole("searchbox", { name: "Find on this page" }), "press create project");
    const part = within(screen.getByRole("region", { name: /^Walkthrough/ }));
    expect(screen.queryByRole("region", { name: "Limits" })).toBeNull();
    const checker = part.getAllByRole("listitem").find((li) => li.querySelector("h3")?.textContent!.endsWith("Write the checker"))!;
    expect(checker.querySelector(".cpane__body")).toHaveTextContent("def check(inp, ans):");
    expect(searchHelp("press create project").hits.map((h) => h.href)).toContain("/help/problems#walkthrough");
  });

  it("opens the program the address names", () => {
    visit("/help/checkers#route");
    render(<HelpView topic={helpTopic("checkers")!} />);
    expect(screen.getByRole("button", { expanded: true })).toHaveTextContent("Any shortest path in a graph");
  });

  it("gives a question up for a link to a part it had put away, and opens the program the link names", async () => {
    visit("/help/scripts");
    const seen = vi.fn();
    Element.prototype.scrollIntoView = function () { seen(this.id); };
    guide("scripts");
    const box = screen.getByRole("searchbox", { name: "Find on this page" });
    await userEvent.type(box, "seed");
    expect(screen.queryByRole("region", { name: "In short" })).toBeNull();
    act(() => {
      location.hash = "tree";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(box).toHaveValue("");
    expect(screen.getByRole("region", { name: "In short" })).toBeVisible();
    expect(screen.getByRole("button", { expanded: true })).toHaveAttribute("id", "tree");
    expect(seen).toHaveBeenLastCalledWith("tree");
  });

  it("marks the part being read in its contents, and the last one at the end of the page", async () => {
    visit("/help/verdicts");
    const tops: Record<string, number> = { list: -900, judging: -200, wa: 100 };
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return new DOMRect(0, tops[this.id] ?? 5000, 0, 0);
    });
    render(<HelpView topic={helpTopic("verdicts")!} />);
    const marked = () =>
      [...document.querySelectorAll(".guide__nav a[aria-current=location]")].map((a) => a.getAttribute("href"));
    await waitFor(() => expect(marked()).toEqual(["#wa"]));
    const page = document.documentElement;
    vi.spyOn(page, "scrollHeight", "get").mockReturnValue(3000);
    vi.spyOn(page, "clientHeight", "get").mockReturnValue(3000);
    // the whole of a page that fits is not its end
    fireEvent.scroll(window);
    await waitFor(() => expect(marked()).toEqual(["#wa"]));
    vi.spyOn(page, "clientHeight", "get").mockReturnValue(1000);
    vi.stubGlobal("scrollY", 2000);
    fireEvent.scroll(window);
    await waitFor(() => expect(marked()).toEqual([`#${helpTopic("verdicts")!.sections!.at(-1)!.id}`]));
  });

  it("copies the address of a part, in the language it is read in", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    visit("/help/solving?lang=python3");
    render(<HelpView topic={helpTopic("solving")!} />);
    fireEvent.click(within(screen.getByRole("region", { name: "Read the input, print the answer" })).getByRole("button", { name: "copy link" }));
    await screen.findByRole("button", { name: "copied" });
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/help/solving?lang=python3#io`);
  });

  it("keeps the language from one guide to the next, by the bar, the end of the page and the text", () => {
    visit("/help/validators?lang=python3");
    const { container } = guide("validators");
    const out = [...container.querySelectorAll('a[href^="/help/"]')].map((a) => a.getAttribute("href")!);
    expect(out).toContain("/help/checkers?lang=python3");
    expect(out.filter((href) => !href.includes("lang=python3"))).toEqual([]);
  });

  it("leads to parts of a page that are there", () => {
    const places = (id: string) => [
      ...(helpTopic(id)?.sections ?? []).flatMap((s) => [s.id, ...(s.library ? LIBRARY[s.library].map((r) => r.id) : [])]),
    ];
    for (const topic of HELP) {
      expect(new Set(places(topic.id)).size).toBe(places(topic.id).length);
      for (const [, id, at] of JSON.stringify(topic).matchAll(/\/help\/(\w+)#(\w+)/g)) expect(places(id)).toContain(at);
    }
    for (const { href } of ASKED) {
      const [id, at] = href.replace("/help/", "").split("#");
      expect(places(id)).toContain(at);
    }
  });

  it("links from each page to the others, and to no page that is not there", () => {
    for (const topic of HELP) {
      visit(`/help/${topic.id}`);
      const page = guide(topic.id);
      const nav = within(screen.getByRole("navigation", { name: "Help pages" }));
      expect(nav.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/help", ...HELP.map((t) => `/help/${t.id}`)]);
      expect(nav.getByRole("link", { current: "page" })).toHaveAttribute("href", `/help/${topic.id}`);
      const inside = [...page.container.querySelectorAll('a[href^="/help/"]')].map((a) => a.getAttribute("href")!.slice(6));
      expect(inside.filter((id) => !helpTopic(id.split(/[?#]/)[0]))).toEqual([]);
      page.unmount();
    }
  });
});

describe("the way into the help", () => {
  const found = () => screen.getAllByRole("link").map((a) => a.getAttribute("href"));

  it("searches every guide, the templates and the Markdown, and keeps the question in the address", async () => {
    visit("/help?lang=python3");
    const { unmount } = render(<><HelpPages /><HelpHome /></>);
    // the same bar as a guide has, with this page chosen, and the language goes along
    expect(within(screen.getByRole("navigation", { name: "Help pages" })).getByRole("link", { current: "page" })).toHaveTextContent("all");
    expect(found().filter((href) => href?.startsWith("/help") && !href.includes("lang=python3"))).toEqual([]);
    unmount();
    visit("/help");
    render(<><HelpPages /><HelpHome /></>);
    expect(found()).toEqual(expect.arrayContaining(HELP.map((t) => `/help/${t.id}`)));
    const box = screen.getByRole("searchbox", { name: "Search the help" });
    await userEvent.type(box, "random tree");
    expect(location.search).toBe("?q=random+tree");
    const answers = within(screen.getByRole("region", { name: /found$/ })).getAllByRole("link");
    expect(answers[0]).toHaveAttribute("href", "/help/scripts#tree");

    await userEvent.clear(box);
    await userEvent.type(box, "hippopotamus");
    await userEvent.click(screen.getByRole("button", { name: "show everything" }));
    expect(box).toHaveValue("");
    expect(location.search).toBe("");
  });

  it.each([
    ["time limit", "/help/verdicts#tle"],
    ["segfault", "/help/verdicts#re"],
    ["wrong answer", "/help/verdicts#wa"],
    ["change my password", "/help/account#password"],
    ["dark mode", "/help/account#look"],
    ["authoring", "/help/problems#start"],
    ["custom checker step by step", "/help/problems#walkthrough"],
  ])("answers %s first with its own part", (q, href) => {
    expect(searchHelp(q).hits[0].href).toBe(href);
  });

  it("finds a piece of Markdown, and offers what is closest where nothing has every word", () => {
    const table = SYNTAX.blog.find((r) => r.group === "Tables")!;
    expect(searchHelp(table.what).hits.map((h) => h.href)).toContain("/help/writing?show=tables");
    const near = searchHelp("password hippopotamus");
    expect(near.close).toBe(true);
    expect(near.hits.map((h) => h.href)).toContain("/help/account#password");
  });

  it("takes a letter alone for itself", () => {
    // not every word that begins with a c
    expect(searchHelp("c++").hits.length).toBeLessThan(searchHelp("co").hits.length);
  });
});

it("opens from any page at a part that is there", () => {
  const none = new URLSearchParams();
  const at = (path: string) => helpAbout(path, none);
  expect(["/problemset/AOJ-P001", "/blog/new", "/blog/AOJ-B001/edit", "/blog/AOJ-B001", "/", "/edu"].map(at)).toEqual(
    ["/help/solving", "/help/writing", "/help/writing", "/help/blog", "/help", "/help"]);
  for (const path of ["/problemset", "/inbox", "/inbox/messages/ann", "/profile/ann", "/signin", "/signup"]) {
    const [topic, part] = at(path).replace("/help/", "").split("#");
    expect(helpTopic(topic)?.sections?.map((s) => s.id), path).toContain(part);
  }
});

it("is opened by the masthead at what the section of a project is about", () => {
  const place = (tab: string) => {
    visit(`/labs?project=h&tab=${tab}`);
    const { unmount } = render(<Masthead />);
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
