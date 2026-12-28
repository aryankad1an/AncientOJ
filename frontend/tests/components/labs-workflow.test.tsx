import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectList } from "@/components/labs/ProjectList";
import { ProjectView } from "@/components/labs/ProjectView";
import { TestsTab } from "@/components/labs/tabs/TestsTab";
import { labs, resetBuilds, resetProjects, useProject, type Readiness, type Stored, type TestBuild } from "@/lib/projects";
import { blankProject } from "@/lib/projects/model";
import { starterOf, test as newTest, type Test } from "@/lib/labs";
import { ApiError } from "@/lib/api";
import { writeStored } from "@/lib/drafts";
import { Toaster, forgetToasts } from "@/components/ui/Toast";
import { Labs } from "@/components/labs/Labs";
import { visit } from "../navigation";
import { profile, reader, slide } from "../things";

function draft(): Stored {
  return {
    ...blankProject("Histogram"),
    id: "h",
    title: "Largest rectangle",
    owner: "ann",
    role: "owner",
    done: 2,
    of: 6,
    published: null,
    revision: 1,
    tests: [newTest({ id: "a", sample: true, input: "3" }), newTest({ id: "b", input: "1" })],
  };
}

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
    issues: [{ section: "tests", where: "test 2", code: "run", testId: "b", text: "not run yet" }],
  });
});
afterEach(() => {
  resetProjects();
  resetBuilds();
  forgetToasts();
});

it("keeps the filtered shelf in project links and recovers from empty results", async () => {
  const user = userEvent.setup();
  vi.spyOn(labs, "list").mockResolvedValue([
    draft(),
    {
      ...draft(),
      name: "Shortest paths",
      id: "g",
      owner: "zoe",
      role: "coauthor",
      published: { code: "AOJ-P123", approved: true, withdrawn: false, edited: false },
    },
  ]);
  render(<ProjectList />);
  const find = await screen.findByRole("searchbox");
  await user.type(find, "@zoe");
  expect(screen.getByRole("link", { name: "Shortest paths" })).toHaveAttribute(
    "href",
    "/labs?q=%40zoe&project=g",
  );
  expect(screen.queryByRole("button", { name: "remove" })).toBeNull();
  await user.click(screen.getByRole("button", { name: /drafts/ }));
  await user.click(screen.getByRole("button", { name: "clear filters" }));
  expect(find).toHaveValue("");
  expect(screen.getByRole("link", { name: "Histogram" })).toBeVisible();
  await user.type(find, "p123");
  expect(screen.queryByRole("link", { name: "Histogram" })).toBeNull();
  await user.keyboard("{Escape}");
  expect(find).toHaveValue("");
});

it("allows a co-author to inspect issues and opens the exact test without offering publication", async () => {
  const user = userEvent.setup();
  render(<ProjectView project={{ ...draft(), role: "coauthor" }} />);
  expect(screen.queryByRole("button", { name: "publish" })).toBeNull();
  expect(await screen.findByRole("progressbar")).toHaveAttribute("aria-valuenow", "5");
  await user.click(screen.getByRole("button", { name: /review checks/ }));
  expect(screen.queryByRole("button", { name: /publish/ })).toBeNull();
  await user.click(await screen.findByRole("button", { name: "1 warning" }));
  await user.click(screen.getByRole("button", { name: /test 2.*not run yet/ }));
  expect(screen.getByRole("button", { name: "Collapse test 2" })).toHaveFocus();
});

/** Picks what the list of tests is narrowed to, from the one control on the section's bar. */
async function narrow(user: ReturnType<typeof userEvent.setup>, to: string) {
  await user.click(within(document.querySelector<HTMLElement>(".sbar")!).getByRole("button", { expanded: false }));
  await user.click(screen.getByRole("option", { name: to }));
}

it("keeps the original numbers and open rows when filtering a test plan", async () => {
  const user = userEvent.setup();
  const first = render(<TestsTab project={draft()} />);
  await user.click(screen.getByRole("button", { name: "Expand test 2" }));
  // left for another section and come back to
  first.unmount();
  render(<TestsTab project={draft()} />);
  await narrow(user, "samples · 1");
  expect(screen.queryByRole("button", { name: "Collapse test 2" })).toBeNull();
  await narrow(user, "all tests · 2");
  expect(screen.getByRole("button", { name: "Collapse test 2" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "collapse all" }));
  expect(screen.getByRole("button", { name: "Expand test 2" })).toBeVisible();
});

function LiveProject() {
  const { project } = useProject("h");
  return project && <ProjectView project={project} />;
}

it("discards a cancelled rename, rejects whitespace and retries the exact failed edit", async () => {
  const user = userEvent.setup();
  vi.spyOn(labs, "read").mockResolvedValue(draft());
  const save = vi
    .spyOn(labs, "patch")
    .mockRejectedValueOnce(new Error("offline"))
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
  await user.click(await screen.findByRole("button", { name: "retry save" }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls.map((c) => c[2])).toEqual([{ name: "Trees" }, { name: "Trees" }]);
  expect(screen.getByRole("heading", { level: 1, name: "Trees" })).toBeVisible();
});

it("takes a preview edit straight to the requested Markdown editor", async () => {
  visit("/labs?project=h&view=preview");
  render(<ProjectView project={draft()} />);
  await userEvent.click(screen.getByRole("button", { name: "edit output" }));
  expect(await screen.findByRole("textbox", { name: "Output format" })).toHaveFocus();
});

it("offers to publish only once a published project is edited, and warns that it is reviewed again", async () => {
  const user = userEvent.setup();
  vi.spyOn(labs, "read").mockResolvedValue({
    ...draft(),
    published: { code: "AOJ-P003", approved: true, withdrawn: false, edited: false },
  });
  vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: draft().updated });
  vi.spyOn(labs, "readiness").mockResolvedValue({ ready: true, issues: [] });
  render(<LiveProject />);
  const publish = await screen.findByRole("button", { name: "publish edits" });
  expect(publish).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "P003 · public · approved" }));
  expect(screen.getByText("The public page is up to date.")).toBeVisible();
  await user.keyboard("{Escape}");

  await user.type(screen.getByRole("textbox", { name: /Public title/ }), "s");
  await waitFor(() => expect(screen.getByText("Saved")).toBeVisible());
  expect(publish).toBeEnabled();
  await user.click(publish);
  expect(screen.getByText(/goes back to unreviewed/)).toBeVisible();
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: /review checks/ }));
  const checks = screen.getByRole("region", { name: "Checks" });
  await waitFor(() => expect(within(checks).getByText(/goes back to unreviewed/)).toBeVisible());
  expect(within(checks).getByRole("button", { name: "publish edits" })).toBeEnabled();
});

it("publishes edits from the bar: runs the test that changed, then sends the statement as it is saved", async () => {
  const user = userEvent.setup();
  const published = { code: "AOJ-P003", approved: false, withdrawn: false, edited: true };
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

it("opens the warnings when they stand in the way of publishing, known or found out by asking", async () => {
  const user = userEvent.setup();
  const published = { code: "AOJ-P003", approved: false, withdrawn: false, edited: true };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), published });
  vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 2, of: 2, step: "", message: null, tests: [madeOf("a", "1"), madeOf("b", "1")],
  });
  const ready = vi.spyOn(labs, "readiness")
    .mockResolvedValue({ ready: false, issues: [{ section: "statement", where: "Statement", text: "write it" }] });
  const send = vi.spyOn(labs, "publish").mockRejectedValue(new ApiError(409, "not ready to publish"));
  const page = render(<><LiveProject /><Toaster /></>);
  await screen.findByRole("button", { name: "Statement, needs work" });
  await user.click(screen.getByRole("button", { name: "publish edits" }));
  expect(screen.getByText("Not published: fix the warnings first")).toBeVisible();
  expect(within(screen.getByRole("region", { name: "Warnings" })).getByRole("button", { name: /write it/ })).toBeVisible();
  expect(send).not.toHaveBeenCalled();
  page.unmount();

  visit("/labs");
  ready.mockResolvedValueOnce({ ready: true, issues: [] });
  render(<><LiveProject /><Toaster /></>);
  await screen.findByRole("button", { name: "Statement, ready" });
  await user.click(screen.getByRole("button", { name: "publish edits" }));
  await user.keyboard("{End}");
  expect(await screen.findByText("Not published: fix the warnings first")).toBeVisible();
  // the report it had said there was nothing, so another is asked for
  expect(within(await screen.findByRole("region", { name: "Warnings" })).getByRole("button", { name: /write it/ })).toBeVisible();
});

it("asks before taking a problem out, and lets a co-author see where it stands but not do it", async () => {
  const user = userEvent.setup();
  const out = vi.spyOn(labs, "unpublish").mockResolvedValue(undefined as never);
  const published = { code: "AOJ-P003", approved: false, withdrawn: false, edited: false };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), published });
  const owner = render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: "P003 · public · unreviewed" }));
  const slide = screen.getByRole("slider", { name: "slide to unpublish" });
  await user.click(slide);
  expect(out).not.toHaveBeenCalled();
  await user.keyboard("{End}");
  expect(await screen.findByRole("button", { name: "P003 · withdrawn" })).toBeVisible();
  expect(screen.getByRole("button", { name: "publish again" })).toBeEnabled();
  owner.unmount();

  render(<ProjectView project={{ ...draft(), role: "coauthor", published }} />);
  await user.click(screen.getByRole("button", { name: "P003 · public · unreviewed" }));
  expect(screen.getByRole("link", { name: "view problem page" })).toHaveAttribute("href", "/problemset/AOJ-P003");
  expect(screen.queryByRole("slider")).toBeNull();
});

it("learns that its problem was approved elsewhere, on coming back to the project or to the tab", async () => {
  const published = { code: "AOJ-P003", approved: false, withdrawn: false, edited: false };
  const read = vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), published });
  const page = render(<LiveProject />);
  expect(await screen.findByRole("button", { name: "P003 · public · unreviewed" })).toBeVisible();
  page.unmount();

  const status = vi.spyOn(labs, "standing").mockResolvedValue({ ...published, approved: true });
  render(<LiveProject />);
  expect(await screen.findByRole("button", { name: "P003 · public · approved" })).toBeVisible();

  expect(read).toHaveBeenCalledTimes(1);
  status.mockResolvedValue({ ...published, withdrawn: true });
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(await screen.findByRole("button", { name: "P003 · withdrawn" })).toBeVisible();
});

it("lets an operator take anybody's problem out, saying who can bring it back", async () => {
  const user = userEvent.setup();
  const out = vi.spyOn(labs, "unpublish").mockResolvedValue(undefined as never);
  const published = { code: "AOJ-P003", approved: true, withdrawn: false, edited: false };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), role: "viewer", published });
  reader(profile({ username: "opal", operator: true }));
  render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: "P003 · public · approved" }));
  expect(screen.getByText(/Its page and submissions stay. Only ann can publish it again./)).toBeVisible();
  await user.click(screen.getByRole("slider", { name: "slide to unpublish" }));
  await user.keyboard("{End}");
  expect(await screen.findByRole("button", { name: "P003 · withdrawn" })).toBeVisible();
  expect(out).toHaveBeenCalledOnce();
});

it("opens somebody's project to an operator in the same view, where nothing typed or pressed changes it", async () => {
  const user = userEvent.setup();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const tests = [
    newTest({ id: "a", sample: true, input: "3", note: "Three is three.", answer: "custom", expected: "3" }),
    newTest({ id: "b", origin: "script", code: "print(rnd.next(9))", lang: "python3", seed: "7" }),
  ];
  const project: Stored = {
    ...draft(), role: "viewer", tests, solution: { lang: "python3", code: "print(input())" },
    doc: { statement: "Print **it**.", input: "One number.", output: "It.", notes: "" },
    files: [{ id: "p", name: "a.png", type: "image/png", bytes: 1, w: 1, h: 1, added: "", url: "/a" }],
    checker: { ...draft().checker, mode: "custom", code: "def check(inp, ans): return True" },
    published: { code: "AOJ-P003", approved: false, withdrawn: false, edited: true },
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
}, 20_000);

it("folds the section list and leaves it folded for the next visit", async () => {
  const first = render(<ProjectView project={draft()} />);
  await userEvent.click(screen.getByRole("button", { name: "Hide the section list" }));
  first.unmount();
  render(<ProjectView project={draft()} />);
  await userEvent.click(screen.getByRole("button", { name: "Show the section list" }));
  expect(screen.getByRole("button", { name: "Hide the section list" })).toBeVisible();
});

it("keeps a script's crash to one line in the row, and gives the rest where its output would be", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const report = "the test script does not compile: main.cpp:3:5: error\n    3 | int main(\n      |     ^~~~";
  vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 2, of: 2, step: "", message: null,
    tests: [{
      id: "b", stale: false, input: "", inputBytes: 0, answer: null, answerBytes: 0, output: null, outputBytes: 0,
      valid: false, fault: report, verdict: null, message: null, ms: 0, memoryKb: 0,
    }],
  });
  const tests = [newTest({ id: "a", input: "3" }), newTest({ id: "b", origin: "script", code: "int main(" })];
  render(<TestsTab project={{ ...draft(), tests, solution: { ...draft().solution, code: "print(1)" } }} />);
  const row = await screen.findByRole("button", { name: "Expand test 2" });
  await waitFor(() => expect(row).toHaveTextContent("main.cpp:3:5: error"));
  expect(row).not.toHaveTextContent("int main(");
  await userEvent.click(row);
  expect(within(screen.getByRole("group", { name: "why the script stopped" })).getByText(/int main\(/).textContent).toBe(report);
  expect(screen.getByText(/Your solution was not run/)).toBeVisible();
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
  const first = render(<TestsTab project={project} />);
  const panes = () => screen.getAllByRole("group", { name: "why your solution stopped" });
  await waitFor(() => expect(panes()).toHaveLength(2));
  expect(panes()[0]).toHaveTextContent(crash);
  expect(panes()[1]).toHaveTextContent("The reference solution got time limit exceeded.");
  expect(screen.getAllByLabelText("Expected output")[0]).toHaveValue("16");
  expect(screen.getByRole("group", { name: "from the last run" })).toHaveTextContent(crash);
  expect(screen.queryByLabelText("Run report")).toBeNull();
  first.unmount();

  // one that does not compile is why no test has a result
  resetBuilds();
  read.mockResolvedValue({
    state: "failed", done: 0, of: 3, step: "", tests: [],
    message: "the reference solution does not compile: main.cpp:1:5: error",
  });
  render(<TestsTab project={project} />);
  await waitFor(() => expect(panes()).toHaveLength(3));
  expect(screen.getAllByText(/main.cpp:1:5: error/, { selector: "pre" })).toHaveLength(3);
  expect(screen.getByRole("button", { name: "Collapse test 1" })).toHaveTextContent("solution does not compile");
});

const madeOf = (id: string, answer: string): TestBuild => ({
  id, stale: false, input: "", inputBytes: 0, answer, answerBytes: answer.length, output: answer, outputBytes: answer.length,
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

  await user.click(screen.getAllByRole("button", { name: "run" })[0]);
  const busy = () => [...container.querySelectorAll(".case")].map((c) => !!c.querySelector("[aria-busy]"));
  expect(busy()).toEqual([true, false]);
  await waitFor(() => expect(labs.progress).toHaveBeenCalled());
  expect(output()).toHaveTextContent("41");

  await waitFor(() => expect(busy()).toEqual([false, false]), { timeout: 3000 });
  expect(screen.getByRole("button", { name: "Collapse test 1" })).toHaveTextContent("the judge went away");
  expect(screen.getByRole("button", { name: "Expand test 2" })).not.toHaveTextContent("the judge went away");
});

it("tells tests apart by what is in them, and shows what the solution printed where it disagrees", async () => {
  const tests = [
    newTest({ id: "a", input: "2\n1 2\n" }),
    newTest({ id: "b", input: "3", answer: "custom", expected: "0" }),
    newTest({ id: "c", input: "9" }),
  ];
  vi.spyOn(labs, "readBuild").mockResolvedValue({
    state: "done", done: 2, of: 2, step: "", message: null,
    tests: [madeOf("a", "41"), { ...madeOf("b", "0"), verdict: "WA", output: "-1\n" }],
  });
  const run = vi.spyOn(labs, "build").mockReturnValue(new Promise(() => {}));
  render(<TestsTab project={{ ...draft(), tests }} />);
  const row = (n: number) => screen.queryByRole("button", { name: `Expand test ${n}` });
  await waitFor(() => expect(row(1)).toHaveTextContent("2 ↵ 1 241AC"));

  // a test that has not been run is not one that failed
  const user = userEvent.setup();
  await narrow(user, "failed · 1");
  expect([row(1), row(3)]).toEqual([null, null]);
  await userEvent.click(row(2)!);
  expect(screen.getByLabelText("printed by your solution instead")).toHaveTextContent("-1");

  await narrow(user, "not run · 1");
  await userEvent.click(screen.getByRole("button", { name: "run this one" }));
  await waitFor(() => expect(run).toHaveBeenCalledWith("h", ["c"]));
});

it("puts a copy under its original and a new test last, open and ready to be written", async () => {
  const user = userEvent.setup();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  visit("/labs?tab=tests");
  vi.spyOn(labs, "read").mockResolvedValue(draft());
  vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: draft().updated });
  render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: "Duplicate test 1" }));
  const inputs = () => screen.getAllByRole("textbox", { name: "Test input", hidden: true });
  expect(inputs().map((t) => (t as HTMLTextAreaElement).value)).toEqual(["3", "3", "1"]);
  expect(inputs()[1]).toHaveFocus();
  // the statement still shows the one sample
  expect(screen.getAllByRole("button", { name: "sample", pressed: true, hidden: true })).toHaveLength(1);

  await user.click(screen.getByRole("button", { name: "type a test" }));
  await user.keyboard("7");
  expect(inputs().map((t) => (t as HTMLTextAreaElement).value)).toEqual(["3", "3", "1", "7"]);

  await user.click(screen.getByRole("button", { name: "generate one with a script" }));
  expect(document.activeElement).toHaveClass("ed__text");
});

/** The project as the service has it, its tests in place of the draft's. */
const open = (tests: Test[]) => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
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
  await screen.findByRole("button", { name: "Expand test 2" });
  const rows = () => [...document.querySelectorAll<HTMLElement>(".case")].map((el) => within(el));
  await waitFor(() => expect(rows()[0].getByText("truncated · first 3 B of 684 kB")).toBeVisible());
  expect(rows()[0].getByRole("link", { name: "download printed by the script" }))
    .toHaveAttribute("href", "/api/labs/projects/h/build/a/input");
  await user.click(screen.getByRole("button", { name: "Expand test 2" }));
  expect(rows()[1].getByRole("button", { name: "sample" })).toBeDisabled();
  expect(rows()[1].getByRole("button", { name: "sample" }))
    .toHaveAttribute("aria-description", expect.stringMatching(/^too long to be a sample/));
  await user.click(rows()[0].getByRole("button", { name: "sample" }));
  expect(rows()[0].getByRole("button", { name: "sample" })).toBeDisabled();
});

it("starts a script's random values from the seed it is given, and a copy from its own", async () => {
  const user = userEvent.setup();
  open([newTest({ id: "a", origin: "script", code: "print(1)", sample: true })]);
  render(<LiveProject />);
  const seed = () => screen.getAllByRole("textbox", { name: "Seed" });
  await screen.findByRole("textbox", { name: "Seed" });
  await user.type(seed()[0], "0x42");
  expect(seed()[0]).toHaveValue("42");
  await user.click(screen.getByRole("button", { name: "Duplicate test 1" }));
  expect(seed().map((el) => (el as HTMLInputElement).value)).toEqual(["42", ""]);
  await user.click(screen.getAllByRole("button", { name: "random" })[1]);
  expect((seed()[1] as HTMLInputElement).value).toMatch(/^[1-9]\d*$/);
});

it("marks, copies and deletes a test from its row, without opening it", async () => {
  const user = userEvent.setup();
  open([newTest({ id: "a", input: "3" }), newTest({ id: "b", input: "1" })]);
  render(<LiveProject />);
  const row = async (n: number) => within(await screen.findByRole("group", { name: `Test ${n}` }));
  await user.click((await row(2)).getByRole("button", { name: "sample" }));
  expect((await row(2)).getByRole("button", { name: "sample" })).toHaveAttribute("aria-pressed", "true");
  await user.click((await row(1)).getByRole("button", { name: "Delete test 1" }));
  await slide("delete");
  expect(screen.getByRole("button", { name: "Expand test 1" })).toHaveTextContent("011");
  expect(screen.queryByRole("button", { name: /test 2$/ })).toBeNull();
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
  await waitFor(() => expect(said()).toEqual(["2 tests failed. The test script ran past its time limit of 10 s"]), { timeout: 3000 });

  // one test run alone speaks for itself only, whatever became of the others
  read.mockResolvedValue({
    state: "done", done: 1, of: 1, step: "", message: null,
    tests: [{ ...madeOf("a", ""), answer: null, verdict: null, message: "the reference solution crashed with SIGSEGV\nmore" }, bad("b", over)],
  });
  await run("run");
  await waitFor(() => expect(said().at(-1)).toBe("Test 1: The reference solution crashed with SIGSEGV"), { timeout: 3000 });

  vi.spyOn(labs, "build").mockRejectedValue(new Error("offline"));
  await run("run all");
  await waitFor(() => expect(said().at(-1)).toBe("Something went wrong; try again"), { timeout: 3000 });
});

it("offers a checker on streams no draft that was written to read lines", async () => {
  const user = userEvent.setup();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const own = { ...draft().checker, mode: "custom" as const };
  vi.spyOn(labs, "read").mockResolvedValue({ ...draft(), checker: own });
  const save = vi.spyOn(labs, "patch").mockResolvedValue({ revision: 2, updated: draft().updated });
  writeStored("aoj:labs:code:h:checker:python3", "def check(input, answer, output):\n    return False");
  visit("/labs?project=h&tab=checker");
  render(<LiveProject />);
  await user.click(await screen.findByRole("button", { name: /^C\+\+20/ }));
  await user.click(screen.getByRole("option", { name: "Python 3" }));
  await waitFor(() => expect(save).toHaveBeenCalledWith("h", 1,
    { checker: { ...own, lang: "python3", code: starterOf("checker", "python3") } }, false));
});

it("keeps every warning folded behind one mark that counts them, with the same one said once for many tests", async () => {
  const user = userEvent.setup();
  vi.spyOn(labs, "readiness").mockResolvedValue({
    ready: false,
    issues: [
      { section: "overview", where: "Overview", text: "give it a title" },
      { section: "tests", where: "Tests", text: "this problem has no sample" },
      { section: "tests", where: "test 1", code: "run", testId: "a", text: "not run yet" },
      { section: "tests", where: "test 2", code: "run", testId: "b", text: "not run yet" },
    ],
  });
  visit("/labs?project=h&tab=tests");
  render(<ProjectView project={draft()} />);
  const mark = await screen.findByRole("button", { name: "3 warnings" });
  expect(screen.queryByText(/no sample/)).toBeNull();
  await user.click(mark);
  const lines = within(screen.getByRole("region", { name: "Warnings" })).getAllByRole("button");
  expect(lines.map((l) => l.textContent)).toEqual([
    "Overviewgive it a titlefix →", "Teststhis problem has no samplefix →", "tests 1, 2not run yetfix →",
  ]);
  await user.click(lines[0]);
  expect(screen.queryByRole("region", { name: "Warnings" })).toBeNull();
  expect(screen.getByRole("region", { name: "Overview" })).toBeVisible();
});

it("has no warning mark while there is nothing to warn of, and does not open its list by itself when there is again", async () => {
  const user = userEvent.setup();
  const wrong: Readiness = { ready: false, issues: [{ section: "overview", where: "Overview", text: "give it a title" }] };
  const ready: Readiness = { ready: true, issues: [] };
  const asked = vi.spyOn(labs, "readiness").mockResolvedValue(wrong);
  visit("/labs?project=h&tab=tests");
  const { rerender } = render(<ProjectView project={draft()} />);
  await user.click(await screen.findByRole("button", { name: "1 warning" }));
  asked.mockResolvedValue(ready);
  rerender(<ProjectView project={{ ...draft(), revision: 90 }} />);
  await waitFor(() => expect(screen.queryByRole("button", { name: /warning/ })).toBeNull());
  asked.mockResolvedValue(wrong);
  rerender(<ProjectView project={{ ...draft(), revision: 91 }} />);
  expect(await screen.findByRole("button", { name: "1 warning" })).toHaveAttribute("aria-expanded", "false");
});

it("puts the caret in the program of a section or a script as it is switched to, and leaves a field being typed in", async () => {
  const user = userEvent.setup();
  open([newTest({ id: "a", sample: true, input: "3" }), newTest({ id: "b", origin: "script", code: "print(1)", sample: true })]);
  render(<LiveProject />);
  await screen.findByRole("button", { name: "Collapse test 1" });
  // a script that was there already takes nothing as the list opens
  expect(screen.getByRole("textbox", { name: "Test script" })).not.toHaveFocus();
  await user.click(screen.getAllByRole("button", { name: "script" })[0]);
  expect(screen.getAllByRole("textbox", { name: "Test script" })[0]).toHaveFocus();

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
