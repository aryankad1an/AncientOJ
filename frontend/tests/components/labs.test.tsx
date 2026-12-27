import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { expect, it, vi } from "vitest";
import { CodeField } from "@/components/labs/CodeField";
import { ProjectRow } from "@/components/labs/ProjectList";
import { TestRow } from "@/components/labs/TestRow";
import { TestsTab } from "@/components/labs/tabs/TestsTab";
import { MemberPicker } from "@/components/ui";
import { api } from "@/lib/api";
import { FRAMES } from "@/lib/labs/vocab";
import { LIBRARY, starterOf, test as newTest } from "@/lib/labs";
import { forgetMentions } from "@/lib/mentions";
import { labs, type Summary } from "@/lib/projects/api";
import { resetBuilds } from "@/lib/projects/build";
import { blankProject } from "@/lib/projects/model";

const summary = (published: Summary["published"]): Summary => ({
  id: "p1",
  name: "Sum of two",
  kind: "problem",
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-02T10:00:00Z",
  title: "Sum of Two",
  owner: "ann",
  role: "owner",
  done: 8,
  of: 8,
  published,
});

const row = (published: Summary["published"]) =>
  render(<ProjectRow project={summary(published)} n={1} href="/labs?project=p1" onDuplicate={() => {}} onRemove={() => {}} />);

it("a withdrawn project names its code, says it is out of the problemset, and may be removed", () => {
  row({ code: "AOJ-P003", approved: true, withdrawn: true, edited: true });
  expect(screen.getByRole("link", { name: "AOJ-P003" })).toHaveAttribute("href", "/problemset/AOJ-P003");
  // a problem nobody is shown has no public page to be behind
  expect(screen.getByText(/out of the problemset/)).not.toHaveTextContent("not public yet");
  expect(screen.getByRole("button", { name: "remove" })).toBeEnabled();
});

it("a project in the problemset is unpublished before it is removed", () => {
  row({ code: "AOJ-P003", approved: false, withdrawn: false, edited: true });
  expect(screen.getByText(/public · unreviewed/)).toHaveTextContent("edits not public yet");
  expect(screen.getByRole("button", { name: "remove" })).toBeDisabled();
});

/** The co-authors field as the overview holds it, for the owner ann. */
function Credits({ start }: { start: string[] }) {
  const [credited, setCredited] = useState(start);
  return <MemberPicker value={credited} onChange={setCredited} leave={["ann"]} label="Co-authors" empty="nobody yet" />;
}

it("credits a member found by handle, and takes one off with a click", async () => {
  forgetMentions();
  const members = ["ann", "bob", "cal", "cat"];
  vi.spyOn(api, "users").mockImplementation(async (q) =>
    members.filter((h) => h.startsWith(q)).map((handle) => ({ handle, firstName: "", lastName: "", avatar: null })),
  );
  const user = userEvent.setup();
  render(<Credits start={["bob"]} />);
  const field = screen.getByRole("combobox", { name: "add to co-authors" });

  // the owner is never offered, nor anybody credited already
  await user.type(field, "@");
  expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["@cal", "@cat"]);
  await user.keyboard("{ArrowDown}{Enter}");
  expect(screen.getByRole("button", { name: "remove @cat" })).toBeInTheDocument();
  expect(field).toHaveValue("");

  // a handle typed out in full is looked up when it is added, suggestions or not
  await user.type(field, "cal");
  await user.click(screen.getByRole("button", { name: "add" }));
  expect(await screen.findByRole("button", { name: "remove @cal" })).toBeInTheDocument();
  await user.type(field, "zed{Enter}");
  expect(await screen.findByText("no member goes by @zed")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "remove @bob" }));
  expect(screen.getAllByRole("button", { name: /^remove @/ }).map((b) => b.textContent)).toEqual(["@cat ×", "@cal ×"]);
});

it("opens every sample when the tests are opened, and any other test when asked", async () => {
  resetBuilds();
  vi.spyOn(labs, "readBuild").mockReturnValue(new Promise(() => {}));
  const tests = [
    newTest({ id: "a", sample: true, input: "1\n" }),
    newTest({ id: "b", input: "2\n" }),
    newTest({ id: "c", sample: true, input: "3\n" }),
  ];
  const { container } = render(<TestsTab project={{ ...blankProject("sum"), id: "p1", tests }} />);
  const open = () => [...container.querySelectorAll(".case")].map((c) => c.hasAttribute("data-open"));
  expect(open()).toEqual([true, false, true]);

  await userEvent.click(screen.getByRole("button", { name: "Expand test 2" }));
  expect(open()).toEqual([true, true, true]);
  // running them is the section's own, so it is on the section's bar
  expect(container.querySelector(".sbar")).toContainElement(screen.getByRole("button", { name: "run all" }));
});

it("keeps a test's switches in place as its input goes from typed to a script, so their fills can move", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const nothing = () => {};
  // a typed test made before today's starting script carries the one it had then
  const old = FRAMES.generatorOne.cpp20;
  function Row() {
    const [test, setTest] = useState(newTest({ id: "a", input: "1\n", code: `${old.head}\n${old.body}\n${old.tail}` }));
    return (
      <TestRow n={1} test={test} slot="p1" files="/f" build={undefined} building={false} locked={false} full={false} failed=""
        hasSolution open onToggle={nothing} onChange={(patch) => setTest((was) => ({ ...was, ...patch }))}
        onRun={nothing} onCopy={nothing} onRemove={nothing} onSolution={nothing} />
    );
  }
  render(<Row />);
  const script = screen.getByRole("button", { name: "script" });
  const solution = screen.getByRole("button", { name: "from solution" });
  await userEvent.click(script);
  expect(screen.getByRole("textbox", { name: "Test script" })).toHaveTextContent("min(left - t, 2 * left / (t + 1))");
  expect(screen.getByRole("button", { name: "script" })).toBe(script);
  expect(script).toHaveAttribute("data-on", "true");
  expect(screen.getByRole("button", { name: "from solution" })).toBe(solution);
});

it("puts a ready-made script in at once, keeps it across languages, and asks before it replaces written code", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  localStorage.clear();
  const start = { lang: "cpp20", code: starterOf("generator", "cpp20") };
  const changed = vi.fn<(at: typeof start) => void>();
  const now = () => changed.mock.lastCall![0];
  function Field() {
    const [at, setAt] = useState(start);
    useEffect(() => changed(at), [at]);
    return (
      <CodeField label="Test script" kind="generator" ready="generator" slot="p1:ready" lang={at.lang} code={at.code}
        onChange={(patch) => setAt((was) => ({ ...was, ...patch }))} />
    );
  }
  render(<Field />);
  const user = userEvent.setup();
  const code = (id: string, lang = "cpp20") => LIBRARY.generator.find((r) => r.id === id)!.code![lang];
  const pick = async (word: string) => {
    await user.click(screen.getByRole("button", { name: "ready-made" }));
    // found by what it is for, not only by its name
    await user.type(screen.getByRole("textbox", { name: "find a script" }), `${word}{Enter}`);
  };

  await pick("maze");
  expect(now().code).toBe(code("grid"));
  // nothing written is lost by going from one ready-made script to another
  await pick("tree random");
  expect(now().code).toBe(code("tree"));

  await user.click(screen.getByRole("button", { name: /C\+\+20/ }));
  await user.click(screen.getByRole("option", { name: "Python 3" }));
  expect(now()).toEqual({ lang: "python3", code: code("tree", "python3") });

  const mine = "def generate(rnd):\n    print(7)";
  const file = new File([mine], "mine.py");
  await user.upload(document.querySelector<HTMLInputElement>("input[type=file]")!, file);
  await waitFor(() => expect(now().code).toBe(mine));
  await pick("maze");
  expect(now().code).toBe(mine);
  await user.click(screen.getByRole("button", { name: "keep it" }));
  expect(now().code).toBe(mine);
  await pick("maze");
  await user.click(screen.getByRole("button", { name: "replace" }));
  expect(now().code).toBe(code("grid", "python3"));
});
