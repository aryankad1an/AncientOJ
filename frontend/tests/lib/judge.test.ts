import { expect, it, vi } from "vitest";
import { runCustom, runSamples, submitSolution } from "@/lib/judge";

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
  await runSamples(req, [{ id: "1", input: "1 2", output: "3", note: "n" }]);
  expect(last()).toEqual(["run", { ...req, cases: [{ id: "1", input: "", expected: "" }] }]);
});

it("runs on the reader's own input with nothing expected", async () => {
  const last = sent();
  await runCustom(req, "5 5");
  expect(last()).toEqual(["run", { ...req, cases: [{ id: "custom", input: "5 5", expected: "" }] }]);
});

it("identifies each submit without sending test answers", async () => {
  const last = sent();
  await submitSolution(req, "attempt");
  expect(last()).toEqual(["submit", { ...req, requestId: "attempt" }]);
});
