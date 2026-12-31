import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { CodeField } from "@/components/labs/CodeField";
import { ProjectRow } from "@/components/labs/ProjectList";
import { TestPanel } from "@/components/labs/TestPanel";
import { MemberPicker, MenuPanel } from "@/components/ui";
import { api } from "@/lib/api";
import { FRAMES } from "@/lib/labs/vocab";
import vocabulary from "@/data/labs.json";
import { LIBRARY, starterOf, test as newTest } from "@/lib/labs";
import { forgetMentions } from "@/lib/mentions";
import type { Summary } from "@/lib/projects/api";
import { MOST_TEMPLATES, templatesApi, type Template } from "@/lib/templates";
import { slide } from "../things";

/** What the account keeps for Labs. */
let kept: Template[];
beforeEach(() => {
  kept = [];
  vi.spyOn(templatesApi, "list").mockImplementation(async (shelf) => (shelf === "labs" ? [...kept] : []));
  vi.spyOn(templatesApi, "add").mockImplementation(async (t) => {
    const made = { id: `t${kept.length}`, ...t };
    kept.push(made);
    return made;
  });
  vi.spyOn(templatesApi, "remove").mockImplementation(async (id) => {
    kept = kept.filter((t) => t.id !== id);
  });
});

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
  row({ code: "AOJ-P003", approved: true, waiting: false, withdrawn: true, edited: true });
  expect(screen.getByRole("link", { name: "AOJ-P003" })).toHaveAttribute("href", "/problemset/AOJ-P003");
  // a problem nobody is shown has no public page to be behind
  expect(screen.getByText(/out of the problemset/)).not.toHaveTextContent("not published yet");
  expect(screen.getByRole("button", { name: "remove" })).toBeEnabled();
});

it("a project in the problemset is unpublished before it is removed", () => {
  row({ code: "AOJ-P003", approved: false, waiting: false, withdrawn: false, edited: true });
  expect(screen.getByText(/waiting for approval/)).toHaveTextContent("edits not published yet");
  expect(screen.getByRole("button", { name: "remove" })).toBeDisabled();
});

it("on a phone a row's actions are marks that name the project, and removing still takes a slide", async () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: !q.includes("min-width"), addEventListener() {}, removeEventListener() {} }));
  const onDuplicate = vi.fn(), onRemove = vi.fn();
  render(<ProjectRow project={summary(null)} n={1} href="/labs?project=p1" onDuplicate={onDuplicate} onRemove={onRemove} />);
  await userEvent.click(screen.getByRole("button", { name: "Duplicate Sum of two" }));
  expect(onDuplicate).toHaveBeenCalledOnce();
  await userEvent.click(screen.getByRole("button", { name: "Remove Sum of two" }));
  expect(onRemove).not.toHaveBeenCalled();
  await slide("remove");
  await waitFor(() => expect(onRemove).toHaveBeenCalledOnce());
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

it("keeps a test's switches in place as its input goes from typed to a script, so their fills can move", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const nothing = () => {};
  // a typed test made before today's starting script carries the one it had then
  const old = FRAMES.generatorOne.cpp20;
  function Open() {
    const [test, setTest] = useState(newTest({ id: "a", input: "1\n", code: `${old.head}\n${old.body}\n${old.tail}` }));
    return (
      <TestPanel test={test} name="T1" slot="p1" files="/f" build={undefined} building={false} locked={false} full={false} failed=""
        hasSolution checker="yours" onChange={(patch) => setTest((was) => ({ ...was, ...patch }))}
        onScript={nothing} onRun={nothing} onCopy={nothing} onRemove={nothing} onSolution={nothing} onValidator={() => {}} onChecker={nothing} />
    );
  }
  render(<Open />);
  const script = screen.getByRole("button", { name: "script" });
  const solution = screen.getByRole("button", { name: "from solution" });
  await userEvent.click(script);
  expect(screen.getByRole("textbox", { name: "Test script" })).toHaveTextContent("rnd.perm(n)");
  expect(screen.getByRole("button", { name: "script" })).toBe(script);
  expect(script).toHaveAttribute("data-on", "true");
  expect(screen.getByRole("button", { name: "from solution" })).toBe(solution);
});

it("puts a default template in at once, keeps it across languages, and asks before it replaces written code", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  localStorage.clear();
  const start = { lang: "cpp20", code: starterOf("generator", "cpp20") };
  const changed = vi.fn<(at: typeof start) => void>();
  const now = () => changed.mock.lastCall![0];
  function Field() {
    const [at, setAt] = useState(start);
    useEffect(() => changed(at), [at]);
    return (
      <CodeField label="Test script" kind="generator" templates slot="p1:ready" lang={at.lang} code={at.code}
        onChange={(patch) => setAt((was) => ({ ...was, ...patch }))} />
    );
  }
  render(<Field />);
  const user = userEvent.setup();
  const code = (id: string, lang = "cpp20") => LIBRARY.generator.find((r) => r.id === id)!.code[lang];
  const pick = async (word: string) => {
    await user.click(screen.getByRole("button", { name: "templates" }));
    // found by what it is for, not only by its name
    await user.type(screen.getByRole("textbox", { name: "find a script" }), `${word}{Enter}`);
  };

  await pick("maze");
  expect(now().code).toBe(code("grid"));
  // nothing written is lost by going from one template to another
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
  await user.keyboard("{Escape}");
  expect(now().code).toBe(mine);
  await pick("maze");
  await slide("replace");
  expect(now().code).toBe(code("grid", "python3"));
});

it("leaves a checker that is what they once started as as it is, since it judges with it", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const changed = vi.fn();
  render(<CodeField label="Checker" kind="checker" slot="p1:old" lang="cpp20" onChange={changed}
    code={starterOf("checker", "cpp20", vocabulary.frames.checkerWords.cpp20)} />);
  expect(changed).not.toHaveBeenCalled();
});

it("highlights what the pointer moves to, and not what scrolls in under it", async () => {
  render(<MenuPanel value="" options={["one", "two", "three"].map((v) => ({ value: v, label: v }))} onChoose={() => {}} />);
  const [, two, three] = screen.getAllByRole("option");
  fireEvent.mouseMove(two, { clientX: 5, clientY: 40 });
  expect(two).toHaveAttribute("data-active", "true");
  fireEvent.mouseMove(three, { clientX: 5, clientY: 40 });
  expect(two).toHaveAttribute("data-active", "true");
  fireEvent.mouseMove(three, { clientX: 6, clientY: 40 });
  expect(three).toHaveAttribute("data-active", "true");
});

it("keeps the setter's own code as a template, and asks before one takes the place of a draft in its language", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  localStorage.clear();
  const mine = "def generate(rnd):\n    print(7)";
  const changed = vi.fn<(at: { lang: string; code: string }) => void>();
  const now = () => changed.mock.lastCall![0];
  function Field({ project }: { project: string }) {
    const [at, setAt] = useState({ lang: "python3", code: mine });
    useEffect(() => changed(at), [at]);
    return (
      <CodeField label="Test script" kind="generator" templates slot={`${project}:own`} lang={at.lang}
        code={at.code} onChange={(patch) => setAt((was) => ({ ...was, ...patch }))} />
    );
  }
  render(<Field project="p1" />);
  const user = userEvent.setup();
  const open = () => user.click(screen.getByRole("button", { name: "templates" }));

  await open();
  await user.click(screen.getByRole("button", { name: "your own" }));
  await user.type(screen.getByRole("textbox", { name: "Save this code as" }), "Seven");
  await user.type(screen.getByRole("textbox", { name: /What it is for/ }), "one lucky number{Enter}");
  expect(await screen.findByRole("button", { name: /^Seven/ })).toBeVisible();
  expect(kept).toMatchObject([{ kind: "generator", name: "Seven", about: "one lucky number", language: "python3", source: mine }]);
  await user.type(screen.getByRole("textbox", { name: "Save this code as" }), "seven");
  expect(screen.getByRole("button", { name: "save" })).toBeDisabled();

  // it is kept, so a default one takes its place unasked, and it comes back over that one the same way
  await user.click(screen.getByRole("button", { name: "default" }));
  await user.type(screen.getByRole("textbox", { name: "find a script" }), "maze{Enter}");
  expect(now().code).toContain("WALLS");
  await user.click(screen.getByRole("button", { name: /Python 3/ }));
  await user.click(screen.getByRole("option", { name: "C++20" }));
  await open();
  await user.click(screen.getByRole("button", { name: /^Seven/ }));
  expect(now()).toEqual({ lang: "python3", code: mine });

  const file = new File(["def generate(rnd):\n    print(8)"], "mine.py");
  await user.upload(document.querySelector<HTMLInputElement>("input[type=file]")!, file);
  await waitFor(() => expect(now().code).toContain("print(8)"));
  await user.click(screen.getByRole("button", { name: /Python 3/ }));
  await user.click(screen.getByRole("option", { name: "C++20" }));
  await open();
  await user.click(screen.getByRole("button", { name: /^Seven/ }));
  expect(screen.getByText("“Seven” takes the place of what you wrote in Python 3.")).toBeVisible();
  await slide("replace");
  expect(now()).toEqual({ lang: "python3", code: mine });

  await open();
  await user.click(screen.getByRole("button", { name: "Delete Seven" }));
  await slide("delete");
  await waitFor(() => expect(kept).toEqual([]));
  expect(await screen.findByRole("button", { name: "your own" })).toBeVisible();
});

it("offers what was saved in one project in the next, of the editor's own kind, until the account is full", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const user = userEvent.setup();
  kept = Array.from({ length: MOST_TEMPLATES.labs - 1 }, (_, i) =>
    ({ id: `k${i}`, kind: "checker", about: "", language: "python3", name: `C${i}`, source: "x" }));
  const field = (project: string, code: string) => render(
    <CodeField label="Test script" kind="generator" templates slot={`${project}:s`} lang="python3" code={code} onChange={() => {}} />);
  const first = field("p1", "print(7)");
  await user.click(screen.getByRole("button", { name: "templates" }));
  await user.click(screen.getByRole("button", { name: "your own" }));
  await user.type(await screen.findByRole("textbox", { name: "Save this code as" }), "Seven{Enter}");
  expect(await screen.findByText(`All ${MOST_TEMPLATES.labs} kept. Delete one to save another.`)).toBeVisible();
  first.unmount();

  // nothing is written yet: the default ones come first
  const blank = field("p3", starterOf("generator", "python3"));
  await user.click(screen.getByRole("button", { name: "templates" }));
  expect(screen.getByRole("textbox", { name: "find a script" })).toBeVisible();
  blank.unmount();

  field("p2", "print(8)");
  await user.click(screen.getByRole("button", { name: "templates" }));
  expect(await screen.findByRole("button", { name: /^Seven/ })).toBeVisible();
  expect(screen.queryByRole("button", { name: /^C1/ })).toBeNull();
  await user.type(screen.getByRole("textbox", { name: "Save this code as" }), "Eight");
  expect(screen.getByRole("button", { name: "save" })).toBeDisabled();
});
