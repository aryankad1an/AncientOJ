// TBD in other phases: Problemset. No page uses this yet; it is kept for when the section is built.
/**
 * The judge client — the seam: nothing else knows how a verdict is produced.
 *
 *     POST {API}/run          RunRequest  -> RunResult
 *     POST {API}/submissions  RunRequest  -> Submission
 *
 * Without `NEXT_PUBLIC_API_URL` the same two calls are answered locally.
 */
import { type Sample, type VerdictCode } from "./content";

const API = process.env.NEXT_PUBLIC_API_URL ?? "";

/** Which side answers a call: the named judge, or the local one. */
const REMOTE = API !== "";

/** Whether there is a judge to ask. The local one only makes verdicts up, so it is not offered. */
export const JUDGE_READY = REMOTE;

/** Case id reserved for a run against the reader's own input. */
export const CUSTOM = "custom";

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
  /** what the program printed; absent when it never ran */
  output?: string;
  expected?: string;
  input?: string;
  message?: string;
};

export type RunResult = {
  /** distinct per run, so the results panel can tell one from the next */
  id: string;
  verdict: VerdictCode;
  cases: CaseResult[];
  message?: string;
};

export type Submission = {
  id: string;
  problem: string;
  language: string;
  verdict: VerdictCode;
  /** 1-based index of the case that failed, null when all passed */
  failedOn: number | null;
  ms: number;
  memoryKb: number;
  at: string;
  cases: CaseResult[];
};

/* ------------------------------------------------------------------ calls */

export async function runSamples(
  req: Omit<RunRequest, "cases">,
  samples: Sample[],
): Promise<RunResult> {
  const body: RunRequest = {
    ...req,
    cases: samples.map((s) => ({ id: s.id, input: s.input, expected: s.output })),
  };
  if (!REMOTE) return localRun(body);
  return post<RunResult>("/run", body);
}

/** One run against input the reader typed themselves; nothing to compare to. */
export async function runCustom(
  req: Omit<RunRequest, "cases">,
  input: string,
): Promise<RunResult> {
  const body: RunRequest = { ...req, cases: [{ id: CUSTOM, input, expected: "" }] };
  if (!REMOTE) return localRun(body);
  return post<RunResult>("/run", body);
}

export async function submitSolution(req: RunRequest): Promise<Submission> {
  if (!REMOTE) return localSubmit(req);
  return post<Submission>("/submissions", req);
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`judge responded ${res.status}`);
  return (await res.json()) as T;
}

/* ------------------------------------------------------------- local judge */

/** Stable 32-bit hash, so the same source always gets the same verdict. */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const wait = (msec: number) => new Promise((r) => setTimeout(r, msec));

/** Roughly how long a real queue takes to answer, so the pending state shows. */
const LATENCY = 420;

function localCase(
  seed: number,
  id: string,
  input: string,
  expected: string,
): CaseResult {
  const roll = seed % 100;
  const verdict: VerdictCode = roll < 74 ? "AC" : roll < 90 ? "WA" : roll < 96 ? "TLE" : "RE";
  return {
    id,
    verdict,
    ms: 8 + (seed % 240),
    memoryKb: 1200 + (seed % 9000),
    input,
    expected,
    output:
      verdict === "AC"
        ? expected
        : verdict === "WA"
          ? expected.replace(/\d+/, (n) => String(Number(n) + 1))
          : undefined,
    message: verdict === "RE" ? "process exited with signal 11" : undefined,
  };
}

/** Worst verdict wins. Pending outranks accepted: an unfinished set is not accepted. */
const SEVERITY: VerdictCode[] = ["CE", "RE", "MLE", "TLE", "WA", "RUN", "EX", "AC"];

const worst = (vs: VerdictCode[]) =>
  SEVERITY.find((v) => vs.includes(v)) ?? "AC";

/** Distinct even for two runs of identical source, which is the point. */
let runSeq = 0;
const runId = () => `R${++runSeq}`;

function compileError(source: string): RunResult | null {
  if (source.trim() !== "") return null;
  return {
    id: runId(),
    verdict: "CE",
    cases: [],
    message: "empty source file",
  };
}

async function localRun(req: RunRequest): Promise<RunResult> {
  await wait(LATENCY);
  const ce = compileError(req.source);
  if (ce) return ce;

  const base = hash(req.source + req.language);
  const cases = (req.cases ?? []).map((c, i) => {
    const seed = hash(`${base}:${c.id}:${i}`);
    if (c.id !== CUSTOM) return localCase(seed, c.id, c.input, c.expected);
    // your own input has no expected answer, so the run reports what it printed
    // and leaves the reading to you
    const ran = localCase(seed, c.id, c.input, "");
    return {
      ...ran,
      verdict: "EX" as VerdictCode,
      output: String(seed % 1000),
      message: "custom input — no expected answer to compare against",
    };
  });
  return { id: runId(), verdict: worst(cases.map((c) => c.verdict)), cases };
}

/** A submission runs the samples plus hidden cases; here the count is invented. */
async function localSubmit(req: RunRequest): Promise<Submission> {
  await wait(LATENCY * 2);
  const base = hash(req.source + req.language + req.problem);
  const ce = compileError(req.source);

  const total = ce ? 0 : 8 + (base % 25);
  const cases: CaseResult[] = [];
  for (let i = 0; i < total; i++) {
    const c = localCase(hash(`${base}:hidden:${i}`), String(i + 1), "", "");
    delete c.input;
    delete c.expected;
    delete c.output;
    cases.push(c);
    // a judge stops at the first failure, so the trail ends there too
    if (c.verdict !== "AC") break;
  }

  const failedIdx = cases.findIndex((c) => c.verdict !== "AC");
  return {
    id: `S${String(base % 1000000).padStart(6, "0")}`,
    problem: req.problem,
    language: req.language,
    verdict: ce ? "CE" : worst(cases.map((c) => c.verdict)),
    failedOn: failedIdx === -1 ? null : failedIdx + 1,
    ms: cases.reduce((m, c) => Math.max(m, c.ms), 0),
    memoryKb: cases.reduce((m, c) => Math.max(m, c.memoryKb), 0),
    at: new Date().toISOString(),
    cases,
  };
}
