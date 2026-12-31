/** What a Labs project is. */
import type { ProjectFile } from "../files";
import type { Field, Reads, Test } from "../labs";

export type ProjectKind = "problem";

/** The source of a problem set here first. */
export const ORIGINAL = "AncientOJ";

/** The four pieces of prose a problem is written in. */
export const DOC_FIELDS = ["statement", "input", "output", "notes"] as const;
export type DocField = (typeof DOC_FIELDS)[number];

export type Project = {
  id: string;
  name: string;
  kind: ProjectKind;
  created: string;
  updated: string;
  /** everything the problemset row and the head of the page carry */
  meta: {
    title: string;
    /** where the problem is from: this archive, unless it was set elsewhere first */
    origin: string;
    /** the handles of the members credited beside the owner */
    coauthors: string[];
    timeMs: number;
    memoryMb: number;
  };
  /** The statement, in Markdown with maths between `$` signs, as a blog entry is written. */
  doc: {
    statement: string;
    input: string;
    output: string;
    notes: string;
  };
  /** pictures the statement places, kept with the project and named by it */
  files: ProjectFile[];
  /** optional — an empty format declares nothing and validates everything */
  format: Field[];
  /**
   * The program that says whether a test is a valid one, run on the judge. It is
   * optional. `reads` is empty on one from before there was a step to run it,
   * which counts as none, and `on` is absent on one from before there was a switch.
   */
  validator: { lang: string; code: string; reads: string; on?: boolean };
  /** the reference solution: what a correct answer is, in code */
  solution: { lang: string; code: string };
  tests: Test[];
  checker: {
    mode: "builtin" | "custom";
    /** which of the shipped checkers, when the mode is `builtin` */
    builtin: string;
    /** the tolerance a float comparison uses */
    eps: string;
    lang: string;
    code: string;
    /** what the program is handed beside the output it reads; see `Reads` */
    reads: Reads;
  };
};
