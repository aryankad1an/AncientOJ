import { graphFetch, type Request } from "../graph";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RunView } from "@/components/JudgeResults";
import { ProblemStatement } from "@/components/ProblemStatement";
import { ProblemView } from "@/components/ProblemView";
import { ProblemTable } from "@/components/ProblemTable";
import type { ProblemPage } from "@/lib/content";
import { visit } from "../navigation";
import { JUDGE, languageById, type FullProblem } from "@/lib/content";
import { useJudgeRunner } from "@/lib/runner";
import { useMe } from "@/lib/session";
import type { CaseData, RunResult, Submission, SubmissionSummary } from "@/lib/judge";
import { api } from "@/lib/api";
import type { Template } from "@/lib/templates";
import { button, cached, later, media, phone, profile, reader, slide } from "../things";
import { fill, textIn } from "../typing";

/** The account's templates, as the API keeps them: `kept` is what it holds now. */
function templateServer(kept: Template[] = []) {
  const server = { kept: [...kept] };
  let next = kept.length + 1;
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name, variables }) => {
    if (name === "mySubmissions") return Response.json({ items: [], next: null });
    if (name === "addTemplate") {
      const made = { id: String(next++), ...variables.input };
      server.kept.push(made);
      return Response.json(made, { status: 201 });
    }
    if (name === "templates") return Response.json(server.kept);
    if (name === "removeTemplate") {
      server.kept = server.kept.filter((t) => t.id !== variables.id);
      return new Response(null, { status: 204 });
    }
    return Response.json(null);
  }));
  return server;
}

const problem = (over: Partial<FullProblem> = {}): FullProblem => ({
  edition: 7,
  code: "AOJ-P001", title: "Sum", tags: [], author: "ann", org: null,
  added: "2026-01-20", solved: 0, acceptance: 0,
  origin: [], limits: { timeMs: 1000, memoryMb: 64 }, checker: { kind: "tokens" },
  statement: [], input: [], output: [],
  samples: [{ id: "1", input: "1 2", output: "3" }],
  ...over,
});

const show = (data = problem()) => render(<ProblemView problem={data} />, { wrapper: cached() });

const listed = (items: FullProblem[], over: Partial<ProblemPage> = {}): ProblemPage => {
  const authors = [...new Set(items.map((p) => p.author))].sort();
  const orgs = [...new Set(items.map((p) => p.org ?? "none"))].sort();
  return {
    items,
    page: 1,
    pages: 1,
    total: items.length,
    authors: authors.map((handle) => ({ handle, count: items.filter((p) => p.author === handle).length })),
    orgs: orgs.map((name) => ({ name, count: items.filter((p) => (p.org ?? "none") === name).length })),
    waiting: items.some((p) => p.approved === false || !!p.waiting),
    ...over,
  };
};

beforeEach(() => {
  media(() => true);
  reader(null);
});

it("numbers samples by their place, not by the id a Labs test carries, and sets the maths in a note", () => {
  const { container } = render(<ProblemStatement problem={problem({ samples: [
    { id: "g6bbtay", input: "1", output: "1", note: "It is $n^2$." }, { id: "x2", input: "2", output: "4" },
  ] })} />);
  expect(screen.getByText("input 1")).toBeVisible();
  expect(screen.getByText("output 2")).toBeVisible();
  expect(container).not.toHaveTextContent(/g6bbtay|\$/);
});

it("keeps the surviving problem reachable from stale filter links", () => {
  visit("/problemset?tag=gone&sort=gone&author=missing&org=none");
  render(<ProblemTable problems={listed([problem({ org: "first" })])} />, { wrapper: cached() });
  expect(screen.getByRole("link", { name: /Sum/ })).toHaveAttribute("href", "/problemset/p001");
});

it("lists what waits for approval apart, each opening on what waits, and only to a reader who has some", async () => {
  visit("/problemset");
  const approved = [problem(), problem({ code: "AOJ-P003", title: "Edited", waiting: true })];
  const waiting = [
    problem({ code: "AOJ-P002", title: "Fresh", approved: false }),
    problem({ code: "AOJ-P003", title: "Edited", waiting: true }),
  ];
  const page = render(<ProblemTable problems={listed(approved, { waiting: true })} />, { wrapper: cached() });
  expect(screen.queryByRole("link", { name: /Fresh/ })).toBeNull();
  expect(screen.getByRole("link", { name: /Edited/ })).toHaveAttribute("href", "/problemset/p003");

  await userEvent.click(screen.getByRole("button", { name: "waiting" }));
  expect(window.location.search).toBe("?show=waiting");
  page.rerender(<ProblemTable problems={listed(waiting, { waiting: true })} />);
  expect(await screen.findByRole("link", { name: /Fresh/ })).toHaveAttribute("href", "/problemset/p002");
  expect(screen.getByRole("link", { name: /Edited/ })).toHaveAttribute("href", "/problemset/p003?version=waiting");
  expect(screen.queryByRole("link", { name: /Sum/ })).toBeNull();

  // a link to it says nothing to somebody with nothing there
  page.rerender(<ProblemTable problems={listed([problem()])} />);
  expect(screen.getByRole("link", { name: /Sum/ })).toBeVisible();
  expect(screen.queryByRole("button", { name: "waiting" })).toBeNull();
});

it("puts the version that waits beside the approved one, and neither runs nor submits on it", async () => {
  reader(profile());
  vi.stubGlobal("fetch", graphFetch(async () => Response.json({ items: [], next: null })));
  const page = show(problem({ waiting: true }));
  expect(screen.getByRole("link", { name: "waiting" })).toHaveAttribute("href", "/problemset/p001?version=waiting");
  expect(button("submit")).toBeEnabled();
  page.rerender(<ProblemView problem={problem({ waiting: true, approved: false, judgeable: false, edition: 8 })} />);
  expect(screen.getByRole("link", { name: "approved" })).toHaveAttribute("href", "/problemset/p001");
  expect(button("submit")).toBeDisabled();
  expect(screen.getByText("this version is judged once it is approved")).toBeVisible();
});

it("keeps the search in the address, and starts a new search from the first page", async () => {
  visit("/problemset?page=2");
  const list = [problem({ title: "Three Piles" }), problem({ code: "AOJ-P012", title: "Even Rearrangement" })];
  render(<ProblemTable problems={listed(list, { page: 2, pages: 2, total: 22 })} />, { wrapper: cached() });
  const search = screen.getByRole("searchbox", { name: "Search by title or code" });
  // there is nothing to put back until something is asked for
  expect(screen.queryByRole("button", { name: "reset" })).toBeNull();
  await userEvent.type(search, "piles THR");
  expect(new URLSearchParams(window.location.search).get("q")).toBe("piles THR");
  expect(new URLSearchParams(window.location.search).get("page")).toBeNull();
  await userEvent.click(button("reset"));
  expect([search, window.location.search]).toEqual([expect.objectContaining({ value: "" }), ""]);
});

it("explains an overlong search without displaying rows or pagination from the old query", async () => {
  const q = "x".repeat(121);
  visit(`/problemset?org=first&q=${q}&page=2`);
  render(<ProblemTable problems={listed([problem({ org: "first" })], { page: 2, pages: 3, total: 50 })} />, { wrapper: cached() });
  const search = screen.getByRole("searchbox", { name: "Search by title or code" });
  expect(search).toHaveValue(q);
  expect(search).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByRole("alert")).toHaveTextContent("Search must be 120 characters or fewer.");
  expect(screen.queryByRole("link", { name: /Sum/ })).toBeNull();
  expect(screen.queryByRole("navigation", { name: "Pagination" })).toBeNull();
  await userEvent.click(button("clear search"));
  expect(window.location.search).toBe("?org=first");
  expect(search).not.toHaveAttribute("aria-invalid");
});

it("puts org, author and sort in the address, and lists the page the server sent", async () => {
  visit("/problemset?page=2");
  const rows = [
    problem({ org: "first" }),
    problem({ code: "AOJ-P002", title: "Piles", author: "bob", org: null }),
  ];
  const page = render(<ProblemTable problems={listed(rows, { page: 2, pages: 2, total: 22 })} />, { wrapper: cached() });
  const field = (name: string) => within(screen.getByText(name).closest(".bar__field")!);

  await userEvent.click(field("Org").getByRole("button"));
  await userEvent.click(screen.getByRole("option", { name: /first/ }));
  expect(window.location.search).toBe("?org=first");

  visit("/problemset");
  page.rerender(<ProblemTable problems={listed(rows)} />);
  await userEvent.click(field("Author").getByRole("button"));
  await userEvent.click(screen.getByRole("option", { name: /bob/ }));
  expect(window.location.search).toBe("?author=bob");

  visit("/problemset");
  page.rerender(<ProblemTable problems={listed(rows)} />);
  await userEvent.click(screen.getByRole("button", { name: "Sort by title" }));
  expect(window.location.search).toBe("?sort=title");

  visit("/problemset?org=first");
  page.rerender(<ProblemTable problems={listed([rows[0]], { authors: [{ handle: "ann", count: 1 }], orgs: [{ name: "first", count: 1 }, { name: "none", count: 1 }] })} />);
  expect(screen.getByRole("link", { name: /Sum/ })).toBeVisible();
  expect(screen.queryByRole("link", { name: /Piles/ })).toBeNull();
});

it("turns pages from the address, and hides the pager when there is only one", async () => {
  visit("/problemset?author=ann");
  const page = render(
    <ProblemTable problems={listed([problem()], { page: 1, pages: 3, total: 50 })} />,
    { wrapper: cached() },
  );
  await userEvent.click(screen.getByRole("button", { name: "2" }));
  expect(window.location.search).toBe("?author=ann&page=2");
  page.rerender(<ProblemTable problems={listed([problem()])} />);
  expect(screen.queryByRole("navigation", { name: "Pagination" })).toBeNull();
});

it("on a phone has the reset left of the filters, in reach while they are folded", async () => {
  phone();
  visit("/problemset?q=piles");
  render(<ProblemTable problems={listed([problem({ title: "Three Piles" })])} />, { wrapper: cached() });
  const filters = screen.getByRole("button", { name: /^filters/ });
  expect(filters).toHaveAttribute("aria-expanded", "false");
  expect(within(filters.closest<HTMLElement>(".bar__more")!).getAllByRole("button")).toEqual([button("reset"), filters]);
});

it("marks what the reader solved and what they only tried, and nothing for a visitor", async () => {
  const asked = vi.fn();
  vi.stubGlobal("fetch", graphFetch(({ operationName }) => {
    asked(operationName);
    return Response.json([{ code: "AOJ-P001", solved: true }, { code: "AOJ-P002", solved: false }]);
  }));
  visit("/problemset");
  const list = ["One", "Two", "Three"].map((title, i) => problem({ code: `AOJ-P00${i + 1}`, title }));
  render(<ProblemTable problems={listed(list)} />, { wrapper: cached() });
  expect(asked).not.toHaveBeenCalledWith("problemStates");
  reader(profile());
  const row = (name: RegExp) => screen.getByRole("link", { name });
  await waitFor(() => expect(row(/One/)).toHaveTextContent("Onesolved"));
  expect(row(/Two/)).toHaveTextContent("Twotried");
  expect(row(/Three/)).not.toHaveTextContent(/Three(solved|tried)/);
  reader(null);
  expect(row(/One/)).not.toHaveTextContent("Onesolved");
});

it("keeps a problem's tags hidden until they are asked for", async () => {
  render(<ProblemStatement problem={problem({ tags: ["greedy"] })} />);
  expect(screen.queryByText("greedy")).toBeNull();
  await userEvent.click(button("show tags"));
  expect(screen.getByText("greedy")).toBeVisible();
});

describe("the workbench", () => {
  it("offers only the languages the judge runs, and a remembered other is not one", async () => {
    localStorage.setItem("aoj:lang", "unknown");
    show();
    // the remembered one is passed over for the default
    await userEvent.click(screen.getByRole("button", { name: /^C\+\+/ }));
    const offered = screen.getAllByRole("option").map((o) => o.textContent);
    expect(offered).toHaveLength(4);
    expect(offered.join(" ")).toMatch(/C\+\+.*Python.*Java 17.*Rust/);
  });

  it("keeps edits when switching languages before the next draft save", async () => {
    show();
    const editor = screen.getByLabelText("Solution to Sum");
    fill(editor, "int x = 17;");
    await userEvent.click(screen.getByRole("button", { name: /^C\+\+/ }));
    await userEvent.click(screen.getByRole("option", { name: /Python/ }));
    expect(textIn(editor)).toBe(languageById("python3").template);
    await userEvent.click(screen.getByRole("button", { name: /^Python/ }));
    await userEvent.click(screen.getByRole("option", { name: /^C\+\+/ }));
    expect(textIn(editor)).toBe("int x = 17;");
  });

  it("keeps templates in the account and asks before replacing a draft or deleting one", async () => {
    const server = templateServer();
    reader(profile());
    const first = show();
    fill(screen.getByLabelText("Solution to Sum"), "int n;");
    await userEvent.click(button("templates"));
    await userEvent.type(await screen.findByLabelText("Template name"), "Graph");
    await userEvent.click(button("save"));
    expect(await screen.findByRole("button", { name: "Graph" })).toBeInTheDocument();
    expect(server.kept).toEqual([{ id: "1", language: "cpp20", name: "Graph", source: "int n;" }]);
    first.unmount();

    show(problem({ code: "AOJ-P002" }));
    const editor = screen.getByLabelText("Solution to Sum");
    fill(editor, "int m;");
    await userEvent.click(button("templates"));
    await userEvent.click(await screen.findByRole("button", { name: "Graph" }));
    expect(textIn(editor)).toBe("int m;");
    await slide("replace");
    expect(textIn(editor)).toBe("int n;");
    await userEvent.click(button("templates"));
    await userEvent.click(await screen.findByRole("button", { name: "delete" }));
    await slide("delete");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Graph" })).toBeNull());
    expect(server.kept).toEqual([]);
    expect(textIn(editor)).toBe("int n;");
  });

  it("shows each language its own templates, and stops saving at the account's limit", async () => {
    const server = templateServer(Array.from({ length: 10 }, (_, i) => ({
      id: String(i + 1), language: i ? "cpp20" : "rust", name: i ? `T${i}` : "Iterator", source: "x",
    })));
    reader(profile());
    const { container } = show();
    const file = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await userEvent.upload(file, new File(["public class Main {}"], "Main.java"));
    expect(await screen.findByRole("button", { name: /^Java 17/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "templates" }));
    expect(await screen.findByText("All 10 kept. Delete one to save another.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Iterator" })).toBeNull();
    await userEvent.type(screen.getByLabelText("Template name"), "Main");
    expect(screen.getByRole("button", { name: "save" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    await userEvent.upload(file, new File(["fn main() {}"], "main.rs"));
    expect(await screen.findByRole("button", { name: /^Rust/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "templates" }));
    expect(await screen.findByRole("button", { name: "Iterator" })).toBeInTheDocument();
    expect(server.kept).toHaveLength(10);
  });

  it("offers somebody signed out the starter and a way to sign in, and asks the API nothing", async () => {
    const fetch = vi.fn<(r: Request) => Promise<Response>>(async () => Response.json(null));
    vi.stubGlobal("fetch", graphFetch(fetch));
    reader(null);
    show();
    await userEvent.click(screen.getByRole("button", { name: "templates" }));
    expect(screen.getByRole("button", { name: "Starter" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Template name")).toBeNull();
    expect(fetch.mock.calls.map(([r]) => r.operationName)).not.toContain("templates");
  });

  it("keeps a public verdict separate from subsequent private runs and the edited draft", async () => {
    const saved = sub("1", { verdict: "AC", failedOn: null, cases: [] });
    let submitted = false;
    reader(profile());
    vi.stubGlobal("fetch", graphFetch(async ({ operationName: name, variables }) => {
      if (name === "submit") {
        submitted = true;
        return Response.json(saved);
      }
      if (name === "run") {
        const { cases } = variables.input;
        const custom = cases[0].id === "custom";
        const verdict = custom ? "RE" : "AC";
        return Response.json({ id: "r", verdict, cases: [{ ...cases[0], verdict, ms: 1, memoryKb: 2, output: "4" }] });
      }
      if (name === "submissionReport") return Response.json(saved);
      return Response.json({ items: submitted ? [saved] : [], next: null });
    }));
    show();
    await userEvent.click(button("submit"));
    await slide("submit");
    await screen.findByRole("button", { name: "View code" });
    const results = screen.getByRole("region", { name: "Results" });
    await userEvent.click(button("custom input"));
    expect(results).not.toBeVisible();
    const field = () => screen.getByRole("textbox", { name: "input" });
    await userEvent.type(field(), "42");
    await userEvent.click(button("Run input"));
    expect(screen.getByRole("status")).toHaveTextContent("Runtime error");
    const output = within(screen.getByRole("region", { name: "Run" }));
    expect(output.getByText("4")).toBeVisible();
    // the input a run was given is repeated only once the field has moved on
    expect(output.queryByText("42", { selector: ".cpane__ln" })).toBeNull();
    await userEvent.type(field(), "0");
    expect(output.getByText("42", { selector: ".cpane__ln" })).toBeVisible();
    await userEvent.click(button("run samples"));
    expect(screen.getByRole("status")).toHaveTextContent("1 of 1 sample passed");
    await userEvent.click(button("custom input"));
    expect(field()).toHaveValue("420");
    expect(screen.getByRole("region", { name: "Run" })).toHaveTextContent("Runtime error");
    // the footer holds the submission alone, whatever has been run since
    expect(button(/^Results/)).toHaveTextContent("Accepted");
    const editor = screen.getByLabelText("Solution to Sum");
    fill(editor, "edited");
    await userEvent.click(button("hide editor"));
    await userEvent.click(button(/Show my submissions/));
    expect(results).toBeVisible();
    expect(within(results).queryByText("Runtime error")).toBeNull();
    expect(screen.queryByText(saved.source)).toBeNull();
    await userEvent.click(button("View code"));
    expect(screen.getByText(saved.source)).toBeVisible();
    expect(textIn(editor)).toBe("edited");
  });

  it("restores practice feedback when a failed submission is dismissed", async () => {
    reader(profile());
    vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) => {
      if (name === "run") return Response.json({ id: "J1", verdict: "AC", cases: [sub("1").cases[0]] });
      if (name === "submit") return Response.json({ detail: "judge unavailable" }, { status: 503 });
      return Response.json({ items: [], next: null });
    }));
    show();
    await userEvent.click(button("run samples"));
    await userEvent.click(button("submit"));
    await slide("submit");
    expect(screen.getByRole("alert")).toHaveTextContent("judge unavailable");
    await userEvent.click(button("Dismiss"));
    expect(screen.getByRole("status")).toHaveTextContent("1 of 1 sample passed");
    expect(screen.queryByText("Accepted")).toBeNull();
  });

  it("keeps all samples closed until the reader expands one for comparison", async () => {
    const costs = { ms: 0, memoryKb: 64 };
    const run: RunResult = { id: "R", verdict: "WA", cases: [
      { ...costs, id: "a", verdict: "AC", input: "5", expected: "25", output: "25" },
      { ...costs, id: "b", verdict: "WA", input: "4", expected: "16", output: "8" },
    ] };
    const { container } = render(
      <RunView run={{ ...run, language: "cpp20", at: "2026-01-01T00:00:00Z" }} />,
    );
    const buttons = screen.getAllByRole("button", { name: /^sample \d/i });
    expect(buttons.map(b => b.getAttribute("aria-expanded"))).toEqual(["false", "false"]);
    await userEvent.click(buttons[1]);
    expect(buttons[1]).toHaveAttribute("aria-expanded", "true");
    expect([...container.querySelectorAll(".cpane__body")].map(n => n.textContent)).toEqual(["4", "16", "8"]);
    expect(container.querySelectorAll(".cpane__lines")).toHaveLength(3);
  });

  it("does not send a problem whose checker the judge does not have, nor offer its keys", () => {
    reader(profile());
    const asked: string[] = [];
    vi.stubGlobal("fetch", graphFetch(({ operationName: name }) => {
      asked.push(name);
      return Response.json(null);
    }));
    const { container } = show(problem({ checker: { kind: "special" }, judgeable: false }));
    expect(container.querySelector(".wb__shortcut")).toBeNull();
    expect(screen.getByRole("button", { name: "run samples" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "submit" })).toBeDisabled();
    expect(screen.getByText("this problem's checker is not on the judge yet")).toBeInTheDocument();
    // the disabled buttons are not the only way: the editor's own keys send nothing either
    fireEvent.keyDown(screen.getByLabelText("Solution to Sum"), { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(screen.getByLabelText("Solution to Sum"), { key: "Enter", ctrlKey: true, shiftKey: true });
    expect(screen.queryByRole("slider")).toBeNull();
    expect(asked).not.toContain("run");
    expect(asked).not.toContain("submit");
  });
});

function sub(id: string, over: Partial<Submission> = {}): Submission {
  return {
    id, problem: "AOJ-P001", title: "Sum", source: "solution_" + id, language: "cpp20",
    verdict: "WA", failedOn: 2, ms: 5, memoryKb: 900, at: "2026-01-20T10:00:00Z",
    cases: [
      { id: "1", verdict: "AC", ms: 5, memoryKb: 900, sample: true },
      { id: "2", verdict: "WA", ms: 5, memoryKb: 900, sample: false },
    ],
    ...over,
  };
}

describe("submissions", () => {
  /** what opening each case of a submission asks the API for, in order */
  let opened: string[] = [];
  const caseData: Record<string, CaseData> = {
    "1": { input: "1 2", inputBytes: 5000, expected: "3", expectedBytes: 1,
      downloads: { input: "/files/in", answer: "/files/answer" } },
    "2": { input: "8 8", expected: "16", output: "15", downloads: {} },
  };
  const openHistory = async (items: Submission[]) => {
    reader(profile());
    opened = [];
    vi.stubGlobal("fetch", graphFetch(async ({ operationName: name, variables }) => {
      if (name === "mySubmissions") return Response.json({ items, next: null });
      if (name === "submissionCase") {
        opened.push(variables.id + "/" + variables.n);
        return Response.json(caseData[String(variables.n)]);
      }
      const item = items.find(s => "id" in variables && variables.id === s.id);
      return Response.json(name === "submissionSource" ? item?.source : item);
    }));
    const rendered = show();
    await userEvent.click(button("hide editor"));
    await userEvent.click(await screen.findByRole("button", { name: /Show my submissions/ }));
    await screen.findByRole("button", { name: "View code" });
    return rendered;
  };

  it("keeps the latest report apart from past attempts, which open one at a time with code opt-in", async () => {
    const { container } = await openHistory([sub("3"), sub("2"), sub("1")]);
    expect(container.querySelectorAll(".case__line")).toHaveLength(2);
    const current = within(screen.getByRole("region", { name: "Current submission" }));
    const past = within(screen.getByRole("region", { name: "Past submissions" }));
    const attempts = past.getAllByRole("button", { name: /^Sum,/ });
    expect(attempts.map(a => a.getAttribute("aria-expanded"))).toEqual(["false", "false"]);
    const sample = button(/^Sample 1,/);
    expect(sample).toHaveAttribute("aria-expanded", "false");
    expect(opened).toEqual([]);
    await userEvent.click(sample);
    await screen.findByRole("link", { name: "download input" });
    expect([...container.querySelectorAll(".sheet .cpane__body")].map(n => n.textContent)).toEqual(["1 2", "3"]);
    expect(screen.getByRole("link", { name: "download expected" })).toHaveAttribute("href", "/files/answer");
    // the start of a file is never offered as if it were the file
    expect(screen.getByText("truncated · first 3 B of 5 kB")).toBeVisible();
    const pane = (name: string) => within(screen.getByRole("group", { name }));
    expect(pane("input").queryByRole("button", { name: "copy" })).toBeNull();
    expect(pane("expected").getByRole("button", { name: "copy" })).toBeVisible();
    await userEvent.click(button("View code"));
    expect(await current.findByText("solution_3")).toBeVisible();
    await userEvent.click(attempts[0]);
    await userEvent.click(await past.findByRole("button", { name: "View code" }));
    expect(await past.findByText("solution_2")).toBeVisible();
    await userEvent.click(attempts[1]);
    expect(attempts[0]).toHaveAttribute("aria-expanded", "false");
    // the closed attempt folds away, keeping what it showed for when it opens again
    expect(past.getByText("solution_2").closest(".disc")).not.toHaveAttribute("data-open");
    expect(current.getByText("solution_3")).toBeVisible();
  });

  it("counts samples and tests apart and opens a hidden test with a request of its own", async () => {
    const { container } = await openHistory([sub("1")]);
    expect(screen.getByText("First failure · Test 1")).toBeVisible();
    expect(screen.getByRole("link", { name: "What to check" })).toHaveAttribute("href", "/help/verdicts#wa");
    await userEvent.click(button(/Show failed/));
    const rows = container.querySelectorAll(".case__line");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(/^Test 1.*WA.*5 ms.*900 KB/);
    await userEvent.click(button(/^Test 1,/));
    expect(await screen.findByText("15")).toBeVisible();
    expect(opened).toEqual(["1/2"]);
    expect(screen.queryByRole("link", { name: /download/ })).toBeNull();
  });

  it("lists the tests after a failure as skipped, with nothing to open", async () => {
    const left = (id: string) => ({ id, verdict: "SK" as const, ms: 0, memoryKb: 0, sample: false });
    const { container } = await openHistory([sub("1", { cases: [...sub("1").cases, left("3"), left("4")] })]);
    expect(screen.getByText("1 of 4 passed")).toBeVisible();
    expect(screen.getByText("2 skipped")).toBeVisible();
    expect(container.querySelectorAll(".case__line")[3]).toHaveTextContent(/^Test 3.*Skipped$/);
    expect(screen.queryByRole("button", { name: /^Test 3/ })).toBeNull();
    await userEvent.click(button("Show failed (1)"));
    expect(container.querySelectorAll(".case__line")).toHaveLength(1);
  });

  it("says when a case's test has changed since it was judged", async () => {
    caseData["2"] = { output: "15", downloads: {}, changed: true };
    await openHistory([sub("1")]);
    await userEvent.click(button(/^Test 1,/));
    expect(await screen.findByText(/This test has changed since the submission was judged/)).toBeVisible();
    expect(screen.getByText("15")).toBeVisible();
    caseData["2"] = { input: "8 8", expected: "16", output: "15", downloads: {} };
  });

  it("shows compiler feedback with no test table", async () => {
    const { container } = await openHistory([sub("1", { verdict: "CE", failedOn: null, cases: [], message: "main.cpp:1: error" })]);
    expect(screen.getByText("main.cpp:1: error")).toBeVisible();
    expect(container.querySelector(".case__cols")).toBeNull();
  });
});

it("opens and closes the results from the problem's bar while the statement is read, with nothing submitted yet", async () => {
  show();
  const results = () => screen.queryByRole("region", { name: "Results" });
  // beside the code they are at the foot alone
  expect(screen.queryByRole("button", { name: /Show my submissions/ })).toBeNull();
  await userEvent.click(button("hide editor"));
  const opens = button(/Show my submissions/);
  await userEvent.click(opens);
  expect(results()).toBeVisible();
  expect(opens).toHaveAttribute("aria-expanded", "true");
  await userEvent.click(opens);
  expect(results()).toBeNull();
});

it("puts a run in place of the submissions, and drops its answer when the account changes", async () => {
  reader(profile());
  const pending = later<Response>();
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) =>
    name === "run" ? pending.promise : Response.json({ items: [], next: null })));
  show();
  await userEvent.click(button(/^Results/));
  await userEvent.click(button("run samples"));
  expect(screen.queryByRole("region", { name: "Results" })).toBeNull();
  expect(screen.getByRole("region", { name: "Run" })).toHaveTextContent("Running samples…");
  expect(button("submit")).toBeDisabled();
  reader(profile({ username: "bob" }));
  pending.answer(Response.json({ id: "r", verdict: "CE", message: "private", cases: [] }));
  await userEvent.click(button("run samples"));
  expect(screen.queryByText("private")).toBeNull();
});

it("says how many runs go before one that waits its turn", async () => {
  reader(profile());
  const answer = later<Response>();
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) =>
    name === "run" ? Response.json({ id: "r", verdict: "QU", cases: [], ahead: 2 })
      : name === "runResult" ? answer.promise : Response.json({ items: [], next: null })));
  show();
  await userEvent.click(button("run samples"));
  expect(await screen.findByRole("status")).toHaveTextContent("Waiting for 2 runs before yours…");
  answer.answer(Response.json({ id: "r", verdict: "AC", cases: [sub("1").cases[0]] }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("1 of 1 sample passed"));
});

it("fills a test's box when the judge says that test is done, and no other", async () => {
  reader(profile());
  let row: SubmissionSummary = { ...sub("1", { verdict: "QU" }), progress: null };
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) =>
    Response.json(name === "submissionReport" ? sub("1") : { items: [row], next: null })));
  show();
  await userEvent.click(button(/^Results/));
  const now = screen.getByRole("region", { name: "Current submission" });
  await waitFor(() => expect(now).toHaveTextContent("Waiting for judge"));
  expect(within(now).queryByRole("progressbar")).toBeNull();

  row = { ...row, progress: { tests: 4, verdicts: ["AC", "AC"] } };
  const bar = await within(now).findByRole("progressbar", { name: "Tests judged" }, { timeout: 4000 });
  expect(bar).toHaveAttribute("aria-valuenow", "2");
  expect([...bar.children].map(c => c.getAttribute("data-tone"))).toEqual(["ok", "ok", null, null]);
  expect([...bar.children].findIndex(c => c.hasAttribute("data-now"))).toBe(2);
  expect(now).toHaveTextContent("2 of 4");
});

it("gives a submission being sent the sheet, with the ones before it below", async () => {
  reader(profile());
  const pending = later<Response>();
  let items = [sub("1", { verdict: "RE" })];
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) =>
    name === "submit" ? pending.promise : Response.json(name === "submissionReport" ? sub("1") : { items, next: null })));
  show();
  await waitFor(() => expect(button(/^Results/)).toHaveTextContent("Runtime error"));
  await userEvent.click(button("submit"));
  await slide("submit");
  const current = () => screen.getByRole("region", { name: "Current submission" });
  expect(current()).toHaveTextContent("Sending your solution…");
  expect(current()).not.toHaveTextContent("Runtime error");
  const past = screen.getByRole("region", { name: "Past submissions" });
  expect(past).toHaveTextContent("Runtime error");
  items = [sub("2", { verdict: "AC" }), ...items];
  pending.answer(Response.json(items[0]));
  await waitFor(() => expect(current()).toHaveTextContent("Accepted"));
  expect(within(past).getAllByRole("button", { name: /^Sum,/ })).toHaveLength(1);
});

it("recovers a lost submit response by checking the same request without resubmitting", async () => {
  const saved = sub("7");
  const posted: string[] = [];
  let lookup = 0;
  reader(profile());
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name, variables }) => {
    if (name === "submit") {
      posted.push(variables.input.requestId ?? "");
      throw new TypeError("connection closed");
    }
    if (name === "submissionByRequest" && variables.requestId === posted[0]) {
      if (!lookup++) throw new TypeError("offline");
      return Response.json(saved);
    }
    if (name === "submissionReport") return Response.json(saved);
    return Response.json({ items: lookup > 1 ? [saved] : [], next: null });
  }));
  show();
  await userEvent.click(button("submit"));
  await slide("submit");
  expect(button("submit")).toBeDisabled();
  await userEvent.click(button("Check history"));
  await userEvent.click(await screen.findByRole("button", { name: "View code" }));
  expect(await screen.findByText(saved.source)).toBeVisible();
  expect(button("submit")).toBeEnabled();
  expect(posted).toHaveLength(1);
});

it("does not wait for good on a submission it cannot ask after while offline", async () => {
  reader(profile());
  onlineManager.setOnline(false);
  try {
    vi.stubGlobal("fetch", graphFetch(async () => { throw new TypeError("offline"); }));
    show();
    await userEvent.click(button("submit"));
    await slide("submit");
    expect(await screen.findByText("Couldn’t confirm this submission.")).toBeVisible();
    expect(button("Check history")).toBeEnabled();
  } finally {
    onlineManager.setOnline(true);
  }
});

it("does not tell a reader to sign in before it is known who they are", async () => {
  reader(undefined);
  vi.stubGlobal("fetch", graphFetch(async () => { throw new TypeError("offline"); }));
  show();
  await userEvent.click(button("run samples"));
  const run = screen.getByRole("region", { name: "Run" });
  expect(run).toHaveTextContent("Checking whether you’re signed in…");
  expect(within(run).queryByRole("link", { name: /sign in/i })).toBeNull();
});

it("lets the reader submit again once the history says the first was never saved", async () => {
  reader(profile());
  let submits = 0;
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) => {
    if (name === "submit") {
      if (!submits++) throw new TypeError("connection closed");
      return Response.json(sub("8"));
    }
    if (name === "submissionByRequest") return Response.json({ detail: "there is no such submission" }, { status: 404 });
    if (name === "submissionReport") return Response.json(sub("8"));
    return Response.json({ items: [], next: null });
  }));
  show();
  await userEvent.click(button("submit"));
  await slide("submit");
  expect(await screen.findByText(/Submission hasn’t been saved/)).toBeVisible();
  await userEvent.click(button("submit"));
  await slide("submit");
  await waitFor(() => expect(submits).toBe(2));
});

it("does not send code over the judge's limit, and signs out a reader whose session has run out", async () => {
  reader(profile());
  const asked: string[] = [];
  vi.stubGlobal("fetch", graphFetch(({ operationName: name }) => {
    asked.push(name);
    return name === "run" ? Response.json({ detail: "sign in first" }, { status: 401 })
      : Response.json({ items: [], next: null });
  }));
  const { result } = renderHook(() => [useJudgeRunner(problem(), "ann", () => {}), useMe()] as const, { wrapper: cached() });
  // counted in bytes, as the judge counts: each of these is two
  const long = "é".repeat(JUDGE.maxSourceBytes / 2);
  await act(() => result.current[0].send("samples", `${long}x`, "cpp20"));
  expect(result.current[0].error?.message).toBe(`source is ${JUDGE.maxSourceBytes + 1} B — the limit is ${JUDGE.maxSourceBytes} B`);
  expect(asked).not.toContain("run");
  await act(() => result.current[0].send("samples", long, "cpp20"));
  expect(asked).toContain("run");
  expect(result.current[1]).toBeNull();
});

it("keeps results collapsed when a pending submission finishes and restores the chosen height", async () => {
  reader(profile());
  const pending = later<Response>();
  const saved = sub("1", { verdict: "CE", cases: [], failedOn: null, message: "missing main" });
  let done = false;
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) =>
    name === "submit" ? pending.promise : Response.json(name === "submissionReport" ? saved : { items: done ? [saved] : [], next: null })));
  show();
  await userEvent.click(button("submit"));
  await slide("submit");
  const separator = screen.getByRole("separator", { name: "Resize results" });
  fireEvent.keyDown(separator, { key: "ArrowUp" });
  const height = screen.getByRole("main").style.getPropertyValue("--results-height");
  await userEvent.click(button("Collapse results"));
  done = true;
  pending.answer(Response.json(saved));
  await waitFor(() => expect(button(/^Results/)).toHaveTextContent("Compilation error"));
  expect(screen.queryByRole("region", { name: "Results" })).toBeNull();
  await userEvent.click(button(/^Results/));
  expect(screen.getByRole("main").style.getPropertyValue("--results-height")).toBe(height);
  expect(screen.getByText("missing main")).toBeVisible();
});

it("runs the custom input from the keyboard, in its field and in the editor while it is open", async () => {
  reader(profile());
  const ran: string[] = [];
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name, variables }) => {
    if (name !== "run") return Response.json({ items: [], next: null });
    const [c] = variables.input.cases;
    ran.push(c.id + ":" + c.input);
    return Response.json({ id: "2", verdict: "EX", cases: [{ ...c, output: "0", verdict: "EX", ms: 3, memoryKb: 16 }] });
  }));
  show();
  await userEvent.click(button("custom input"));
  await userEvent.click(button("use sample 1"));
  const input = screen.getByRole("textbox", { name: "input" });
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
  await screen.findByText("Output ready", { selector: "strong" });
  const editor = screen.getByLabelText("Solution to Sum");
  fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
  await waitFor(() => expect(ran).toEqual(["custom:1 2", "custom:1 2"]));
  await waitFor(() => expect(button("run samples")).toBeEnabled());
  await userEvent.click(button("Collapse run"));
  fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true });
  await waitFor(() => expect(ran).toEqual(["custom:1 2", "custom:1 2", "1:"]));
});

it("retries history, test report and source independently without losing results", async () => {
  reader(profile());
  const row = sub("92");
  const calls: string[] = [];
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) => {
    calls.push(name);
    if (calls.filter(path => path === name).length === 1) return Response.json({}, { status: 503 });
    if (name === "submissionSource") return Response.json(row.source);
    return Response.json(name === "submissionReport" ? row : { items: [row], next: null });
  }));
  show();
  await userEvent.click(button(/Results/));
  const retry = () => screen.findByRole("button", { name: "Try again" });
  await userEvent.click(await retry());
  await screen.findByText("Couldn’t load this submission.");
  await userEvent.click(await retry());
  await userEvent.click(await screen.findByRole("button", { name: "View code" }));
  await screen.findByText("Couldn’t load submitted code.");
  expect(button(/^Sample 1,/)).toBeVisible();
  await userEvent.click(await retry());
  expect(await screen.findByText(row.source)).toBeVisible();
  const list = "mySubmissions";
  const detail = "submissionReport";
  const source = "submissionSource";
  expect(calls).toEqual([list, list, detail, detail, source, source]);
});

it("shows a submission whose judging was held up as saved, and its verdict once there is one", async () => {
  reader(profile());
  let row = sub("1", { verdict: "QU", cases: [], failedOn: null });
  const asked: string[] = [];
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) => {
    asked.push(name);
    if (name === "submissionSource") return Response.json(row.source);
    return Response.json(name === "submit" || name === "submissionReport" ? row : { items: [row], next: null });
  }));
  show();
  await userEvent.click(button("submit"));
  await slide("submit");
  const current = screen.getByRole("region", { name: "Current submission" });
  await waitFor(() => expect(current).toHaveTextContent("In queueC++20"));
  expect(current).toHaveTextContent("Saved. The verdict shows here once it has been judged.");
  await userEvent.click(button("View code"));
  expect(await screen.findByText(row.source)).toBeVisible();
  expect(asked).not.toContain("submissionReport");

  row = sub("1");
  await waitFor(() => expect(current).toHaveTextContent("Wrong answer"));
  expect(await screen.findByText("1 of 2 passed")).toBeVisible();
  const reads = asked.length;
  await new Promise(r => setTimeout(r, 3300));
  expect(asked).toHaveLength(reads);
});

it("is approved by an operator's slide, and not by a press, and put back when that fails", async () => {
  vi.stubGlobal("fetch", graphFetch(async () => Response.json({ items: [], next: null })));
  reader(profile({ operator: true }));
  const send = vi.spyOn(api, "approveProblem").mockResolvedValue(problem({ approved: true }));
  show(problem({ approved: false }));
  await userEvent.click(button("approve"));
  expect(send).not.toHaveBeenCalled();
  await slide("approve");
  expect(send).toHaveBeenCalledExactlyOnceWith("AOJ-P001", true, 7);

  send.mockRejectedValue(new Error("no"));
  await userEvent.click(await screen.findByRole("button", { name: "approved" }));
  await slide("unapprove");
  expect(send).toHaveBeenLastCalledWith("AOJ-P001", false, 7);
  expect(await screen.findByRole("button", { name: "approved" })).toBeEnabled();
});

it("submits by a slide, from the button or the editor's keys, and Escape gives the editor back", async () => {
  reader(profile());
  let sent = 0;
  vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) => {
    if (name === "submit") sent++;
    return Response.json(name === "submit" || name === "submissionReport" ? sub("1") : { items: [], next: null });
  }));
  show();
  const editor = screen.getByLabelText("Solution to Sum");
  act(() => editor.focus());
  fireEvent.keyDown(editor, { key: "Enter", ctrlKey: true, shiftKey: true });
  expect(screen.getByRole("slider", { name: "slide to submit" })).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("slider", { name: "slide to submit" })).toBeNull();
  expect(editor).toHaveFocus();
  expect(sent).toBe(0);

  await userEvent.click(button("submit"));
  await slide("submit");
  await waitFor(() => expect(sent).toBe(1));
});

describe("the bar on a phone", () => {
  beforeEach(phone);
  const answer = () => vi.stubGlobal("fetch", graphFetch(async ({ operationName: name }) =>
    Response.json(name === "problemProject" ? "42" : { items: [], next: null })));

  it("has an operator's project and approval behind one button, the approval still by a slide", async () => {
    answer();
    reader(profile({ operator: true }));
    const send = vi.spyOn(api, "approveProblem").mockResolvedValue(problem({ approved: true }));
    show(problem({ approved: false }));
    await userEvent.click(await screen.findByRole("button", { name: "admin" }));
    await userEvent.click(screen.getByRole("option", { name: /^approve/ }));
    expect(send).not.toHaveBeenCalled();
    await slide("approve");
    expect(send).toHaveBeenCalledExactlyOnceWith("AOJ-P001", true, 7);
    await waitFor(() => expect(button("admin")).toBeEnabled());
    await userEvent.click(button("admin"));
    expect(screen.getByRole("option", { name: /^unapprove/ })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("option", { name: /^project/ }));
    expect(location.pathname + location.search).toBe("/labs?project=42");
  });

  it("has only the other version there for a setter, and nothing for a reader", async () => {
    answer();
    reader(profile());
    const page = show();
    expect(screen.queryByRole("button", { name: /^(admin|version)$/ })).toBeNull();
    page.rerender(<ProblemView problem={problem({ waiting: true })} />);
    await userEvent.click(button("version"));
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await userEvent.click(screen.getByRole("option", { name: /^waiting version/ }));
    expect(location.pathname + location.search).toBe("/problemset/p001?version=waiting");
  });
});

describe("the editor on a phone", () => {
  beforeEach(phone);
  const open = () => userEvent.click(button("open editor"));
  const covered = () => !!screen.getByLabelText("Solution to Sum").closest("[inert]");

  it("asks what to start from while nothing is written, and not again once there is an answer", async () => {
    const first = show();
    await open();
    expect(covered()).toBe(true);
    await userEvent.click(button(/^template/));
    await userEvent.click(button("Starter"));
    expect(covered()).toBe(false);
    // emptied, it is still the reader's own page
    fill(screen.getByLabelText("Solution to Sum"), "");
    expect(covered()).toBe(false);
    fill(screen.getByLabelText("Solution to Sum"), "int n;");
    first.unmount();

    show();
    await open();
    expect(covered()).toBe(false);
  });

  it("starts from a file, in that file's language", async () => {
    const { container } = show();
    await open();
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const picked = vi.spyOn(input, "click");
    await userEvent.click(button(/^upload/));
    expect(picked).toHaveBeenCalled();
    await userEvent.upload(input, new File(["fn main() {}"], "main.rs"));
    expect(await screen.findByRole("button", { name: /^Rust/ })).toBeInTheDocument();
    expect(covered()).toBe(false);
  });

  it("runs from one menu, which says why the samples cannot be run", async () => {
    reader(profile());
    vi.stubGlobal("fetch", graphFetch(async () => Response.json({ items: [], next: null })));
    show(problem({ samples: [] }));
    await open();
    await userEvent.click(button("run"));
    const samples = screen.getByRole("option", { name: /run samples/ });
    expect(samples).toHaveTextContent("this problem has no samples");
    await userEvent.click(samples);
    expect(samples).toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: /custom input/ }));
    expect(screen.getByRole("textbox", { name: "input" })).toBeInTheDocument();
  });

  it("keeps templates and upload under more", async () => {
    show();
    await open();
    expect(screen.queryByRole("button", { name: "templates" })).toBeNull();
    await userEvent.click(button("more"));
    expect(screen.getByRole("option", { name: /^upload/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: /^templates/ }));
    expect(button("Starter")).toBeInTheDocument();
  });

  it("resets once that is confirmed, and then asks again what to start from", async () => {
    show();
    await open();
    await userEvent.click(button(/^template/));
    await userEvent.click(button("Starter"));
    const editor = screen.getByLabelText("Solution to Sum");
    fill(editor, "int n;");
    await userEvent.click(button("more"));
    await userEvent.click(screen.getByRole("option", { name: /^reset/ }));
    expect(textIn(editor)).toBe("int n;");
    await slide("reset");
    expect(textIn(editor)).toBe(languageById("cpp20").template);
    expect(covered()).toBe(true);
    await userEvent.click(button(/^template/));
    await userEvent.click(button("Starter"));
    expect(covered()).toBe(false);
  });
});

it("asks for solve history only for the current page's problem codes", async () => {
  reader(profile());
  const requested = vi.fn();
  vi.stubGlobal("fetch", graphFetch(request => {
    requested(request);
    return Response.json([{ code: "AOJ-P002", solved: true }]);
  }));
  const items = [problem(), problem({ code: "AOJ-P002", title: "Dummy" })];
  render(<ProblemTable problems={listed(items, { total: 50000, pages: 2500 })} />, { wrapper: cached() });
  await waitFor(() => expect(requested).toHaveBeenCalledWith(expect.objectContaining({
    operationName: "problemStates", variables: { codes: ["AOJ-P001", "AOJ-P002"] },
  })));
  expect(requested.mock.calls.every(([request]) => request.operationName !== "myProblems")).toBe(true);
});
