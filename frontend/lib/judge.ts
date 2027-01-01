/** Runs and submissions use separate inputs so hidden tests stay on the judge. */
import { graph, statusOf } from "./graphql/client";
import { type Sample, type VerdictCode } from "./content";

/** Case id reserved for a run against the reader's own input. */
const CUSTOM = "custom";

/** The languages the judge runs; the rest are offered once it runs them. */
export const JUDGED = ["cpp20", "python3", "java17", "rust"];

/* --------------------------------------------------------------- payloads */

type RunRequest = { problem: string; language: string; source: string };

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
  expectedBytes?: number | null;
  input?: string | null;
  inputBytes?: number | null;
  downloads?: CaseData["downloads"] | null;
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

/** How far the judge is: how many tests there are, and the verdicts of those it is done with. */
export type Progress = { tests: number; verdicts: VerdictCode[] };

export type RunResult = {
  /** Client context survives language changes and compile errors with no cases. */
  custom?: boolean;
  language?: string;
  /** distinct per run, so the results panel can tell one from the next */
  id: string;
  /** `QU` until it is done */
  verdict: VerdictCode;
  cases: CaseResult[];
  message?: string | null;
  /** while it waits for its turn: how many asked for before it have not started */
  ahead?: number | null;
  /** once the judge has it, until it is done */
  progress?: Progress | null;
};

export type SubmissionSummary = {
  title: string;
  at: string;
  id: string;
  problem: string;
  language: string;
  verdict: VerdictCode;
  /** while the judge is at work on it */
  progress?: Progress | null;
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

/** How soon a run is asked after, and at most how far apart: most are done in a moment. */
const ASK_MS = 150, ASK_MOST_MS = 1500;
/** Failures on the way to the site or back, or for asking too often, which say nothing of the run. */
const PASSING = [0, 429, 502, 504];
/** How many of those in a row are put up with. */
const TRIES = 5;

/** The run once it is done. `waiting` hears of each time it is not. */
async function finished(run: RunResult, waiting: (run: RunResult) => void): Promise<RunResult> {
  let failed = 0;
  for (let ms = ASK_MS; run.verdict === "QU"; ms = Math.min(ms * 1.4, ASK_MOST_MS)) {
    waiting(run);
    await new Promise(r => setTimeout(r, ms));
    try {
      run = await graph("runResult", { id: run.id });
      failed = 0;
    } catch (e) {
      if (!PASSING.includes(statusOf(e) ?? -1) || ++failed === TRIES) throw e;
    }
  }
  return run;
}

export async function runSamples(req: RunRequest, samples: Sample[], waiting: (run: RunResult) => void) {
  // The API uses its published samples. Sending their text back can exceed
  // the request limit on large examples.
  const cases = samples.map((s) => ({ id: s.id, input: "", expected: "" }));
  return finished(await graph("run", { input: { ...req, cases } }), waiting);
}

/** One run against input the reader typed themselves; nothing to compare to. */
export async function runCustom(req: RunRequest, input: string, waiting: (run: RunResult) => void) {
  return finished(await graph("run", { input: { ...req, cases: [{ id: CUSTOM, input, expected: "" }] } }), waiting);
}

export function submitSolution(req: RunRequest, requestId: string) {
  return graph("submit", { input: { ...req, requestId } });
}
