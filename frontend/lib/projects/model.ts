// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
/** What a Labs project is, and how a new one starts out. */
import { isProseMode, type ProseMode } from "../prose";
import type { ProjectFile } from "../files";
import { today, type Difficulty } from "../content";
import {
  LABS,
  bound,
  field,
  newId,
  starterOf,
  test,
  type Bound,
  type Fact,
  type Field,
  type SumRule,
  type Test,
} from "../labs";

export type ProjectKind = "problem";

/** The four pieces of prose a problem is written in. */
export const DOC_FIELDS = ["statement", "input", "output", "notes"] as const;
export type DocField = (typeof DOC_FIELDS)[number];

export const modesFrom = (mode: ProseMode, held?: Partial<Record<DocField, ProseMode>>) =>
  Object.fromEntries(
    DOC_FIELDS.map((f) => [f, isProseMode(held?.[f] ?? "") ? held![f]! : mode]),
  ) as Record<DocField, ProseMode>;

/** A sample as it was stored before samples became tests; read on the way in. */
export type SampleCase = { id: string; input: string; output: string; note: string };

export type Project = {
  id: string;
  name: string;
  kind: ProjectKind;
  created: string;
  updated: string;
  /** everything the problemset row and the head of the page carry */
  meta: {
    title: string;
    difficulty: Difficulty;
    tags: string;
    org: string;
    origin: string;
    /** handles in `data/people.json`, credited beside you */
    coauthors: string[];
    timeMs: number;
    memoryMb: number;
  };
  /**
   * The statement, previewed as it is typed. Each piece is written in the
   * language that suits it: a statement in Markdown beside an input format
   * pasted out of a LaTeX source is ordinary, so the mode is per piece.
   */
  doc: {
    modes: Record<DocField, ProseMode>;
    statement: string;
    input: string;
    output: string;
    notes: string;
  };
  /** pictures the statement places, kept with the project and named by it */
  files: ProjectFile[];
  bounds: Bound[];
  sums: SumRule[];
  /** what a range cannot say: a permutation, a palindrome, a connected tree */
  facts: Fact[];
  /** optional — an empty format declares nothing and validates everything */
  format: Field[];
  /** the program that enforces the facts, run on the judge rather than here */
  validator: { on: boolean; lang: string; code: string };
  /** the reference solution: what a correct answer is, in code */
  solution: { lang: string; code: string };
  tests: Test[];
  checker: {
    mode: "builtin" | "custom";
    /** which of the shipped checkers, when the mode is `builtin` */
    builtin: string;
    /** the tolerance a float comparison uses */
    eps: string;
    /** what makes an answer valid, when a program has to decide */
    note: string;
    lang: string;
    code: string;
  };
};


/** A new project: enough shape to start typing into, nothing pretended. */
export function blankProject(name: string, kind: ProjectKind = "problem"): Project {
  return {
    id: newId(),
    name: name.trim() || "Untitled project",
    kind,
    created: today(),
    updated: today(),
    meta: {
      title: "",
      difficulty: "medium",
      tags: "",
      org: "",
      origin: "",
      coauthors: [],
      timeMs: LABS.timeMs,
      memoryMb: LABS.memoryMb,
    },
    doc: { modes: modesFrom("markdown"), statement: "", input: "", output: "", notes: "" },
    files: [],
    bounds: [bound({ name: "n", lo: "1", hi: "", note: "" })],
    sums: [],
    facts: [],
    format: [field({ kind: "ints", names: "n" })],
    validator: { on: false, lang: "cpp20", code: starterOf("validator", "cpp20") },
    solution: { lang: "cpp20", code: starterOf("solution", "cpp20") },
    tests: [test({ sample: true })],
    checker: {
      mode: "builtin",
      builtin: "wcmp",
      eps: "1e-6",
      note: "",
      lang: "cpp20",
      code: starterOf("checker", "cpp20"),
    },
  };
}
