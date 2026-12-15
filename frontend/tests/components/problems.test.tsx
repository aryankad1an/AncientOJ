import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeResults } from "@/components/JudgeResults";
import { ResultsSheet } from "@/components/ResultsSheet";
import { Workbench } from "@/components/Workbench";
import { languageById, type FullProblem } from "@/lib/content";
import type { RunResult, Submission } from "@/lib/judge";
import { setMe } from "@/lib/session";
import type { Template } from "@/lib/templates";
import { profile, reader } from "../things";

/** The account's templates, as the API keeps them: `kept` is what it holds now. */
function templateServer(kept: Template[] = []) {
  const server = { kept: [...kept] };
  let next = kept.length + 1;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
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

describe("the workbench", () => {
  it("offers only the languages the judge runs, and a remembered other is not one", async () => {
    localStorage.setItem("aoj:lang", "unknown");
    render(<Workbench problem={problem()} />);
    // the remembered one is passed over for the default
    await userEvent.click(screen.getByRole("button", { name: /^C\+\+/ }));
    const offered = screen.getAllByRole("option").map((o) => o.textContent);
    expect(offered).toHaveLength(4);
    expect(offered.join(" ")).toMatch(/C\+\+.*Python.*Java 17.*Rust/);
  });

  it("keeps edits when switching languages before the next draft save", async () => {
    render(<Workbench problem={problem()} />);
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
    const first = render(<Workbench problem={problem()} />);
    fireEvent.change(screen.getByLabelText("Solution to Sum"), { target: { value: "int n;" } });
    await userEvent.click(button("templates"));
    await userEvent.type(await screen.findByLabelText("Template name"), "Graph");
    await userEvent.click(button("save"));
    expect(await screen.findByRole("button", { name: "Graph" })).toBeInTheDocument();
    expect(server.kept).toEqual([{ id: "1", language: "cpp20", name: "Graph", source: "int n;" }]);
    first.unmount();

    render(<Workbench problem={problem({ code: "AOJ-P002" })} />);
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
    const { container } = render(<Workbench problem={problem()} />);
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
    render(<Workbench problem={problem()} />);
    await userEvent.click(screen.getByRole("button", { name: "templates" }));
    expect(screen.getByRole("button", { name: "Starter" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Template name")).toBeNull();
    expect(fetch.mock.calls.map(([url]) => String(url))).not.toContain("/api/templates");
  });

  it("reports a later custom run even after an accepted submission", async () => {
    const costs = { ms: 7, memoryKb: 2048 };
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({
        ...costs, id: "J1", verdict: "AC", failedOn: null, language: "cpp20",
        cases: [{ ...costs, id: "1", verdict: "AC" }], at: "2026-02-01T12:34:56Z",
      }))
      .mockResolvedValueOnce(Response.json({
        id: "J2", verdict: "RE",
        cases: [{ ...costs, id: "custom", verdict: "RE", input: "42", expected: "", output: "4" }],
      })));
    render(<Workbench problem={problem()} />);
    await userEvent.click(screen.getByRole("button", { name: "submit" }));
    expect(screen.getByRole("status")).toHaveTextContent("AC");
    await userEvent.click(screen.getByRole("button", { name: "custom" }));
    await userEvent.type(screen.getByLabelText("custom input"), "42");
    await userEvent.click(screen.getByRole("button", { name: "run" }));
    expect(screen.getByRole("status")).toHaveTextContent("RE");
    const results = screen.getByRole("region", { name: "Results" });
    expect([...results.querySelectorAll(".cpane__body")].map(n => n.textContent)).toEqual(["42", "4"]);
    // Escape in the code only leaves the code; the next one closes the results
    await userEvent.click(screen.getByRole("textbox", { name: /^Solution to/ }));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("region", { name: "Results" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByLabelText("custom input")).toHaveValue("42");
  });

  it("restores the last completed verdict when a failed request is dismissed", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({
        id: "J1", verdict: "AC",
        cases: [{ id: "1", verdict: "AC", input: "1 2", expected: "3", output: "3", ms: 9, memoryKb: 40 }],
      }))
      .mockResolvedValueOnce(Response.json({ detail: "judge unavailable" }, { status: 503 })));
    render(<Workbench problem={problem()} />);
    await userEvent.click(screen.getByRole("button", { name: "run" }));
    await userEvent.click(screen.getByRole("button", { name: "submit" }));
    expect(screen.getByRole("alert")).toHaveTextContent("judge unavailable");
    expect(screen.getByRole("status")).not.toHaveTextContent("AC");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.getByRole("status")).toHaveTextContent("AC");
  });

  it("keeps all samples closed until the reader expands one for comparison", async () => {
    const costs = { ms: 0, memoryKb: 64 };
    const run: RunResult = { id: "R", verdict: "WA", cases: [
      { ...costs, id: "a", verdict: "AC", input: "5", expected: "25", output: "25" },
      { ...costs, id: "b", verdict: "WA", input: "4", expected: "16", output: "8" },
    ] };
    const { container } = render(
      <JudgeResults view="run" run={run} submissions={[]} busy={null}
        error={null} language={languageById("cpp20")} />,
    );
    const buttons = screen.getAllByRole("button", { name: /sample/i });
    expect(buttons.map(b => b.getAttribute("aria-expanded"))).toEqual(["false", "false"]);
    await userEvent.click(buttons[1]);
    expect(buttons[1]).toHaveAttribute("aria-expanded", "true");
    expect([...container.querySelectorAll(".cpane__body")].map(n => n.textContent)).toEqual(["4", "16", "8"]);
    expect(container.querySelectorAll(".cpane__lines")).toHaveLength(3);
  });

  it("does not send a problem whose checker the judge does not have, nor offer its keys", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { container } = render(<Workbench problem={problem({ checker: { kind: "float", eps: "1e-6" } })} />);
    expect(container.querySelector(".wb__shortcut")).toBeNull();
    expect(screen.getByRole("button", { name: "run" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "submit" })).toBeDisabled();
    expect(screen.getByText("this problem's checker is not on the judge yet")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("submissions", () => {
  const sub = (id: string, over: Partial<Submission> = {}): Submission => ({
    id, problem: "AOJ-P001", language: "cpp20", verdict: "WA", failedOn: 2, ms: 5,
    memoryKb: 900, at: "2026-01-20T10:00:00Z",
    cases: [
      { id: "1", verdict: "AC", ms: 5, memoryKb: 900, input: "1 2", expected: "3" },
      { id: "2", verdict: "WA", ms: 5, memoryKb: 900, input: "2 2", expected: "4", output: "5", message: "stderr: 2 2" },
    ],
    ...over,
  });
  const show = (submissions: Submission[]) =>
    render(
      <JudgeResults view="submissions" run={null} submissions={submissions} busy={null} error={null}
        sampleCount={1} language={languageById("cpp20")} />,
    );

  it("expands only the newest submission and lets the reader switch attempts", async () => {
    const { container } = show([sub("J2"), sub("J1")]);
    expect(container.querySelectorAll(".case__line")).toHaveLength(2);
    const attempts = screen.getAllByRole("button", { name: /C\+\+20/ });
    expect(attempts[0]).toHaveAttribute("aria-expanded", "true");
    const sample = screen.getByRole("button", { name: /sample 1/ });
    expect(sample).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(sample);
    expect([...container.querySelectorAll(".cpane__body")].map(n => n.textContent)).toEqual(["1 2", "3"]);
    // a sample's input and its answer are read line by line, so each is numbered
    expect(container.querySelectorAll(".cpane__lines")).toHaveLength(2);
    await userEvent.click(attempts[1]);
    expect(attempts[0]).toHaveAttribute("aria-expanded", "false");
    expect(attempts[1]).toHaveAttribute("aria-expanded", "true");
  });

  it("numbers the tests after the samples from one, and opens a failed one onto all it has", async () => {
    const { container } = show([sub("J1")]);
    await userEvent.click(screen.getByRole("button", { name: /Show failed/ }));
    const rows = container.querySelectorAll(".case__line");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(/test 1.*WA.*5 ms.*900 KB/);
    await userEvent.click(rows[0]);
    expect(rows[0]).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("stderr: 2 2")).toBeInTheDocument();
    expect([...container.querySelectorAll(".cpane__body")].map(n => n.textContent)).toEqual(["2 2", "4", "5"]);
  });

  it("say what the compiler said, and count no tests", () => {
    const { container } = show([
      sub("J1", { verdict: "CE", failedOn: null, cases: [], message: "main.cpp:1: error" }),
    ]);
    expect(screen.getByText("main.cpp:1: error")).toBeInTheDocument();
    expect(within(container.querySelector(".sub__meta")!).queryByText(/tests?/)).toBeNull();
  });
});

describe("the results sheet", () => {
  it("turns to whatever was just asked for, from the first moment it opens", () => {
    const sheet = (busy: "run" | "submit" | null) => (
      <ResultsSheet open onClose={() => {}} height={48} onHeight={() => {}} run={null}
        submissions={[]} busy={busy} error={null} language={languageById("cpp20")} />
    );
    const on = (name: RegExp) => screen.getByRole("button", { name }).getAttribute("data-on");

    const { rerender } = render(sheet("submit"));
    expect(on(/^submissions/)).toBe("true");

    rerender(sheet(null));
    rerender(sheet("run"));
    expect(on(/^last run/)).toBe("true");
  });
});
