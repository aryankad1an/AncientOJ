import { afterEach, expect, it, vi } from "vitest";
import { runCustom, runSamples, submitSolution, type RunResult } from "@/lib/judge";

afterEach(() => vi.useRealTimers());

const sent = () => {
  const f = vi.fn(async () => Response.json({ data: { run: {}, submit: {} } }));
  vi.stubGlobal("fetch", f);
  return () => {
    const [, init] = f.mock.calls.at(-1) as unknown as [string, RequestInit];
    const { operationName, variables } = JSON.parse(String(init.body));
    return [operationName, variables.input];
  };
};

const req = { problem: "AOJ-P001", language: "cpp20", source: "int main(){}" };

it("requests published samples by id without uploading their contents", async () => {
  const last = sent();
  await runSamples(req, [{ id: "1", input: "1 2", output: "3", note: "n" }], () => {});
  expect(last()).toEqual(["run", { ...req, cases: [{ id: "1", input: "", expected: "" }] }]);
});

it("runs on the reader's own input with nothing expected", async () => {
  const last = sent();
  await runCustom(req, "5 5", () => {});
  expect(last()).toEqual(["run", { ...req, cases: [{ id: "custom", input: "5 5", expected: "" }] }]);
});

it("identifies each submit without sending test answers", async () => {
  const last = sent();
  await submitSolution(req, "attempt");
  expect(last()).toEqual(["submit", { ...req, requestId: "attempt" }]);
});

/** Answers each question in turn, the last for good; a number is a status with nothing to say. */
const says = (...answers: (Partial<RunResult> | number)[]) => {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const { operationName, variables } = JSON.parse(String(init.body));
    asked.push(`${operationName} ${variables.id ?? ""}`.trim());
    const next = answers.length > 1 ? answers.shift()! : answers[0];
    if (next === 0) throw new TypeError("offline");
    return typeof next === "number" ? new Response("", { status: next }) : Response.json({ data: { [operationName]: next } });
  });
  return asked;
};

it("asks after a run until it is done, saying how many go before it, through a connection that comes and goes", async () => {
  vi.useFakeTimers();
  const asked = says({ id: "r", verdict: "RUN", ahead: 2 }, 0, 429, 502, 504, { id: "r", verdict: "RUN", ahead: 0 }, 0, { id: "r", verdict: "AC" });
  const ahead: unknown[] = [];
  const done = runCustom(req, "5", run => ahead.push(run.ahead));
  await vi.runAllTimersAsync();
  expect((await done).verdict).toBe("AC");
  expect(asked).toEqual(["run", ...Array(7).fill("runResult r")]);
  expect(new Set(ahead)).toEqual(new Set([2, 0]));
});

it.each([[404, 1], [503, 1], [0, 5]])("gives up on a run answered with %i after asking %i times", async (status, times) => {
  vi.useFakeTimers();
  const asked = says({ id: "r", verdict: "RUN" }, status);
  const failed = expect(runCustom(req, "5", () => {})).rejects.toMatchObject({ status });
  await vi.runAllTimersAsync();
  await failed;
  expect(asked.slice(1)).toHaveLength(times);
});
