/**
 * The help pages: one of live examples, on writing, and the guides, on what is
 * made in Labs. Content lives in `data/help.json`; this types it and finds a
 * page by its address.
 */
import helpJson from "@/data/help.json";
import type { Ready, ReadyKind } from "./labs";

/** One part of a guide: its words, and beside them a picture of what they are about, whichever it has. */
export type HelpSection = {
  /** its place in the page's address */
  id: string;
  title: string;
  /** other words it may be looked for by */
  also: string;
  /** Markdown */
  body: string;
  /** Markdown again, for what follows */
  after?: string;
  /** a default template, and what comes of it */
  example?: { kind: ReadyKind; id: string };
  /** every default template of a kind */
  library?: ReadyKind;
  /** the calls a program of this kind is handed */
  toolkit?: "generator";
  /** what a checker can read, and how */
  streams?: boolean;
  /** what a validator reads the test from */
  stdin?: boolean;
  /** a problem's test, and what is said of a few outputs */
  tries?: NonNullable<Ready["tries"]> & { problem: string };
  /** text as it is typed, then `reads`: the same as a reader sees it */
  shows?: { label: string; text: string }[];
  reads?: string;
};

type Common = { id: string; label: string; /** what it is called in the row of pages */ short: string; blurb: string };
/** `syntax` names the samples of a page of live examples; a guide has `sections`. */
export type HelpTopic = Common & { syntax?: string; sections?: HelpSection[] };

export const HELP = (helpJson as { topics: HelpTopic[] }).topics;

export const helpTopic = (id: string) => HELP.find((t) => t.id === id) ?? null;

export const helpHref = (topic: string) => `/help/${topic}`;

/** The help on each section of a project: the guide to its program, or its part of the guide to a problem. */
const LAB_HELP: Record<string, string> = {
  overview: "problems#overview",
  statement: "problems#statement",
  solution: "problems#solution",
  tests: "scripts",
  validator: "validators",
  checker: "checkers",
  files: "problems#statement",
  checks: "problems#publish",
};

/** Where Help opens from a page: at what that page is about, or at its beginning. */
export function helpAbout(path: string, query: { get: (key: string) => string | null }): string {
  if (!path.startsWith("/labs")) return "/help";
  const section = query.get("project") ? (query.get("tab") ?? "overview") : "";
  return helpHref(LAB_HELP[section] ?? "problems");
}

/** Words of a question that say nothing of what it is about. */
const SMALL = new Set("a an and any are as at be can do does for from get give how i in into is it make me my need of on or print show that the there this to want what when where which with write".split(" "));

/**
 * Finds what a question is about: "how do I make a random tree" finds what
 * has both "random" and "tree" in it. Each word may be the start of a longer one.
 */
export function finder(question: string): (text: string) => boolean {
  const wordsOf = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const said = wordsOf(question);
  const asked = said.filter((w) => !SMALL.has(w));
  // more than one of a thing is the thing
  const words = (asked.length ? asked : said).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
  return (text) => {
    const has = wordsOf(text);
    return words.every((w) => has.some((h) => h.startsWith(w)));
  };
}
