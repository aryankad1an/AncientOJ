/**
 * The help pages: the guides, and one page of live examples, on Markdown.
 * Content lives in `data/help.json`; this types it, fills in the limits it
 * names, and finds what a question is about.
 */
import helpJson from "@/data/help.json";
import judge from "@/data/judge.json";
import labs from "@/data/labs.json";
import limits from "@/data/limits.json";
import { size } from "./bytes";
import type { VerdictCode } from "./content";
import { helpHref } from "./helplinks";
import { LIBRARY, SYNTAX, type Ready, type ReadyKind } from "./labs";
import { excerpt, parseMarkdown } from "./markdown";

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
  /** a whole program, by language */
  code?: Record<string, string>;
  /** the verdict it is about */
  verdict?: VerdictCode;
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
  /** what is done one after another, for a part that is followed from start to end */
  steps?: HelpStep[];
};
/** One of them: what to do, what to copy for it, and then why it is done. */
export type HelpStep = Pick<HelpSection, "title" | "body" | "after" | "shows" | "code">;

type Common = { id: string; label: string; /** what it is called in the row of pages */ short: string; blurb: string; group: string };
/** `syntax` names the samples of a page of live examples; a guide has `sections`. */
export type HelpTopic = Common & { syntax?: string; sections?: HelpSection[] };

type HelpFile = {
  /** the headings the pages are listed under */
  groups: { id: string; label: string }[];
  /** what is asked most, and where it is answered */
  asked: { q: string; href: string }[];
  topics: HelpTopic[];
};

/** A limit as a reader is told it, from the file that sets it: `{{labs.limits.title}}`, or with `|size`, in bytes. */
function limit(_: string, path: string, asSize?: string): string {
  const n = path.split(".").reduce<unknown>((at, key) => (at as Record<string, unknown>)?.[key], { judge, labs, limits });
  if (typeof n !== "number") throw new Error(`help.json names ${path}, which is not a limit`);
  return asSize ? size(n).replace(".0 ", " ") : n.toLocaleString("en-GB");
}

const file: HelpFile = JSON.parse(JSON.stringify(helpJson).replace(/\{\{([\w.]+)(\|size)?\}\}/g, limit));

export const HELP = file.topics;
export const ASKED = file.asked;
/** The pages, under the headings they are listed by. */
export const HELP_GROUPS = file.groups.map((g) => ({ ...g, topics: HELP.filter((t) => t.group === g.id) }));

/** The parts of the page that lists them. */
export const HOME_PARTS = [
  { id: "asked", title: "Common questions" },
  ...HELP_GROUPS.map((g) => ({ id: g.id, title: g.label })),
];

export const helpTopic = (id: string) => HELP.find((t) => t.id === id) ?? null;

/** All that a part says, its steps included. */
export const wordsIn = (s: HelpSection) =>
  [s.body, s.after, ...(s.steps ?? []).flatMap((step) => [step.title, step.body, step.after])].filter(Boolean).join(" ");

/** Words of a question that say nothing of what it is about. */
const SMALL = new Set("a an and any are as at be can do does for from get give how i in into is it make me my need of on or print show that the there this to want what when where which with write".split(" "));

const wordsOf = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** The words a question turns on. More than one of a thing is the thing. */
function asks(question: string): string[] {
  const said = wordsOf(question);
  const asked = said.filter((w) => !SMALL.has(w));
  return (asked.length ? asked : said).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
}

/** Each word may be the start of a longer one, but a letter alone is itself: the C of C++. */
const holds = (has: string[], word: string) => has.some((h) => (word.length > 1 ? h.startsWith(word) : h === word));

/**
 * Finds what a question is about: "how do I make a random tree" finds what
 * has both "random" and "tree" in it.
 */
export function finder(question: string): (text: string) => boolean {
  const words = asks(question);
  return (text) => {
    const has = wordsOf(text);
    return words.every((w) => holds(has, w));
  };
}

/** One place in the help: a part of a guide, a template or something that can be written. */
export type HelpHit = {
  href: string;
  title: string;
  /** the page it is on */
  on: string;
  /** its first words */
  line: string;
};
type Place = HelpHit & {
  /** the words of its title */
  called: string[];
  /** those, and what else it is asked for by */
  name: string[];
  text: string[];
};

let places: Place[] | undefined;
/** Every place there is, read once, when the first question is asked. */
const everywhere = () =>
  (places ??= HELP.flatMap((t) => {
    const place = (at: string, title: string, also: string, line: string, text = line): Place => ({
      href: `${helpHref(t.id)}${at}`, title, on: t.label, line, called: wordsOf(title), name: wordsOf(`${title} ${also}`), text: wordsOf(`${t.label} ${text}`),
    });
    return [
      ...(t.sections ?? []).flatMap((s) => [
        place(`#${s.id}`, s.title, s.also, excerpt(parseMarkdown(s.body)), wordsIn(s)),
        ...(s.library ? LIBRARY[s.library].map((r) => place(`#${r.id}`, r.title, r.also, excerpt(parseMarkdown(r.line)))) : []),
      ]),
      ...(SYNTAX[t.syntax ?? ""] ?? []).map((r) =>
        place(`?show=${r.group?.toLowerCase()}`, r.what, `${r.group} markdown`, "")),
    ];
  }));

/** How many of the closest places are worth showing, where none is about all that was asked. */
const CLOSEST = 6;

/**
 * The places a question is about, those with its words in their title first. Where no
 * place has them all, the ones that have the most of them, and `close` says so.
 */
export function searchHelp(question: string): { hits: HelpHit[]; close: boolean } {
  const words = asks(question);
  const ranked = everywhere()
    .map((p) => {
      const named = words.filter((w) => holds(p.name, w)).length + words.filter((w) => holds(p.called, w)).length;
      return { p, named, has: words.filter((w) => holds(p.name, w) || holds(p.text, w)).length };
    })
    .filter((r) => r.has > 0)
    .sort((a, b) => b.has - a.has || b.named - a.named);
  const all = ranked.filter((r) => r.has === words.length);
  return { hits: (all.length ? all : ranked.slice(0, CLOSEST)).map((r) => r.p), close: !all.length };
}
