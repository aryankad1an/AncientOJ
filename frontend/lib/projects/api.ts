/** Labs over the API: every call the project pages make, and what each answers. */
"use client";

import { graph, command } from "../graphql/client";
import type { DocumentInput } from "../graphql/documents";
import type { Project, ProjectKind } from "./model";

/**
 * The problem a project published, under its code: whether an operator has
 * approved it, whether a newer version waits beside the approved one, and
 * whether it has been taken out of the problemset. A withdrawn problem keeps its
 * code, which publishing again brings back. `edited` says the project was saved
 * since it was last published.
 */
export type Published = { code: string; approved: boolean; waiting: boolean; withdrawn: boolean; edited: boolean } | null;

/** A project as the shelf lists it. */
export type Summary = {
  id: string;
  name: string;
  kind: ProjectKind;
  created: string;
  updated: string;
  title: string;
  /** the owner's handle */
  owner: string;
  /** a viewer is an operator, who reads a published project and changes nothing */
  role: "owner" | "coauthor" | "viewer";
  /** sections done, of how many */
  done: number;
  of: number;
  published: Published;
};

/** A project open for writing: its row, its document, and the revision saved. */
export type Stored = Project & Omit<Summary, keyof Project> & {
  revision: number;
  /** the handle of who saved it last, where that is known */
  savedBy?: string | null;
};

/** What may have happened to a project while its page stood open. */
export type Standing = {
  revision: number;
  /** when its tests were last set running, or were done */
  built: string | null;
  published: Published;
};

/** What the last build made of one test. Each file is its start, as much as a sample may be; the byte counts are whole. */
export type TestBuild = {
  id: string;
  /** something that decides this test has changed since */
  stale: boolean;
  /** from an earlier run, as this page has it: Labs holds the files of a later one */
  kept?: boolean;
  /** of that, something the validator's word on it hangs on */
  staleValid: boolean;
  /** of that, something the solution's verdict hangs on */
  staleVerdict: boolean;
  input: string;
  inputBytes: number;
  answer: string | null;
  answerBytes: number;
  /** what the reference solution printed */
  output: string | null;
  outputBytes: number;
  /** null until the build has read the file */
  valid: boolean | null;
  fault: string | null;
  verdict: string | null;
  message: string | null;
  ms: number;
  memoryKb: number;
};

export type Build = {
  state: "idle" | "running" | "done" | "failed";
  /** generate, validate, answer or judge */
  step: string;
  done: number;
  of: number;
  message: string | null;
  tests: TestBuild[];
};

/** An error has to be put right before publishing; a warning is about something optional. */
export const LEVELS = ["error", "warning"] as const;
export type Level = (typeof LEVELS)[number];
/** One thing the checks found, and the section that puts it right. */
export type Issue = { level: Level; code?: string | null; testId?: string | null; section: string; where: string; text: string };
export type Readiness = { ready: boolean; issues: Issue[] };

/** A picture on its way up: the file's bytes as a data URL. */
export type Upload = { name: string; type: string; w: number; h: number; data: string };

/** A patch is the project's own keys, any of them. */
export type Patch = Partial<Omit<Project, "id" | "created" | "updated" | "files">>;
/** A save names the co-authors only to change them, which only the owner may. */
export type Edits = Omit<Patch, "meta"> & { meta?: Omit<Project["meta"], "coauthors"> & { coauthors?: string[] } };

export const labs = {
  list: () => graph("projects", {}),
  create: (name: string, kind: ProjectKind) => graph("createProject", { name, kind }),
  read: (id: string, maxBytes?: number) => graph("project", { id, maxBytes }),
  page: (page: number, q: string, status: string, sort: string) => graph("projectPage", { page, per: 20, q, status, sort }),
  standing: (id: string) => graph("projectStanding", { id }),
  patch: (id: string, revision: number, patch: Edits) => graph("patchProject", { id, revision, patch }),
  duplicate: (id: string) => graph("duplicateProject", { id }),
  remove: (id: string) => command("removeProject", { id }),
  upload: (id: string, f: Upload) =>
    graph("uploadProjectFile", { id, input: { ...f, data: f.data.slice(f.data.indexOf(",") + 1) } }),
  dropFile: (id: string, file: string) => graph("dropProjectFile", { id, file }),
  build: (id: string, tests?: string[]) => graph("buildProject", { id, tests }),
  progress: (id: string) => graph("buildProgress", { id }),
  readBuild: (id: string) => graph("projectBuild", { id }),
  readiness: (id: string) => graph("projectReadiness", { id }),
  publish: (id: string, revision: number, doc: DocumentInput) => graph("publishProject", { id, revision, doc }),
  unpublish: (id: string) => command("unpublishProject", { id }),
};
