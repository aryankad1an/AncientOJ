/**
 * The judge client: the seam, so nothing else knows how a verdict is produced.
 * The API judges on the judge (docs/judge) and answers when it is done.
 *
 *     POST /api/run          RunRequest            -> RunResult
 *     POST /api/submissions  RunRequest sans cases -> Submission
 */
import { call } from "./api";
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
  output?: string;
  expected?: string;
  input?: string;
  message?: string;
  /** in a submission's report: a printed sample rather than one of the tests */
  sample?: boolean;
};

/** One case of a submission, read when its row is opened: each part clipped to its start. */
export type CaseData = {
  input?: string;
  expected?: string;
  output?: string;
  message?: string;
  /** the whole test can be downloaded: the problem still has it as it was judged */
  downloadable: boolean;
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
  message?: string;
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
  return call<RunResult>("POST", "/run", { ...req, cases });
}

/** One run against input the reader typed themselves; nothing to compare to. */
export function runCustom(req: Omit<RunRequest, "cases">, input: string) {
  return call<RunResult>("POST", "/run", { ...req, cases: [{ id: CUSTOM, input, expected: "" }] });
}

export function submitSolution(req: RunRequest, requestId: string) {
  return call<Submission>("POST", "/submissions", { ...req, requestId });
}
