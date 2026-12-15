import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeResults } from "@/components/JudgeResults";
import { ResultsSheet } from "@/components/ResultsSheet";
import { Workbench } from "@/components/Workbench";
import { languageById, type FullProblem } from "@/lib/content";
import type { Submission } from "@/lib/judge";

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

afterEach(() => localStorage.clear());

describe("the workbench", () => {
  it("offers only the languages the judge runs, and a remembered other is not one", async () => {
    localStorage.setItem("aoj:lang", "java17");
    render(<Workbench problem={problem()} />);
    // the remembered one is passed over for the default
    await userEvent.click(screen.getByRole("button", { name: /^C\+\+/ }));
    const offered = screen.getAllByRole("option").map((o) => o.textContent);
    expect(offered).toHaveLength(2);
    expect(offered.join(" ")).toMatch(/C\+\+.*Python/);
  });

  it("does not send a problem whose checker the judge does not have", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<Workbench problem={problem({ checker: { kind: "float", eps: "1e-6" } })} />);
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
      { id: "1", verdict: "AC", ms: 5, memoryKb: 900 },
      { id: "2", verdict: "WA", ms: 5, memoryKb: 900 },
    ],
    ...over,
  });
  const show = (submissions: Submission[]) =>
    render(
      <JudgeResults view="submissions" run={null} submissions={submissions} busy={null} error={null}
        language={languageById("cpp20")} />,
    );

  it("tell the newest test by test, and the ones before it in a line", () => {
    const { container } = show([sub("J2"), sub("J1")]);
    expect(container.querySelectorAll(".case__line")).toHaveLength(2);
    expect(screen.getAllByText("on test 2 of 2")).toHaveLength(2);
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
