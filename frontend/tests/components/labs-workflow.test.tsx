import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectList } from "@/components/labs/ProjectList";
import { ProjectView } from "@/components/labs/ProjectView";
import { TestsTab } from "@/components/labs/tabs/TestsTab";
import { labs, patchProject, resetBuilds, resetProjects, useProject, type Readiness, type Stored, type TestBuild } from "@/lib/projects";
import { starterOf, test as newTest, type Test } from "@/lib/labs";
import { ApiError } from "@/lib/api";
import { writeStored } from "@/lib/drafts";
import { Toaster } from "@/components/ui/Toast";
import { Labs } from "@/components/labs/Labs";
import { visit } from "../navigation";
import { blankProject, phone, profile, reader, slide } from "../things";
import { fill, textIn } from "../typing";

function draft(): Stored {
  return {
    ...blankProject("Histogram"),
    id: "h",
    title: "Largest rectangle",
    owner: "ann",
    role: "owner",
    done: 2,
    of: 7,
    published: null,
    revision: 1,
    tests: [newTest({ id: "a", sample: true, input: "3" }), newTest({ id: "b", input: "1" })],
  };
}

/** A test's square in the strip, or none. */
const square = (name: string) => screen.queryByRole("button", { name: new RegExp(`^${name}, `) });
/** The names in the strip, in order. */
const strip = () => [...document.querySelectorAll(".tsq")].map((el) => el.firstChild!.textContent);
/** The name of the open test. */
const opened = () => document.querySelector(".tsq[aria-current]")?.firstChild?.textContent;

beforeEach(() => {
  visit("/labs");
  vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "idle",
    done: 0,
    of: 0,
    step: "",
    message: null,
    tests: [],
  });
  vi.spyOn(labs, "readiness").mockResolvedValue({
    ready: false,
    issues: [{ level: "error", section: "tests", where: "T1", code: "run", testId: "b", text: "not run yet" }],
  });
});
afterEach(() => {
  resetProjects();
  resetBuilds();
});

it("keeps the filtered shelf in project links and recovers from empty results", async () => {
  const user = userEvent.setup();
  const shelf = [
    draft(),
    {
      ...draft(),
      name: "Shortest paths",
      id: "g",
      owner: "zoe",
      role: "coauthor",
      published: { code: "AOJ-P123", approved: true, waiting: false, withdrawn: false, edited: false },
    },
  ] as Stored[];
  vi.spyOn(labs, "page").mockImplementation(async (page, q, filter) => {
    const items = shelf.filter(p => (filter === "all" || filter === (p.published ? "published" : "drafts")) &&
      [p.name, p.title, "@" + p.owner, p.published?.code].some(v => v?.toLowerCase().includes(q)));
    return { items, total: items.length, page, pages: 1, drafts: 1, published: 1, withdrawn: 0 };
  });
  render(<ProjectList />);
  const find = await screen.findByRole("searchbox");
  // the blocks are in the header of a shelf with projects on it, as they are on an empty one
  expect(document.querySelector("main .backdrop")).toBeInTheDocument();
  await user.type(find, "@zoe");
  expect(await screen.findByRole("link", { name: "Shortest paths" })).toHaveAttribute(
    "href",
    "/labs?q=%40zoe&project=g",
  );
  expect(screen.queryByRole("button", { name: "remove" })).toBeNull();
  await user.click(screen.getByRole("button", { name: /drafts/ }));
  await user.click(await screen.findByRole("button", { name: "clear filters" }));
  expect(find).toHaveValue("");
  expect(await screen.findByRole("link", { name: "Histogram" })).toBeVisible();
  await user.type(find, "p123");
  await waitFor(() => expect(screen.queryByRole("link", { name: "Histogram" })).toBeNull());
  await user.keyboard("{Escape}");
  expect(find).toHaveValue("");
});

it("allows a co-author to inspect issues and opens the exact test without offering publication", async () => {
  const user = userEvent.setup();
  render(<ProjectView project={{ ...draft(), role: "coauthor" }} />);
  expect(screen.queryByRole("button", { name: "publish" })).toBeNull();
  expect(await screen.findByRole("progressbar")).toHaveAttribute("aria-valuenow", "6");
  await user.click(screen.getByRole("button", { name: /review checks/ }));
  expect(screen.queryByRole("button", { name: /publish/ })).toBeNull();
  await user.click(await screen.findByRole("button", { name: "1 error" }));
  await user.click(screen.getByRole("button", { name: /T1.*not run yet/ }));
  expect(square("T1")).toHaveFocus();
  expect(opened()).toBe("T1");
});

it("names samples and tests apart, and comes back to the open test", async () => {
  const user = userEvent.setup();
  const tests = [newTest({ id: "x", input: "0" }), ...draft().tests, newTest({ id: "c", input: "5", sample: true })];
  const first = render(<TestsTab project={{ ...draft(), tests }} />);
  expect(strip()).toEqual(["S1", "S2", "T1", "T2"]);
  expect(opened()).toBe("S1");
  await user.click(square("T2")!);
  // left for another section and come back to
  first.unmount();
  render(<TestsTab project={{ ...draft(), tests }} />);
  expect(opened()).toBe("T2");
  expect(screen.getByLabelText("Test input")).toHaveValue("1");
});

it("goes from test to test with the arrows, the strip being one stop for Tab", async () => {
  const user = userEvent.setup();
  render(<TestsTab project={draft()} />);
  square("S1")!.focus();
  await user.keyboard("{ArrowDown}");
  expect(square("T1")).toHaveFocus();
  expect(opened()).toBe("T1");
  await user.keyboard("{ArrowDown}{Home}");
  expect(square("S1")).toHaveFocus();
  expect([...document.querySelectorAll<HTMLElement>(".tsq")].map((el) => el.tabIndex)).toEqual([0, -1]);
});

function LiveProject() {
  const { project } = useProject("h");
  return project && <ProjectView project={project} />;
}

it("discards a cancelled rename, rejects whitespace and saves the exact edit once asked, by the button or the shortcut", async () => {
  const user = userEvent.setup();
  vi.spyOn(labs, "read").mockResolvedValue(draft());
  const save = vi
    .spyOn(labs, "patch")
    .mockRejectedValueOnce(new ApiError(0, "offline"))
    .mockResolvedValue({ revision: 2, updated: draft().updated });
  render(<LiveProject />);
  const name = await screen.findByRole("button", { name: "Histogram" });
  expect(name).toHaveAttribute("aria-description", "click to rename");
  await user.click(name);
  await user.keyboard("Tries{Escape}");
  await user.click(screen.getByRole("button", { name: "Histogram" }));
  await user.keyboard("   {Enter}");
  expect(screen.getByRole("button", { name: "Histogram" })).toHaveFocus();
  expect(save).not.toHaveBeenCalled();
  await user.keyboard("{Enter}");
  await user.keyboard("  Trees {Enter}");
  expect(save).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Your edits are not saved. offline");
  await user.keyboard("{Control>}s{/Control}");
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(screen.getByRole("button", { name: "save" })).toBeDisabled();
  expect(save.mock.calls.map((c) => c[2])).toEqual([{ name: "Trees" }, { name: "Trees" }]);
  expect(screen.getByRole("heading", { level: 1, name: "Trees" })).toBeVisible();
});

it("shows each side of what a co-author changed too, and saves the one picked", async () => {
  const user = userEvent.setup();
  reader(profile());
  const theirs = { ...draft(), revision: 2, savedBy: "bob", name: "Theirs", meta: { ...draft().meta, title: "Their title" } };
  vi.spyOn(labs, "read").mockResolvedValueOnce(draft()).mockResolvedValue(theirs);
  const save = vi.spyOn(labs, "patch").mockRejectedValueOnce(new ApiError(409, "stale")).mockResolvedValue({ revision: 3, updated: "" });
  visit("/labs?project=h");
  render(<><Labs /><Toaster /></>);
  const title = await screen.findByRole("textbox", { name: /Public title/ });
  await user.type(title, "My title");
  await user.click(screen.getByRole("button", { name: "save" }));
  const strip = await screen.findByRole("alert");
  expect(strip).toHaveTextContent("@bob changed what you changed too");
  // the rest of what they saved is here already, and a second press sends nothing
  expect(screen.getByRole("heading", { level: 1, name: "Theirs" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "save" }));
  expect(await screen.findByText("Pick whose title to keep first.")).toBeVisible();
  expect(save).toHaveBeenCalledOnce();
  await user.click(within(strip).getByRole("button", { name: "@bob’s" }));
  expect(title).toHaveValue("Their title");
  await user.click(within(strip).getByRole("button", { name: "mine" }));
  expect(title).toHaveValue("My title");
  await user.click(screen.getByRole("button", { name: "save" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(save.mock.lastCall).toMatchObject(["h", 2, { meta: { title: "My title" } }]);
});

it("takes a preview edit straight to the requested Markdown editor", async () => {
  visit("/labs?project=h&view=preview");
  render(<ProjectView project={draft()} />);
  await userEvent.click(screen.getByRole("button", { name: "edit output" }));
  expect(await screen.findByRole("textbox", { name: "Output format" })).toHaveFocus();
});

it("offers to publish only once a published project is edited, and says that the approved version stays", async () => {
  const user = userEvent.setup();
  vi.spyOn(labs, "read").mockResolvedValue({
    ...draft(),
    published: { code: "AOJ-P003", approved: true, waiting: false, withdrawn: false, edited: false },
  });
  vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: draft().updated });
  vi.spyOn(labs, "readiness").mockResolvedValue({ ready: true, issues: [] });
  render(<LiveProject />);
  const publish = await screen.findByRole("button", { name: "publish edits" });
  expect(publish).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "P003 · public" }));
  expect(screen.getByText("Every edit is published.")).toBeVisible();
  await user.keyboard("{Escape}");

  await user.type(screen.getByRole("textbox", { name: /Public title/ }), "s");
  expect(publish).toBeEnabled();
  await user.click(publish);
  expect(screen.getByText(/keeps the version it has/)).toBeVisible();
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: /review checks/ }));
  const checks = screen.getByRole("region", { name: "Checks" });
  await waitFor(() => expect(within(checks).getByText(/keeps the version it has/)).toBeVisible());
  expect(within(checks).getByRole("button", { name: "publish edits" })).toBeEnabled();
});

it("publishes edits from the bar: runs the test that changed, then sends the statement as it is saved", async () => {
  const user = userEvent.setup();
  const published = { code: "AOJ-P003", approved: false, waiting: false, withdrawn: false, edited: true };
  // another tab has saved a newer statement than the one this page opened with
  const saved = { ...draft(), published, doc: { ...draft().doc, statement: "Newer." } };
  vi.spyOn(labs, "read").mockResolvedValueOnce({ ...draft(), published }).mockResolvedValue(saved);
  const done = { state: "done" as const, done: 2, of: 2, step: "", message: null };
  let ran = false;
  vi.spyOn(labs, "readBuild").mockImplementation(async () =>
    ({ ...done, tests: [madeOf("a", "1"), { ...madeOf("b", "1"), stale: !ran }] }));
  const run = vi.spyOn(labs, "build").mockImplementation(async () => {
    ran = true;
    return { ...done, tests: [madeOf("a", "1"), madeOf("b", "1")] };
  });
  const send = vi.spyOn(labs, "publish").mockImplementation(async () => {
    expect(ran).toBe(true);
    return { code: "AOJ-P003", approved: false } as never;
  });
  render(<><LiveProject /><Toaster /></>);
  const publish = await screen.findByRole("button", { name: "publish edits" });
  await waitFor(() => expect(labs.readiness).toHaveBeenCalled());
  await user.click(publish);
  expect(run).not.toHaveBeenCalled();
  await user.keyboard("{End}");
  expect(await screen.findByText("Published as AOJ-P003")).toBeVisible();
  expect(run.mock.calls).toEqual([["h", ["b"]]]);
  expect(send.mock.calls[0][2].statement).toEqual([{ k: "p", s: [{ t: "Newer." }] }]);
  expect(screen.getByRole("button", { name: "publish edits" })).toBeDisabled();
});

it("opens the errors when they stand in the way of publishing, known or found out by asking", async () => {
  const user = userEvent.setup();
  const published = { code: "AOJ-P003", approved: false, waiting: false, withdrawn: false, edited: true };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), published });
  vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 2, of: 2, step: "", message: null, tests: [madeOf("a", "1"), madeOf("b", "1")],
  });
  const ready = vi.spyOn(labs, "readiness")
    .mockResolvedValue({ ready: false, issues: [{ level: "error", section: "statement", where: "Statement", text: "write it" }] });
  const send = vi.spyOn(labs, "publish").mockRejectedValue(new ApiError(409, "not ready to publish"));
  const page = render(<><LiveProject /><Toaster /></>);
  await screen.findByRole("button", { name: "Statement, needs work" });
  await user.click(screen.getByRole("button", { name: "publish edits" }));
  expect(screen.getByText("Not published: fix the errors first")).toBeVisible();
  expect(within(screen.getByRole("region", { name: "Errors" })).getByRole("button", { name: /write it/ })).toBeVisible();
  expect(send).not.toHaveBeenCalled();
  page.unmount();

  visit("/labs");
  ready.mockResolvedValueOnce({ ready: true, issues: [] });
  render(<><LiveProject /><Toaster /></>);
  await screen.findByRole("button", { name: "Statement, ready" });
  await user.click(screen.getByRole("button", { name: "publish edits" }));
  await user.keyboard("{End}");
  expect(await screen.findByText("Not published: fix the errors first")).toBeVisible();
  // the report it had said there was nothing, so another is asked for
  expect(within(await screen.findByRole("region", { name: "Errors" })).getByRole("button", { name: /write it/ })).toBeVisible();
});

it("asks before taking a problem out, and lets a co-author see where it stands but not do it", async () => {
  const user = userEvent.setup();
  const out = vi.spyOn(labs, "unpublish").mockResolvedValue(undefined as never);
  const published = { code: "AOJ-P003", approved: false, waiting: false, withdrawn: false, edited: false };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), published });
  const owner = render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: "P003 · waiting for approval" }));
  const slide = screen.getByRole("slider", { name: "slide to unpublish" });
  await user.click(slide);
  expect(out).not.toHaveBeenCalled();
  await user.keyboard("{End}");
  expect(await screen.findByRole("button", { name: "P003 · withdrawn" })).toBeVisible();
  expect(screen.getByRole("button", { name: "publish again" })).toBeEnabled();
  owner.unmount();

  render(<ProjectView project={{ ...draft(), role: "coauthor", published }} />);
  await user.click(screen.getByRole("button", { name: "P003 · waiting for approval" }));
  expect(screen.getByRole("link", { name: "view problem page" })).toHaveAttribute("href", "/problemset/AOJ-P003");
  expect(screen.queryByRole("slider")).toBeNull();
});

it("on a phone says how the project stands on the bar's first line, and has what can be done on the second", async () => {
  phone();
  const user = userEvent.setup();
  const published = { code: "AOJ-P003", approved: true, waiting: false, withdrawn: false, edited: false };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), published });
  render(<LiveProject />);
  const state = await screen.findByRole("button", { name: "P003 · public" });
  const line = document.querySelector<HTMLElement>(".lab-project .bar__end")!;
  const acts = () => within(line).getAllByRole("button").map((b) => b.textContent);
  expect(line).not.toContainElement(state);
  expect(acts()).toEqual(["edit", "preview", "save", "publish"]);
  // what comes with an edit comes on the left of what is there, which stays where it is
  await user.type(screen.getByRole("textbox", { name: /title/i }), "s");
  expect(acts()).toEqual(["edit", "preview", "discard", "save", "publish"]);
});

it("on a phone has the sections behind the open one's title, each with what is in it", async () => {
  phone();
  const user = userEvent.setup();
  vi.spyOn(labs, "read").mockResolvedValue(draft());
  render(<LiveProject />);
  const nav = within(await screen.findByRole("navigation", { name: "Project sections" }));
  const title = nav.getByRole("button", { name: /^Overview/ });
  expect(nav.getAllByRole("button")).toEqual([title]);

  await user.click(title);
  expect(nav.getAllByRole("button").slice(1).map((b) => b.querySelector(".secs__name")!.textContent)).toEqual(
    ["Overview", "Statement", "Solution", "Tests", "Validator", "Checker", "Files", "Checks"],
  );
  expect(nav.getByRole("button", { name: /^Files, none yet/ })).toBeVisible();
  expect(nav.getByRole("button", { current: "page" })).toHaveAccessibleName(/^Overview, /);

  // picking one goes there and puts the list away
  await user.click(nav.getByRole("button", { name: /^Validator, off/ }));
  expect(nav.getAllByRole("button")).toHaveLength(1);
  expect(title).toHaveTextContent("Validator");
  expect(title).toHaveAttribute("aria-expanded", "false");
});

it("on a phone shows one piece of the statement at a time, and opens the one that was asked for", async () => {
  phone();
  const user = userEvent.setup();
  const doc = { statement: "Print it.", input: "", output: "The number.", notes: "" };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), doc, validator: { ...draft().validator, on: true, reads: "stdin" } });
  visit("/labs?project=h&tab=validator");
  render(<LiveProject />);
  const shown = () => screen.getAllByRole("textbox").map((b) => b.getAttribute("aria-label"));
  await user.click(await screen.findByRole("button", { name: "write it →" }));
  expect(shown()).toEqual(["Input format"]);
  expect(screen.getByRole("textbox")).toHaveFocus();

  const pieces = within(screen.getByRole("group", { name: "Statement fields" })).getAllByRole("button");
  expect(pieces.map((b) => b.textContent)).toEqual(["Statement ✓", "Input", "Output ✓", "Notes"]);
  await user.click(pieces[2]);
  expect(shown()).toEqual(["Output format"]);
});

it("on a phone runs a section's program from the foot of the window, beside what came of it", async () => {
  phone();
  const user = userEvent.setup();
  const solution = { ...draft().solution, code: "int main() { return 0; }" };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), solution });
  vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 2, of: 2, step: "", message: null,
    tests: [madeOf("a", "3"), { ...madeOf("b", "1"), verdict: "WA" }],
  });
  visit("/labs?project=h&tab=solution");
  render(<LiveProject />);
  const foot = within(await screen.findByRole("group", { name: "All the tests" }));
  expect(await foot.findByText("1 of 2 accepted")).toBeVisible();
  expect(foot.getByRole("button", { name: "run all" })).toBeEnabled();
  // it is said and offered once
  expect(screen.queryByRole("button", { name: "run all tests" })).toBeNull();
  expect(screen.queryByText("accepted on 1 of 2 tests")).toBeNull();
  await user.click(foot.getByRole("button", { name: "tests →" }));
  expect(strip()).toEqual(["S1", "T1"]);
});

it("on a phone adds and selects tests from one menu, and has a script over what it prints", async () => {
  phone();
  const user = userEvent.setup();
  visit("/labs?project=h&tab=tests");
  vi.spyOn(labs, "read").mockResolvedValue(draft());
  vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: draft().updated });
  render(<LiveProject />);
  const add = await screen.findByRole("button", { name: /^add/ });
  await user.click(add);
  await user.click(screen.getByRole("option", { name: /^script test/ }));
  expect(opened()).toBe("T2");
  const code = document.querySelector(".ed__text")!;
  const printed = screen.getByText("No input yet");
  expect(code.compareDocumentPosition(printed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  await user.click(add);
  await user.click(screen.getByRole("option", { name: /^select tests/ }));
  expect(document.querySelector(".tpicks")).not.toBeNull();
});

it("learns that its problem was approved elsewhere, on coming back to the project or to the tab", async () => {
  const published = { code: "AOJ-P003", approved: false, waiting: false, withdrawn: false, edited: false };
  const read = vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), published });
  const page = render(<LiveProject />);
  expect(await screen.findByRole("button", { name: "P003 · waiting for approval" })).toBeVisible();
  page.unmount();

  const now = (over: object) => ({ revision: 1, built: null, published: { ...published, ...over } });
  const status = vi.spyOn(labs, "standing").mockResolvedValue(now({ approved: true, waiting: true }));
  render(<LiveProject />);
  expect(await screen.findByRole("button", { name: "P003 · public · new version waiting" })).toBeVisible();
  status.mockResolvedValue(now({ approved: true }));
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(await screen.findByRole("button", { name: "P003 · public" })).toBeVisible();

  expect(read).toHaveBeenCalledTimes(1);
  status.mockResolvedValue(now({ withdrawn: true }));
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(await screen.findByRole("button", { name: "P003 · withdrawn" })).toBeVisible();
});

it("lets an operator take anybody's problem out, saying who can bring it back", async () => {
  const user = userEvent.setup();
  const out = vi.spyOn(labs, "unpublish").mockResolvedValue(undefined as never);
  const published = { code: "AOJ-P003", approved: true, waiting: false, withdrawn: false, edited: false };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), role: "viewer", published });
  reader(profile({ username: "opal", operator: true }));
  render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: "P003 · public" }));
  expect(screen.getByText(/Its page and submissions stay. Only ann can publish it again./)).toBeVisible();
  await user.click(screen.getByRole("slider", { name: "slide to unpublish" }));
  await user.keyboard("{End}");
  expect(await screen.findByRole("button", { name: "P003 · withdrawn" })).toBeVisible();
  expect(out).toHaveBeenCalledOnce();
});

it("opens somebody's project to an operator in the same view, where nothing typed or pressed changes it", async () => {
  const user = userEvent.setup();
  const tests = [
    newTest({ id: "a", sample: true, input: "3", note: "Three is three.", answer: "custom", expected: "3" }),
    newTest({ id: "b", origin: "script", code: "print(rnd.next(9))", lang: "python3", seed: "7" }),
  ];
  const project: Stored = {
    ...draft(), role: "viewer", tests, solution: { lang: "python3", code: "print(input())" },
    doc: { statement: "Print **it**.", input: "One number.", output: "It.", notes: "" },
    files: [{ id: "p", name: "a.png", type: "image/png", bytes: 1, w: 1, h: 1, added: "", url: "/a" }],
    checker: { ...draft().checker, mode: "custom", code: "def check(inp, ans): return True" },
    published: { code: "AOJ-P003", approved: false, waiting: false, withdrawn: false, edited: true },
  };
  vi.spyOn(labs, "read").mockResolvedValue(project);
  vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 2, of: 2, step: "", message: null,
    tests: [madeOf("a", "3"), { ...madeOf("b", "5"), input: "5", inputBytes: 1 }],
  });
  const writes = (["patch", "build", "publish", "unpublish", "upload", "dropFile", "duplicate", "remove"] as const)
    .map((name) => vi.spyOn(labs, name).mockRejectedValue(new Error(name)));
  visit("/labs?project=h");
  reader(profile({ username: "opal", operator: true }));
  render(<Labs />);
  expect(await screen.findByText("Read only")).toHaveAttribute("data-tip", "read only: only ann, the author, can change it");
  expect(screen.getByRole("link", { name: "← P003" })).toHaveAttribute("href", "/problemset/AOJ-P003");
  expect(screen.queryByRole("button", { name: /publish/ })).toBeNull();

  for (const section of ["Overview", "Statement", "Solution", "Tests", "Checker", "Files"]) {
    await user.click(screen.getByRole("button", { name: new RegExp(`^${section}, `) }));
    const panel = document.querySelector<HTMLElement>(".tabs__panel")!;
    expect(panel).toHaveAccessibleName(section);
    for (const box of within(panel).queryAllByRole<HTMLInputElement>("textbox")) {
      // a field's value, or an editor's words
      const held = () => box.value ?? box.textContent;
      const was = held();
      await user.click(box);
      await user.keyboard("x{Tab}{Backspace}");
      expect(held()).toBe(was);
      // an example of what to type would pass for what is there
      expect(box.placeholder ?? "").toBe("");
      expect(box.closest("[data-tip]")).toHaveAttribute("data-tip", expect.stringMatching(/^read only: only ann/));
    }
    if (section === "Statement")
      for (const text of ["Statement", "Input format", "Output format", "Notes"])
        expect(within(panel).getByRole("group", { name: text })).toHaveAttribute("data-tip", expect.stringMatching(/^read only/));
    // whatever is not greyed out is only a way to look
    const live = within(panel).queryAllByRole<HTMLButtonElement>("button").filter((b) => !b.disabled && !b.closest(".lab-foot"));
    for (const b of live) if (b.isConnected) await user.click(b);
    for (const b of within(panel).queryAllByRole("button", { name: /^(add|remove|run|delete|duplicate|upload|reset|random)/i })) {
      expect(b).toBeDisabled();
      expect(b).toHaveAttribute("data-tip", expect.stringMatching(/^read only/));
    }
    await user.click(screen.getByRole("button", { name: new RegExp(`^${section}, `) }));
  }
  // long enough for an edit to have been saved, had one been made
  await new Promise((r) => setTimeout(r, 500));
  writes.forEach((w) => expect(w).not.toHaveBeenCalled());
});

it("folds the section list and leaves it folded for the next visit", async () => {
  const first = render(<ProjectView project={draft()} />);
  await userEvent.click(screen.getByRole("button", { name: "Hide the section list" }));
  first.unmount();
  render(<ProjectView project={draft()} />);
  await userEvent.click(screen.getByRole("button", { name: "Show the section list" }));
  expect(screen.getByRole("button", { name: "Hide the section list" })).toBeVisible();
});

it("keeps a script's crash to one line by the test's name, and gives the rest where its output would be", async () => {
  const report = "the test script does not compile: main.cpp:3:5: error\n    3 | int main(\n      |     ^~~~";
  vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 2, of: 2, step: "", message: null,
    tests: [{
      id: "b", stale: false, staleValid: false, staleVerdict: false, input: "", inputBytes: 0, answer: null, answerBytes: 0, output: null, outputBytes: 0,
      valid: false, fault: report, verdict: null, message: null, ms: 0, memoryKb: 0,
    }],
  });
  const tests = [newTest({ id: "a", input: "3" }), newTest({ id: "b", origin: "script", code: "int main(" })];
  render(<TestsTab project={{ ...draft(), tests, solution: { ...draft().solution, code: "print(1)" } }} />);
  await waitFor(() => expect(square("T2")).toHaveAccessibleName("T2, no input"));
  await userEvent.click(square("T2")!);
  const line = document.querySelector(".tst__status");
  expect(line).toHaveTextContent("main.cpp:3:5: error");
  expect(line).not.toHaveTextContent("int main(");
  expect(screen.getByText(/int main\(/, { selector: "pre" }).textContent).toBe(report);
  expect(screen.getByText(/the solution was not run/)).toBeVisible();
  expect(screen.queryByLabelText("Run report")).toBeNull();
});

it("says why the solution stopped where its output would be, or under the output typed for it", async () => {
  const tests = [
    newTest({ id: "a", sample: true, input: "3" }),
    newTest({ id: "b", sample: true, input: "4", answer: "custom", expected: "16" }),
    newTest({ id: "c", sample: true, input: "5" }),
  ];
  const crash = "the reference solution crashed with SIGSEGV";
  const read = vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 3, of: 3, step: "", message: null,
    tests: [
      { ...madeOf("a", ""), answer: null, output: null, verdict: null, message: crash },
      { ...madeOf("b", "16"), output: "", verdict: "TLE" },
      // edited since: the reason stays while it is being put right
      { ...madeOf("c", ""), answer: null, output: null, verdict: null, message: crash, stale: true },
    ],
  });
  const project = { ...draft(), tests, solution: { ...draft().solution, code: "print(1)" } };
  const user = userEvent.setup();
  const first = render(<TestsTab project={project} />);
  const why = () => document.querySelector(".sbox__pre");
  await waitFor(() => expect(why()).toHaveTextContent(crash));
  expect(square("S1")).toHaveAccessibleName("S1, no output");
  await user.click(square("S2")!);
  expect(why()).toHaveTextContent("The reference solution got time limit exceeded.");
  expect(square("S2")).toHaveTextContent("TLE");
  expect(screen.getByLabelText("Expected output")).toHaveValue("16");
  await user.click(square("S3")!);
  expect(why()).toHaveTextContent(crash);
  expect(screen.getByText("from the last run")).toBeVisible();
  expect(screen.queryByLabelText("Run report")).toBeNull();
  first.unmount();

  // one that does not compile is why no test has a result
  resetBuilds();
  read.mockResolvedValue({
    state: "failed", done: 0, of: 3, step: "", tests: [],
    message: "the reference solution does not compile: main.cpp:1:5: error",
  });
  render(<TestsTab project={project} />);
  for (const name of ["S1", "S2", "S3"]) {
    await user.click(square(name)!);
    await waitFor(() => expect(why()).toHaveTextContent("main.cpp:1:5: error"));
  }
  expect(document.querySelector(".tst__status")).toHaveTextContent("solution does not compile");
});

const madeOf = (id: string, answer: string): TestBuild => ({
  id, stale: false, staleValid: false, staleVerdict: false, input: "", inputBytes: 0, answer, answerBytes: answer.length, output: answer, outputBytes: answer.length,
  valid: true, fault: null, verdict: "AC", message: null, ms: 1, memoryKb: 1,
});

it("keeps a test's last output in place while it is built again, and says on that test why it stopped", async () => {
  const user = userEvent.setup();
  const tests = [madeOf("a", "41"), madeOf("b", "7")];
  vi.spyOn(labs, "readBuild")
    .mockResolvedValueOnce({ state: "done", done: 2, of: 2, step: "", message: null, tests })
    .mockResolvedValue({ state: "failed", done: 0, of: 1, step: "", message: "the judge went away", tests });
  // the service empties a test's row as its build begins
  const running = { state: "running" as const, done: 0, of: 1, step: "generate", message: null };
  vi.spyOn(labs, "build").mockResolvedValue({ ...running, tests: [] });
  vi.spyOn(labs, "progress").mockResolvedValueOnce(running).mockResolvedValue({ ...running, state: "failed" });
  vi.spyOn(labs, "patch").mockResolvedValue({ revision: 1, updated: draft().updated });
  const { container } = render(<TestsTab project={draft()} />);
  const output = () => screen.getAllByLabelText("printed by your solution")[0];
  await waitFor(() => expect(output()).toHaveTextContent("41"));

  await user.click(screen.getByRole("button", { name: "run" }));
  const busy = () => [...container.querySelectorAll<HTMLElement>(".tsq")].map((el) => el.dataset.look === "busy");
  expect(busy()).toEqual([true, false]);
  expect(container.querySelector("[aria-busy]")).toBeInTheDocument();
  await waitFor(() => expect(labs.progress).toHaveBeenCalled());
  expect(output()).toHaveTextContent("41");

  await waitFor(() => expect(busy()).toEqual([false, false]));
  expect(container.querySelector(".tst__status")).toHaveTextContent("the judge went away");
  await user.click(square("T1")!);
  expect(screen.queryByText(/the judge went away/, { selector: ".tst *" })).toBeNull();
});

it("takes right and wrong from the checker alone, and leads from one failed test to the next", async () => {
  const typed = (id: string) => newTest({ id, input: "3", answer: "custom", expected: "1 4" });
  const tests = [newTest({ id: "a", input: "2" }), typed("b"), typed("c"), newTest({ id: "d", input: "9" }), newTest({ id: "e" }), typed("f")];
  const other = { ...madeOf("", "1 4"), output: "3 4\n", outputBytes: 4 };
  vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 4, of: 6, step: "", message: null,
    // the same two files, turned down for one test and accepted for the other
    tests: [madeOf("a", "41"), { ...other, id: "b", verdict: "WA" }, { ...other, id: "c" }, { ...other, id: "f", output: "1\n4", outputBytes: 3 }],
  });
  const user = userEvent.setup();
  render(<TestsTab project={{ ...draft(), tests, checker: { ...draft().checker, mode: "custom", lang: "cpp20" } }} />);
  await waitFor(() => expect(square("T1")).toHaveAccessibleName("T1, correct answer: the checker returned true"));
  expect([...document.querySelectorAll<HTMLElement>(".tsq")].map((el) => el.dataset.look))
    .toEqual(["right", "wrong", "right", "waiting", "none", "right"]);

  // a test that has not been run is not one that failed
  expect(screen.getByRole("group", { name: "All the tests" })).toHaveTextContent("3 of 6 passed");
  await user.click(screen.getByRole("button", { name: "next failed →" }));
  expect(opened()).toBe("T2");
  expect(screen.queryByRole("button", { name: "next failed →" })).toBeNull();
  expect(screen.getByText("Wrong answer").closest(".sbox")).toHaveTextContent(/checker returned false.*your own C\+\+20 checker/);
  expect(screen.getByLabelText("printed by your solution")).toHaveTextContent("3 4");
  await user.click(square("T3")!);
  expect(screen.getByText("Correct answer").closest(".sbox")).toHaveTextContent(/checker returned true.*accepted it/);
  // spaces alone are not another answer
  await user.click(square("T6")!);
  expect(screen.getByText("Correct answer").closest(".sbox")).not.toHaveTextContent("accepted it");
});

it("puts a copy after its original and a new test last, open and ready to be written", async () => {
  const user = userEvent.setup();
  visit("/labs?tab=tests");
  vi.spyOn(labs, "read").mockResolvedValue(draft());
  vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: draft().updated });
  render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: "Duplicate sample 1" }));
  const input = () => screen.getByRole("textbox", { name: "Test input" });
  // the copy is no sample, so the statement still shows the one
  expect(strip()).toEqual(["S1", "T1", "T2"]);
  expect(opened()).toBe("T1");
  expect(input()).toHaveValue("3");
  expect(input()).toHaveFocus();

  await user.click(screen.getByRole("button", { name: "+ typed" }));
  expect(square("T3")).toHaveAccessibleName("T3, no input");
  // its square says all there is to say
  expect(square("T3")).not.toHaveAttribute("data-tip");
  // the box round an empty field goes as it is filled, and the caret stays
  await user.keyboard("78");
  expect(input()).toHaveValue("78");
  expect(square("T3")).toHaveAccessibleName("T3, no output yet");

  await user.click(screen.getByRole("button", { name: "+ script" }));
  expect(opened()).toBe("T4");
  // what a script prints is not there until it is run
  expect(square("T4")).toHaveAccessibleName("T4, no input");
  expect(document.activeElement).toHaveClass("ed__text");
});

/** The project as the service has it, its tests in place of the draft's. */
const open = (tests: Test[]) => {
  visit("/labs?tab=tests");
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), tests });
  vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: draft().updated });
};

it("offers no test the statement could not print whole as a sample, and lets go of one that has grown", async () => {
  const user = userEvent.setup();
  const long = "7 ".repeat(600);
  const big = { ...madeOf("a", "1"), input: "9 9", inputBytes: 700_000 };
  vi.spyOn(labs, "readBuild").mockResolvedValue({ state: "done", done: 1, of: 1, step: "", message: null, tests: [big] });
  open([newTest({ id: "a", origin: "script", code: "print(1)", sample: true }), newTest({ id: "b", input: long })]);
  render(<LiveProject />);
  await waitFor(() => expect(screen.getByText("truncated · first 3 B of 684 kB")).toBeVisible());
  expect(screen.getByRole("link", { name: "download printed by the script" }))
    .toHaveAttribute("href", "/api/labs/projects/h/build/a/input");
  const sample = () => screen.getByRole("button", { name: "sample" });
  await user.click(sample());
  expect(sample()).toBeDisabled();
  await user.click(square("T2")!);
  expect(sample()).toBeDisabled();
  expect(sample()).toHaveAttribute("aria-description", expect.stringMatching(/^too long to be a sample/));
});

it("starts a script's random values from the seed it is given, and a copy from its own", async () => {
  const user = userEvent.setup();
  open([newTest({ id: "a", origin: "script", code: "print(1)", sample: true })]);
  render(<LiveProject />);
  const seed = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Seed" });
  await user.type(await screen.findByRole("textbox", { name: "Seed" }), "0x42");
  expect(seed()).toHaveValue("42");
  await user.click(screen.getByRole("button", { name: "Duplicate sample 1" }));
  expect(seed()).toHaveValue("");
  await user.click(screen.getByRole("button", { name: "random" }));
  expect(seed().value).toMatch(/^[1-9]\d*$/);
  await user.click(square("S1")!);
  expect(seed()).toHaveValue("42");
});

it("renames the tests as one becomes a sample, and opens the next in place of one deleted", async () => {
  const user = userEvent.setup();
  open(["1", "2", "3"].map((input) => newTest({ id: `t${input}`, input })));
  render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: /^T2, / }));
  await user.click(screen.getByRole("button", { name: "sample" }));
  expect(strip()).toEqual(["S1", "T1", "T2"]);
  expect(opened()).toBe("S1");
  expect(screen.getByRole("heading", { name: "Sample 1" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Delete sample 1" }));
  await slide("delete");
  expect(strip()).toEqual(["T1", "T2"]);
  expect(opened()).toBe("T1");
  expect(square("T1")).toHaveFocus();
  expect(screen.getByLabelText("Test input")).toHaveValue("1");
});

it("selects tests with a modifier, a range with Shift, and deletes just those", async () => {
  const user = userEvent.setup();
  open(["1", "2", "3", "4", "5", "6"].map((input) => newTest({ id: `t${input}`, input, sample: input === "6" })));
  render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: /^T1, / }));
  const chosen = () => [...document.querySelectorAll('.tsq[aria-pressed="true"]')].map((el) => el.firstChild!.textContent);

  await user.keyboard("{Control>}");
  await user.click(square("T1")!);
  await user.click(square("T3")!);
  await user.keyboard("{/Control}");
  // from here a plain click selects too, and what is open stays open
  await user.click(square("T5")!);
  await user.click(square("T1")!);
  expect(chosen()).toEqual(["T3", "T5"]);
  expect(opened()).toBe("T1");
  await user.keyboard("{Escape}");
  expect(chosen()).toEqual([]);

  await user.click(square("T2")!);
  expect(opened()).toBe("T2");
  await user.keyboard("{Shift>}");
  await user.click(square("T4")!);
  await user.keyboard("{/Shift}");
  expect(chosen()).toEqual(["T2", "T3", "T4"]);
  await user.click(screen.getByRole("button", { name: "delete" }));
  expect(screen.getByText("Delete 3 tests?")).toBeVisible();
  expect(screen.getByText(/^T2, T3, T4\. This cannot be undone/)).toBeVisible();
  await slide("delete");
  // the open one went, so the next that stays is open in its place
  expect(strip()).toEqual(["S1", "T1", "T2"]);
  expect(opened()).toBe("T2");
  expect(screen.getByLabelText("Test input")).toHaveValue("5");
  expect(screen.getByRole("button", { name: "run all" })).toBeVisible();
});

it("ends the selecting with a cross, or with a click on anything else", async () => {
  const user = userEvent.setup();
  open([newTest({ id: "a", input: "1", sample: true }), newTest({ id: "b", input: "2" }), newTest({ id: "c", input: "3", sample: true })]);
  render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: "select" }));
  expect(screen.getByRole("button", { name: "delete" })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "select" }));
  expect(screen.queryByRole("group", { name: "Selected tests" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "select" }));
  // their words are plain: nothing is said on hover, not even by one that cannot be used yet
  expect(screen.getByRole("group", { name: "Selected tests" }).querySelector("[data-tip]")).toBeNull();
  await user.click(screen.getByRole("button", { name: "stop selecting" }));
  expect(screen.queryByRole("group", { name: "Selected tests" })).toBeNull();
  expect(document.querySelector(".tsq[aria-current]")).toHaveFocus();
  // so does a click anywhere else, which still does what it was for
  await user.click(screen.getByRole("button", { name: "select" }));
  await user.click(square("T1")!);
  await user.click(screen.getByRole("textbox", { name: "Test input" }));
  expect(screen.queryByRole("group", { name: "Selected tests" })).toBeNull();
  expect(screen.getByRole("textbox", { name: "Test input" })).toHaveFocus();
});

it("says in a toast what went wrong with the tests it ran, and nothing about a build it only read", async () => {
  const user = userEvent.setup();
  visit("/labs?project=h&tab=tests");
  const over = "the test script ran past its time limit of 10 s";
  const bad = (id: string, fault: string): TestBuild => ({ ...madeOf(id, ""), answer: null, valid: false, verdict: null, fault });
  const read = vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 2, of: 2, step: "", message: null, tests: [bad("a", over), bad("b", over)],
  });
  vi.spyOn(labs, "patch").mockResolvedValue({ revision: 1, updated: draft().updated });
  const running = { state: "running" as const, done: 0, of: 1, step: "generate", message: null };
  vi.spyOn(labs, "build").mockResolvedValue({ ...running, tests: [] });
  vi.spyOn(labs, "progress").mockResolvedValue({ ...running, state: "done" });
  render(<><ProjectView project={draft()} /><Toaster /></>);
  const said = () => [...document.querySelectorAll(".toast__text")].map((t) => t.textContent);
  const run = async (name: string) => {
    await waitFor(() => expect(screen.getAllByRole("button", { name })[0]).toBeEnabled());
    await user.click(screen.getAllByRole("button", { name })[0]);
  };
  await waitFor(() => expect(read).toHaveBeenCalled());
  expect(said()).toEqual([]);

  await run("run all");
  await waitFor(() => expect(said()).toEqual(["2 tests failed. The test script ran past its time limit of 10 s"]));

  // one test run alone speaks for itself only, whatever became of the others
  read.mockResolvedValue({
    state: "done", done: 1, of: 1, step: "", message: null,
    tests: [{ ...madeOf("a", ""), answer: null, verdict: null, message: "the reference solution crashed with SIGSEGV\nmore" }, bad("b", over)],
  });
  await run("run");
  await waitFor(() => expect(said().at(-1)).toBe("S1: The reference solution crashed with SIGSEGV"));

  vi.spyOn(labs, "build").mockRejectedValue(new Error("offline"));
  await run("run all");
  await waitFor(() => expect(said().at(-1)).toBe("Something went wrong; try again"));
});

it("offers a checker on streams no draft that was written to read lines", async () => {
  const user = userEvent.setup();
  const own = { ...draft().checker, mode: "custom" as const };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), checker: own });
  const save = vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: draft().updated });
  writeStored("aoj:labs:code:h:checker:python3", "def check(input, answer, output):\n    return False");
  visit("/labs?project=h&tab=checker");
  render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: /^C\+\+20/ }));
  await user.click(screen.getByRole("option", { name: "Python 3" }));
  await user.click(screen.getByRole("button", { name: "save" }));
  await waitFor(() => expect(save).toHaveBeenCalledWith("h", 1,
    { checker: { ...own, lang: "python3", code: starterOf("checker", "python3") } }));
});

it("keeps every error folded behind one mark that counts them, with the same one said once for many tests", async () => {
  const user = userEvent.setup();
  vi.spyOn(labs, "readiness").mockResolvedValue({
    ready: false,
    issues: [
      { level: "error", section: "overview", where: "Overview", text: "give it a title" },
      { level: "error", section: "tests", where: "Tests", text: "this problem has no sample" },
      { level: "error", section: "tests", where: "S1", code: "run", testId: "a", text: "not run yet" },
      { level: "error", section: "tests", where: "T1", code: "run", testId: "b", text: "not run yet" },
    ],
  });
  visit("/labs?project=h&tab=tests");
  render(<ProjectView project={draft()} />);
  const mark = await screen.findByRole("button", { name: "3 errors" });
  expect(screen.queryByText(/no sample/)).toBeNull();
  await user.click(mark);
  const lines = within(screen.getByRole("region", { name: "Errors" })).getAllByRole("button");
  expect(lines.map((l) => l.textContent)).toEqual([
    "Overviewgive it a titlefix →", "Teststhis problem has no samplefix →", "S1, T1not run yetfix →",
  ]);
  await user.click(lines[0]);
  expect(screen.queryByRole("region", { name: "Errors" })).toBeNull();
  expect(screen.getByRole("region", { name: "Overview" })).toBeVisible();
});

it("keeps a warning apart from the errors, and lets the project be published with it", async () => {
  const user = userEvent.setup();
  const spare: Readiness["issues"][number] = { level: "warning", section: "validator", where: "Validator", text: "there is none" };
  const asked = vi.spyOn(labs, "readiness")
    .mockResolvedValue({ ready: false, issues: [{ level: "error", section: "overview", where: "Overview", text: "give it a title" }, spare] });
  const { rerender } = render(<><ProjectView project={draft()} /><Toaster /></>);
  await user.click(await screen.findByRole("button", { name: "1 warning" }));
  const lines = () => within(screen.getByRole("region", { name: "Warnings" })).getAllByRole("button").map((l) => l.textContent);
  expect(lines()).toEqual(["Validatorthere is noneopen →"]);
  // one list at a time, and publishing opens the errors
  await user.click(screen.getByRole("button", { name: "publish" }));
  expect(screen.queryByRole("region", { name: "Warnings" })).toBeNull();
  expect(screen.getByRole("region", { name: "Errors" })).toHaveTextContent("give it a title");

  asked.mockResolvedValue({ ready: true, issues: [spare] });
  rerender(<><ProjectView project={{ ...draft(), revision: 92 }} /><Toaster /></>);
  await waitFor(() => expect(screen.queryByRole("button", { name: "1 error" })).toBeNull());
  expect(screen.getByRole("button", { name: "Validator, optional, has a warning" })).toBeVisible();
  // every section counts as ready, and the handle to publish with is there
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "7");
  await user.click(screen.getByRole("button", { name: "publish" }));
  expect(screen.getByRole("slider")).toBeVisible();
});

it("shows a test the validator turned down as one of its own, and the way to the validator", async () => {
  const user = userEvent.setup();
  const no = { ...madeOf("a", ""), valid: false, answer: null, output: null, verdict: null };
  vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 2, of: 2, step: "", message: null,
    tests: [{ ...no, fault: "the validator returned false" }, { ...no, id: "b", fault: "the validator exited with code 3: a script broke" }],
  });
  const tests = [newTest({ id: "a", input: "0" }), newTest({ id: "b", origin: "script", code: "print(1)" })];
  open(tests);
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), tests, validator: { lang: "cpp20", code: "bool valid() { return false; }", reads: "stdin" } });
  render(<LiveProject />);
  await waitFor(() => expect(square("T1")!.dataset.look).toBe("refused"));
  const box = () => screen.getByText("Not a valid input").closest(".sbox");
  expect(box()).toHaveTextContent(/validator returned false/);
  await user.click(square("T2")!);
  // its own words may name a script, which is not to say that the script failed
  expect(square("T2")!.dataset.look).toBe("refused");
  expect(box()).toHaveTextContent(/failed on it.*exited with code 3/);
  await user.click(screen.getByRole("button", { name: "open validator →" }));
  expect(screen.getByRole("region", { name: "Validator" })).toHaveTextContent("2 tests are not valid");
});

it("does not call the verdicts changed for an edit to the validator, nor the validator's word for one to the checker", async () => {
  const user = userEvent.setup();
  const on = { lang: "python3", code: "def valid():\n    return True", reads: "stdin", on: true };
  vi.spyOn(labs, "readBuild").mockResolvedValue({ state: "done", done: 1, of: 1, step: "", message: null, tests: [madeOf("a", "1")] });
  vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: draft().updated });
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), tests: [newTest({ id: "a", input: "1" })], validator: on });
  visit("/labs?project=h&tab=validator");
  render(<LiveProject />);
  const strip = () => document.querySelector(".strip")!;
  await waitFor(() => expect(strip()).toHaveTextContent("the test is valid"));

  act(() => patchProject("h", { validator: { ...on, code: "def valid():\n    return 1" } }));
  expect(strip()).toHaveTextContent("changed since the last run");
  await user.click(screen.getByRole("button", { name: /^Checker/ }));
  expect(strip()).toHaveTextContent("accepted on 1 of 1 test");

  act(() => patchProject("h", { validator: on, checker: { ...draft().checker, builtin: "yesno" } }));
  expect(strip()).toHaveTextContent("changed since the last run");
  await user.click(screen.getByRole("button", { name: /^Validator/ }));
  expect(strip()).toHaveTextContent("the test is valid");
});

it("switches the validator on with the sample to write in and the input format beside it, and keeps what is written once off", async () => {
  const user = userEvent.setup();
  const code = "def valid():\n    return True";
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), doc: { ...draft().doc, input: "One number, **n**." },
    validator: { lang: "python3", code: "def valid(n):\n    return n > 0", reads: "" } });
  const save = vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: draft().updated });
  const sent = async (validator: object) => {
    fireEvent.keyDown(document.activeElement!, { key: "s", ctrlKey: true });
    await waitFor(() => expect(save.mock.lastCall?.[2]).toEqual({ validator }));
  };
  visit("/labs?project=h&tab=validator");
  render(<LiveProject />);
  // one from before there was a step to run it counts as off
  await screen.findByRole("group", { name: /^Check every test/ });
  const run = () => screen.getByRole("button", { name: "run all tests" });
  expect(run()).toBeDisabled();
  expect(screen.queryByRole("textbox", { name: "Validator program" })).toBeNull();

  await user.click(screen.getByRole("button", { name: "on" }));
  const sample = starterOf("validator", "python3");
  await sent({ lang: "python3", code: sample, reads: "stdin", on: true });
  expect(run()).toBeEnabled();
  expect(screen.getByRole("textbox", { name: "Validator program" })).toHaveFocus();
  expect(screen.getByRole("complementary", { name: "Input format" })).toHaveTextContent("One number, n.");

  act(() => patchProject("h", { validator: { lang: "python3", code, reads: "stdin", on: true } }));
  await user.click(screen.getByRole("button", { name: "off" }));
  await sent({ lang: "python3", code, reads: "stdin", on: false });
  await user.click(screen.getByRole("button", { name: "on" }));
  await sent({ lang: "python3", code, reads: "stdin", on: true });

  await user.click(screen.getByRole("button", { name: "edit →" }));
  expect(await screen.findByRole("textbox", { name: "Input format" })).toHaveFocus();
});

it("has no mark while there is nothing wrong, and does not open its list by itself when there is again", async () => {
  const user = userEvent.setup();
  const wrong: Readiness = { ready: false, issues: [{ level: "error", section: "overview", where: "Overview", text: "give it a title" }] };
  const ready: Readiness = { ready: true, issues: [] };
  const asked = vi.spyOn(labs, "readiness").mockResolvedValue(wrong);
  visit("/labs?project=h&tab=tests");
  const { rerender } = render(<ProjectView project={draft()} />);
  await user.click(await screen.findByRole("button", { name: "1 error" }));
  asked.mockResolvedValue(ready);
  rerender(<ProjectView project={{ ...draft(), revision: 90 }} />);
  await waitFor(() => expect(screen.queryByRole("button", { name: /error/ })).toBeNull());
  asked.mockResolvedValue(wrong);
  rerender(<ProjectView project={{ ...draft(), revision: 91 }} />);
  expect(await screen.findByRole("button", { name: "1 error" })).toHaveAttribute("aria-expanded", "false");
});

it("goes on undoing a script after a preview, unless the script has changed since", async () => {
  const user = userEvent.setup();
  const script = newTest({ id: "b", origin: "script", code: "print(1)" });
  open([newTest({ id: "a", sample: true, input: "3" }), script]);
  render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: /^T1, / }));
  const code = () => screen.getByRole("textbox", { name: "Test script" });
  const look = async (meanwhile = () => {}) => {
    await user.click(screen.getByRole("button", { name: "preview" }));
    expect(screen.queryByRole("textbox", { name: "Test script" })).toBeNull();
    act(meanwhile);
    await user.click(screen.getByRole("button", { name: "edit" }));
    act(() => code().focus());
  };
  fill(code(), "x");
  await look();
  fireEvent.keyDown(code(), { key: "z", ctrlKey: true });
  expect(textIn(code())).toBe("print(1)");
  fireEvent.keyDown(code(), { key: "y", ctrlKey: true });
  expect(textIn(code())).toBe("x");

  await look(() => patchProject("h", { tests: [{ ...script, code: "another" }] }));
  fireEvent.keyDown(code(), { key: "z", ctrlKey: true });
  expect(textIn(code())).toBe("another");
});

it("puts the caret in the program of a section or a script as it is switched to, and leaves a field being typed in", async () => {
  const user = userEvent.setup();
  open([newTest({ id: "a", sample: true, input: "3" }), newTest({ id: "b", origin: "script", code: "print(1)", sample: true })]);
  render(<LiveProject />);
  // a script that was there already takes nothing as its test opens
  await user.click(await screen.findByRole("button", { name: /^S2, / }));
  expect(screen.getByRole("textbox", { name: "Test script" })).not.toHaveFocus();
  await user.click(square("S1")!);
  await user.click(screen.getByRole("button", { name: "script" }));
  expect(screen.getByRole("textbox", { name: "Test script" })).toHaveFocus();

  await user.click(screen.getByRole("button", { name: /^Solution, / }));
  expect(screen.getByRole("textbox", { name: "Reference solution" })).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "preview" }));
  await user.click(screen.getByRole("button", { name: "edit" }));
  expect(screen.getByRole("textbox", { name: "Reference solution" })).toHaveFocus();

  await user.click(screen.getByRole("button", { name: /^Checker, / }));
  await user.click(screen.getByRole("button", { name: "your own checker" }));
  expect(screen.getByRole("textbox", { name: "Checker" })).toHaveFocus();

  // back in the history, under somebody renaming the project
  await user.click(screen.getByRole("button", { name: "Histogram" }));
  const name = screen.getByRole("textbox", { name: "Project name" });
  act(() => visit("/labs?project=h&tab=solution"));
  expect(screen.getByRole("textbox", { name: "Reference solution" })).toBeVisible();
  expect(name).toHaveFocus();
});

it("asks before loading an oversized editable project and never substitutes truncated fields", async () => {
  reader(profile());
  visit("/labs?project=h");
  const read = vi.spyOn(labs, "read")
    .mockRejectedValueOnce(new ApiError(413, "This project has a large document."))
    .mockResolvedValueOnce(draft());
  render(<Labs />);
  const open = await screen.findByRole("button", { name: "Open full project" });
  expect(read).toHaveBeenCalledExactlyOnceWith("h", 512 * 1024);
  await userEvent.click(open);
  await waitFor(() => expect(read).toHaveBeenLastCalledWith("h", undefined));
});
