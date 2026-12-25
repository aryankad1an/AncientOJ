/** Runs and submissions use separate inputs so hidden tests stay on the judge. */
import { graph } from "./graphql/client";
import { type Sample, type VerdictCode } from "./content";

/** Case id reserved for a run against the reader's own input. */
export const CUSTOM = "custom";

/** The languages the judge runs; the rest are offered once it runs them. */
export const JUDGED = ["cpp20", "python3", "java17", "rust"];

/* --------------------------------------------------------------- payloads */

export type RunRequest = {
  problem: string;
  language: string;
  source: string;
  /** present for a run against the samples, absent for a full submission */
  cases?: { id: string; input: string; expected: string }[];
};

export type CaseResult = {
  id: string;
  verdict: VerdictCode;
  ms: number;
  memoryKb: number;
  /** what the program printed; absent when it never ran, and on a hidden test */
  output?: string | null;
  /** how much it printed, where `output` may be only the start */
  outputBytes?: number | null;
  expected?: string | null;
  input?: string | null;
  message?: string | null;
  /** in a submission's report: a printed sample rather than one of the tests */
  sample?: boolean | null;
};

/** One case of a submission, read when its row is opened: the start of each file and its length. */
export type CaseData = {
  input?: string | null;
  inputBytes?: number | null;
  expected?: string | null;
  expectedBytes?: number | null;
  output?: string | null;
  outputBytes?: number | null;
  message?: string | null;
  /** where each file is whole: the test's while the problem still has it as it was judged */
  downloads: { input?: string | null; answer?: string | null; output?: string | null };
  /** the problem's test has changed since, so only what the code printed is left */
  changed?: boolean;
};

export type RunResult = {
  /** Client context survives language changes and compile errors with no cases. */
  custom?: boolean;
  language?: string;
  /** distinct per run, so the results panel can tell one from the next */
  id: string;
  verdict: VerdictCode;
  cases: CaseResult[];
  message?: string | null;
};

export type SubmissionSummary = {
  title: string;
  at: string;
  id: string;
  problem: string;
  language: string;
  verdict: VerdictCode;
};

export type Submission = SubmissionSummary & SubmissionReport & { source: string };

export type SubmissionReport = {
  /** 1-based index of the case that failed, null when all passed */
  failedOn: number | null;
  ms: number;
  memoryKb: number;
  cases: CaseResult[];
  /** what the compiler said, on CE */
  message?: string | null;
};

/* ------------------------------------------------------------------ calls */

export function runSamples(req: Omit<RunRequest, "cases">, samples: Sample[]) {
  // The API uses its published samples. Sending their text back can exceed
  // the request limit on large examples.
  const cases = samples.map((s) => ({ id: s.id, input: "", expected: "" }));
  return graph("run", { input: { ...req, cases } });
}

/** One run against input the reader typed themselves; nothing to compare to. */
export function runCustom(req: Omit<RunRequest, "cases">, input: string) {
  return graph("run", { input: { ...req, cases: [{ id: CUSTOM, input, expected: "" }] } });
}

export function submitSolution(req: RunRequest, requestId: string) {
  const { problem, language, source } = req;
  return graph("submit", { input: { problem, language, source, requestId } });
}
