/**
 * The help pages: how the site works, what a setter can write, and what each
 * program they hand the judge is for. Content lives in `data/help.json`; this
 * types it and answers the questions a page asks — which topics exist, how
 * they are grouped, and what is on one.
 */
import helpJson from "@/data/help.json";
import type { ProgramKind } from "./labs";
import { isProseMode, type ProseMode } from "./prose";

export type HelpSection = {
  heading: string;
  body?: string;
  /** points under the body, each one line of its own */
  list?: string[];
  /** keys and what each does, set as caps; `mod` is ⌘ or ctrl */
  keys?: { keys: string[]; does: string }[];
  /** draws the Markdown editor's tools, each with the Markdown it writes */
  tools?: boolean;
  /** a worked example, in the language it is written in */
  example: { lang: string; code: string } | null;
};

export type HelpGroup = { id: string; label: string; blurb: string };

export type HelpTopic = {
  id: string;
  label: string;
  blurb: string;
  /** the id of the `HelpGroup` it is listed under */
  group: string;
  /** the documentation, before whatever the kind adds under it */
  sections: HelpSection[];
} & (
  | { kind: "guide" }
  | { kind: "syntax"; syntax: string }
  | { kind: "program"; program: ProgramKind }
);

const file = helpJson as { groups: HelpGroup[]; topics: HelpTopic[] };

export const HELP = file.topics;

/** Groups in the order the index lists them, each with its topics. */
export const HELP_GROUPS = file.groups.map((g) => ({
  ...g,
  topics: HELP.filter((t) => t.group === g.id),
}));

/** The language a syntax topic's samples are read in: its own, or Markdown for a set of samples, like the blog's. */
export const syntaxMode = (syntax: string): ProseMode => (isProseMode(syntax) ? syntax : "markdown");

export const helpTopic = (id: string) => HELP.find((t) => t.id === id) ?? null;

/** Where a program kind's help lives, for the link beside its editor. */
const PAGE: Record<ProgramKind, string> = {
  generator: "testgenscript",
  checker: "checker",
  validator: "validator",
  solution: "solution",
};

export const helpHref = (topic: string) => `/help/${topic}`;

export const helpFor = (kind: ProgramKind) => helpHref(PAGE[kind]);
