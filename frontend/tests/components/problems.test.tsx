import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeResults } from "@/components/JudgeResults";
import { ProblemView } from "@/components/ProblemView";
import { ProblemTable } from "@/components/ProblemTable";
import { visit } from "../navigation";
import { languageById, type FullProblem } from "@/lib/content";
import type { CaseData, RunResult, Submission } from "@/lib/judge";
import { setMe } from "@/lib/session";
import type { Template } from "@/lib/templates";
import { cached, later, profile, reader } from "../things";

/** The account's templates, as the API keeps them: `kept` is what it holds now. */
function templateServer(kept: Template[] = []) {
  const server = { kept: [...kept] };
  let next = kept.length + 1;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/submissions")) return Response.json({ items: [], next: null });
    if (url === "/api/templates" && init?.method === "POST") {
      const made = { id: String(next++), ...JSON.parse(String(init.body)) };
      server.kept.push(made);
      return Response.json(made, { status: 201 });
    }
    if (url === "/api/templates") return Response.json(server.kept);
    if (url.startsWith("/api/templates/") && init?.method === "DELETE") {
      server.kept = server.kept.filter((t) => t.id !== url.split("/").pop());
      return new Response(null, { status: 204 });
    }
    return Response.json(null);
  }));
  return server;
}

const problem = (over: Partial<FullProblem> = {}): FullProblem => ({
  code: "AOJ-P001", title: "Sum", difficulty: "easy", tags: [], author: "ann", org: null,
  added: "2026-01-20", solved: 0, acceptance: 0,
  origin: [], limits: { timeMs: 1000, memoryMb: 64 }, checker: { kind: "tokens" },
  statement: [], input: [], output: [], constraints: [],
  samples: [{ id: "1", input: "1 2", output: "3" }],
  ...over,
});

// the editor measures itself; jsdom has nothing to measure with
beforeEach(() =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  ),
);

afterEach(() => {
  localStorage.clear();
  setMe(undefined);
});

const show = (data = problem()) => render(<ProblemView problem={data} />, { wrapper: cached() });
const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  reader(null);
});

it("keeps the surviving problem reachable from stale filter links", () => {
  visit("/problemset?tag=gone&level=hard&sort=level&author=missing&org=none");
  render(<ProblemTable problems={[problem({ org: "first" })]} />);
  expect(screen.getByRole("link", { name: /Sum/ })).toHaveAttribute("href", "/problemset/p001");
});

it("shows approved problems unless the reader asks for all, marking the unreviewed ones", async () => {
  visit("/problemset");
  const list = [problem(), problem({ code: "AOJ-P002", title: "Fresh", approved: false })];
  render(<ProblemTable problems={list} />);
  expect(screen.queryByRole("link", { name: /Fresh/ })).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: "all" }));
  expect(window.location.search).toBe("?show=all");
  expect(await screen.findByRole("link", { name: /Fresh/ })).toHaveTextContent("unreviewed");
  expect(screen.getByRole("link", { name: /Sum/ })).not.toHaveTextContent("unreviewed");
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
    fireEvent.change(editor, { target: { value: "int x = 17;" } });
    await userEvent.click(screen.getByRole("button", { name: /^C\+\+/ }));
    await userEvent.click(screen.getByRole("option", { name: /Python/ }));
    expect(editor).toHaveValue(languageById("python3").template);
    await userEvent.click(screen.getByRole("button", { name: /^Python/ }));
    await userEvent.click(screen.getByRole("option", { name: /^C\+\+/ }));
    expect(editor).toHaveValue("int x = 17;");
  });

  it("keeps templates in the account and asks before replacing a draft or deleting one", async () => {
    const server = templateServer();
    reader(profile());
    const button = (name: string) => screen.getByRole("button", { name });
    const first = show();
    fireEvent.change(screen.getByLabelText("Solution to Sum"), { target: { value: "int n;" } });
    await userEvent.click(button("templates"));
    await userEvent.type(await screen.findByLabelText("Template name"), "Graph");
    await userEvent.click(button("save"));
    expect(await screen.findByRole("button", { name: "Graph" })).toBeInTheDocument();
    expect(server.kept).toEqual([{ id: "1", language: "cpp20", name: "Graph", source: "int n;" }]);
    first.unmount();

    show(problem({ code: "AOJ-P002" }));
    const editor = screen.getByLabelText("Solution to Sum");
    fireEvent.change(editor, { target: { value: "int m;" } });
    await userEvent.click(button("templates"));
    await userEvent.click(await screen.findByRole("button", { name: "Graph" }));
    expect(editor).toHaveValue("int m;");
    await userEvent.click(button("replace"));
    expect(editor).toHaveValue("int n;");
    await userEvent.click(button("templates"));
    await userEvent.click(await screen.findByRole("button", { name: "delete" }));
    await userEvent.click(button("delete"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Graph" })).toBeNull());
    expect(server.kept).toEqual([]);
    expect(editor).toHaveValue("int n;");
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
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () => Response.json(null));
    vi.stubGlobal("fetch", fetch);
    reader(null);
    show();
    await userEvent.click(screen.getByRole("button", { name: "templates" }));
    expect(screen.getByRole("button", { name: "Starter" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Template name")).toBeNull();
    expect(fetch.mock.calls.map(([url]) => String(url))).not.toContain("/api/templates");
  });

  it("keeps a public verdict separate from subsequent private runs and the edited draft", async () => {
    const saved = sub("1", { verdict: "AC", failedOn: null, cases: [] });
    let submitted = false;
    reader(profile());
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      if (url === "/api/submissions") {
        submitted = true;
        return Response.json(saved);
      }
      if (url === "/api/run") {
        const { cases } = JSON.parse(String(init.body));
        const custom = cases[0].id === "custom";
        const verdict = custom ? "RE" : "AC";
        return Response.json({ id: "r", verdict, cases: [{ ...cases[0], verdict, ms: 1, memoryKb: 2, output: "4" }] });
      }
      return Response.json({ items: submitted ? [saved] : [], next: null });
    }));
    show();
    await userEvent.click(button("submit"));
    await screen.findByRole("button", { name: "View code" });
    await userEvent.click(button("runs"));
    await userEvent.click(button("custom input"));
    await userEvent.type(screen.getByLabelText("custom input"), "42");
    await userEvent.click(button("Run custom input"));
    expect(screen.getByRole("status")).toHaveTextContent("Runtime error");
    const results = screen.getByRole("region", { name: "Results" });
    expect(within(results).getByText("42", { selector: ".cpane__ln" })).toBeVisible();
    expect(within(results).getByText("4")).toBeVisible();
    const editor = screen.getByLabelText("Solution to Sum");
    fireEvent.change(editor, { target: { value: "edited" } });
    await userEvent.click(editor);
    await userEvent.keyboard("{Escape}");
    expect(results).toBeVisible();
    await userEvent.keyboard("{Escape}");
    expect(results).not.toBeVisible();
    await userEvent.click(button(/Results/));
    expect(screen.getByLabelText("custom input")).toHaveValue("42");
    await userEvent.click(button("samples"));
    await userEvent.click(button("Run samples"));
    expect(screen.getByRole("status")).toHaveTextContent("1 of 1 sample passed");
    expect(button(/Custom input · Runtime error/)).toBeVisible();
    await userEvent.click(button("hide editor"));
    await userEvent.click(button(/Show my submissions/));
    expect(button("submissions")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(saved.source)).toBeNull();
    await userEvent.click(button("View code"));
    expect(screen.getByText(saved.source)).toBeVisible();
    expect(editor).toHaveValue("edited");
    expect(button("open editor")).toBeVisible();
  });

  it("restores practice feedback when a failed submission is dismissed", async () => {
    reader(profile());
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/run") return Response.json({ id: "J1", verdict: "AC", cases: [sub("1").cases[0]] });
      if (url === "/api/submissions") return Response.json({ detail: "judge unavailable" }, { status: 503 });
      return Response.json({ items: [], next: null });
    }));
    show();
    await userEvent.click(button("Run samples"));
    await userEvent.click(button("submit"));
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
      <JudgeResults runs={[{ ...run, custom: false, language: "cpp20", at: "2026-01-01T00:00:00Z" }]} />,
    );
    const buttons = screen.getAllByRole("button", { name: /^sample \d/i });
    expect(buttons.map(b => b.getAttribute("aria-expanded"))).toEqual(["false", "false"]);
    await userEvent.click(buttons[1]);
    expect(buttons[1]).toHaveAttribute("aria-expanded", "true");
    expect([...container.querySelectorAll(".cpane__body")].map(n => n.textContent)).toEqual(["4", "16", "8"]);
    expect(container.querySelectorAll(".cpane__lines")).toHaveLength(3);
  });

  it("does not send a problem whose checker the judge does not have, nor offer its keys", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { container } = show(problem({ checker: { kind: "special", note: "any order" }, judgeable: false }));
    expect(container.querySelector(".wb__shortcut")).toBeNull();
    expect(screen.getByRole("button", { name: "Run samples" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "submit" })).toBeDisabled();
    expect(screen.getByText("this problem's checker is not on the judge yet")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});

function sub(id: string, over: Partial<Submission> = {}): Submission {
  return {
    id, problem: "AOJ-P001", title: "Sum", source: "solution " + id, language: "cpp20",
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
    "1": { input: "1 2", expected: "3", downloadable: true },
    "2": { input: "8 8", expected: "16", output: "15", downloadable: false },
  };
  const openHistory = async (items: Submission[]) => {
    reader(profile());
    opened = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.endsWith("/submissions")) return Response.json({ items, next: null });
      const asked = url.match(/\/submissions\/(\w+)\/cases\/(\d+)$/);
      if (asked) {
        opened.push(url);
        return Response.json(caseData[asked[2]]);
      }
      const item = items.find(s => url.includes("/" + s.id + "/"));
      return Response.json(url.endsWith("/source") ? item?.source : item);
    }));
    const rendered = show();
    await userEvent.click(button("hide editor"));
    await userEvent.click(await screen.findByRole("button", { name: /Show my submissions/ }));
    await screen.findByRole("button", { name: "View code" });
    return rendered;
  };

  it("opens the latest report and keeps code opt-in when switching attempts", async () => {
    const { container } = await openHistory([sub("2"), sub("1")]);
    expect(container.querySelectorAll(".case__line")).toHaveLength(2);
    const attempts = [...container.querySelectorAll(".row--submission")];
    expect(attempts[0]).toHaveAttribute("aria-expanded", "true");
    const sample = button(/^Sample 1,/);
    expect(sample).toHaveAttribute("aria-expanded", "false");
    expect(opened).toEqual([]);
    await userEvent.click(sample);
    await screen.findByRole("link", { name: "download input" });
    expect([...container.querySelectorAll(".sheet .cpane__body")].map(n => n.textContent)).toEqual(["1 2", "3"]);
    expect(screen.getByRole("link", { name: "download answer" })).toHaveAttribute("href", "/api/submissions/2/cases/1/answer");
    await userEvent.click(button("View code"));
    expect(await screen.findByText("solution 2")).toBeVisible();
    expect(container.querySelectorAll(".sheet .cpane__lines")).toHaveLength(3);
    await userEvent.click(attempts[1]);
    expect(attempts[0]).toHaveAttribute("aria-expanded", "false");
    expect(attempts[1]).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(await screen.findByRole("button", { name: "View code", expanded: false }));
    expect(screen.queryByText("solution 2")).toBeNull();
    expect(await screen.findByText("solution 1")).toBeVisible();
  });

  it("counts samples and tests apart and opens a hidden test with a request of its own", async () => {
    const { container } = await openHistory([sub("1")]);
    expect(screen.getByText("First failure · Test 1")).toBeVisible();
    await userEvent.click(button(/Show failed/));
    const rows = container.querySelectorAll(".case__line");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(/^Test 1.*WA.*5 ms.*900 KB/);
    await userEvent.click(button(/^Test 1,/));
    expect(await screen.findByText("15")).toBeVisible();
    expect(opened).toEqual(["/api/submissions/1/cases/2"]);
    expect(screen.queryByRole("link", { name: /download/ })).toBeNull();
  });

  it("says when a case's test has changed since it was judged", async () => {
    caseData["2"] = { output: "15", downloadable: false, changed: true };
    await openHistory([sub("1")]);
    await userEvent.click(button(/^Test 1,/));
    expect(await screen.findByText(/This test has changed since the submission was judged/)).toBeVisible();
    expect(screen.getByText("15")).toBeVisible();
    caseData["2"] = { input: "8 8", expected: "16", output: "15", downloadable: false };
  });

  it("expands every case at once, asking for each once", async () => {
    await openHistory([sub("1")]);
    await userEvent.click(button("Expand all"));
    expect(await screen.findByText("15")).toBeVisible();
    expect(opened.sort()).toEqual(["/api/submissions/1/cases/1", "/api/submissions/1/cases/2"]);
    await userEvent.click(button("Collapse all"));
    expect(button(/^Sample 1,/)).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button("Expand all"));
    expect(opened).toHaveLength(2);
  });

  it("shows compiler feedback with no test table", async () => {
    const { container } = await openHistory([sub("1", { verdict: "CE", failedOn: null, cases: [], message: "main.cpp:1: error" })]);
    expect(screen.getByText("main.cpp:1: error")).toBeVisible();
    expect(container.querySelector(".case__cols")).toBeNull();
  });
});

it("opens the requested view immediately and respects collapse and account changes mid-run", async () => {
  reader(profile());
  const pending = later<Response>();
  vi.stubGlobal("fetch", vi.fn(async (url: string) =>
    url === "/api/run" ? pending.promise : Response.json({ items: [], next: null })));
  show();
  await userEvent.click(button(/Results/));
  await userEvent.click(button("submissions"));
  await userEvent.click(button("Run samples"));
  expect(button("runs")).toHaveAttribute("aria-pressed", "true");
  expect(button("submit")).toBeDisabled();
  await userEvent.click(button("Collapse results"));
  reader(profile({ username: "bob" }));
  pending.answer(Response.json({ id: "r", verdict: "CE", message: "private", cases: [] }));
  await userEvent.click(button(/Results/));
  expect(screen.queryByText("private")).toBeNull();
});

it("recovers a lost submit response by checking the same request without resubmitting", async () => {
  const saved = sub("7");
  const posted: string[] = [];
  let lookup = 0;
  reader(profile());
  vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit) => {
    if (url === "/api/submissions") {
      posted.push(JSON.parse(String(options.body)).requestId);
      throw new TypeError("connection closed");
    }
    if (url === "/api/submissions/requests/" + posted[0]) {
      if (!lookup++) throw new TypeError("offline");
      return Response.json(saved);
    }
    return Response.json({ items: lookup > 1 ? [saved] : [], next: null });
  }));
  show();
  await userEvent.click(button("submit"));
  expect(button("submit")).toBeDisabled();
  await userEvent.click(button("Check history"));
  await userEvent.click(await screen.findByRole("button", { name: "View code" }));
  expect(await screen.findByText(saved.source)).toBeVisible();
  expect(button("submit")).toBeEnabled();
  expect(posted).toHaveLength(1);
});

it("keeps results collapsed when a pending attempt finishes and restores the chosen height", async () => {
  reader(profile());
  const pending = later<Response>();
  vi.stubGlobal("fetch", vi.fn(async (url: string) =>
    url === "/api/run" ? pending.promise : Response.json({ items: [], next: null })));
  show();
  await userEvent.click(button("Run samples"));
  const separator = screen.getByRole("separator", { name: "Resize results" });
  fireEvent.keyDown(separator, { key: "ArrowUp" });
  const height = screen.getByRole("main").style.getPropertyValue("--results-height");
  await userEvent.click(button("Expand results"));
  expect(screen.getByRole("main").style.getPropertyValue("--results-height")).not.toEqual(height);
  await userEvent.click(button("Restore results"));
  await userEvent.click(button("Collapse results"));
  pending.answer(Response.json({ id: "r", verdict: "CE", message: "missing main", cases: [] }));
  await waitFor(() => expect(button(/Results/)).toHaveTextContent("Compilation error"));
  expect(screen.queryByRole("region", { name: "Results" })).toBeNull();
  await userEvent.click(button(/Results/));
  expect(screen.getByRole("main").style.getPropertyValue("--results-height")).toBe(height);
  expect(screen.getByText("missing main")).toBeVisible();
});

it("keeps a previous sample accessible after a custom run and switches back without rerunning", async () => {
  reader(profile());
  let requests = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url !== "/api/run") return Response.json({ items: [], next: null });
    const sample = !requests++;
    return Response.json(sample
      ? { id: "1", verdict: "WA", cases: [{ ...sub("1").cases[0], verdict: "WA", output: "0" }] }
      : { id: "2", verdict: "EX", cases: [{ id: "custom", input: "1 2", output: "0", verdict: "EX", ms: 3, memoryKb: 16 }] });
  }));
  show();
  await userEvent.click(button("Run samples"));
  await userEvent.click(button("custom input"));
  await userEvent.click(button("use sample 1"));
  const input = screen.getByLabelText("custom input");
  expect(input).toHaveValue("1 2");
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
  await screen.findByText("Custom input · Output ready");
  await userEvent.click(button(/0 of 1 sample passed/));
  expect(button(/Sample 1.*Output differs/i)).toBeVisible();
  expect(requests).toBe(2);
});

it("retries history, test report and source independently without losing results", async () => {
  reader(profile());
  const row = sub("92");
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(url);
    if (calls.filter(path => path === url).length === 1) return Response.json({}, { status: 503 });
    if (url.endsWith("/source")) return Response.json(row.source);
    return Response.json(url.endsWith("/report") ? row : { items: [row], next: null });
  }));
  show();
  await userEvent.click(button(/Results/));
  await userEvent.click(button("submissions"));
  const retry = () => screen.findByRole("button", { name: "Try again" });
  await userEvent.click(await retry());
  await screen.findByText("Couldn’t load this submission.");
  await userEvent.click(await retry());
  await userEvent.click(await screen.findByRole("button", { name: "View code" }));
  await screen.findByText("Couldn’t load submitted code.");
  expect(button(/^Sample 1,/)).toBeVisible();
  await userEvent.click(await retry());
  expect(await screen.findByText(row.source)).toBeVisible();
  const list = "/api/problems/AOJ-P001/submissions";
  const detail = "/api/submissions/92/report";
  const source = "/api/submissions/92/source";
  expect(calls).toEqual([list, list, detail, detail, source, source]);
});
