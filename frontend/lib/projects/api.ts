/** Labs over the API: every call the project pages make, and what each answers. */
"use client";

import { call } from "../api";
import type { Problem } from "../content";
import type { ProjectFile } from "../files";
import type { Project, ProjectKind } from "./model";

/**
 * The problem a project published, under its code: whether an operator has
 * approved it, and whether it has been taken out of the problemset. A
 * withdrawn problem keeps its code, which publishing again brings back.
 */
export type Published = { code: string; approved: boolean; withdrawn: boolean } | null;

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
  role: "owner" | "coauthor";
  /** sections done, of how many */
  done: number;
  of: number;
  published: Published;
};

/** A project open for writing: its row, its document, and the revision saved. */
export type Stored = Project & Omit<Summary, keyof Project> & { revision: number };

/** What the last build made of one test. Files are cut at 64 kB; the byte counts are whole. */
export type TestBuild = {
  id: string;
  /** something that decides this test has changed since */
  stale: boolean;
  input: string;
  inputBytes: number;
  answer: string | null;
  answerBytes: number;
  /** what the reference solution printed */
  output: string | null;
  /** null until the build has read the file */
  valid: boolean | null;
  fault: string | null;
  verdict: string | null;
  message: string | null;
  ms: number;
  memoryKb: number;
};

export type BuildState = "idle" | "running" | "done" | "failed";

export type Build = {
  state: BuildState;
  /** generate, validate, answer or judge */
  step: string;
  done: number;
  of: number;
  message: string | null;
  tests: TestBuild[];
};

/** One thing between a project and publishing, and the section that fixes it. */
export type Issue = { section: string; where: string; text: string };
export type Readiness = { ready: boolean; issues: Issue[] };

/** A picture on its way up: the file's bytes as a data URL. */
export type Upload = { name: string; type: string; w: number; h: number; data: string };

/** A patch is the project's own keys, any of them. */
export type Patch = Partial<Omit<Project, "id" | "created" | "updated" | "files">>;

const at = (id: string) => `/labs/projects/${encodeURIComponent(id)}`;

export const labs = {
  list: () => call<Summary[]>("GET", "/labs/projects"),
  create: (name: string, kind: ProjectKind) => call<Stored>("POST", "/labs/projects", { name, kind }),
  read: (id: string) => call<Stored>("GET", at(id)),
  patch: (id: string, patch: Patch, keepalive = false) =>
    call<{ revision: number; updated: string }>("PATCH", at(id), patch, keepalive),
  duplicate: (id: string) => call<Stored>("POST", `${at(id)}/duplicate`),
  remove: (id: string) => call<void>("DELETE", at(id)),

  /** the data URL's base64 is what is sent */
  upload: (id: string, f: Upload) =>
    call<ProjectFile>("POST", `${at(id)}/files`, { ...f, data: f.data.slice(f.data.indexOf(",") + 1) }),
  dropFile: (id: string, file: string) =>
    call<void>("DELETE", `${at(id)}/files/${encodeURIComponent(file)}`),

  build: (id: string, tests?: string[]) => call<Build>("POST", `${at(id)}/build`, tests ? { tests } : {}),
  readBuild: (id: string) => call<Build>("GET", `${at(id)}/build`),
  readiness: (id: string) => call<Readiness>("GET", `${at(id)}/readiness`),

  /** the statement as the problem page renders it, which only the browser can parse */
  publish: (id: string, doc: unknown) => call<Problem>("POST", `${at(id)}/publish`, { doc }),
  unpublish: (id: string) => call<void>("DELETE", `${at(id)}/publish`),
};
