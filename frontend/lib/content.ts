/** Typed access to `data/*.json`. Swap those for API calls later and nothing else moves. */
import postsJson from "@/data/posts.json";
import judgeJson from "@/data/judge.json";
import problemsJson from "@/data/problems.json";
import statementsJson from "@/data/statements.json";
import profileJson from "@/data/profile.json";
import siteJson from "@/data/site.json";
import eduJson from "@/data/edu.json";
import orgsJson from "@/data/orgs.json";
import peopleJson from "@/data/people.json";

/* ------------------------------------------------------------- rich text */

export type Span = {
  t: string;
  /** bold */ b?: boolean;
  /** italic */ i?: boolean;
  /** inline code */ c?: boolean;
  /** highlighted in the accent colour */ hl?: boolean;
  /** maths: `t` is the LaTeX source, and the page sets it */ x?: boolean;
  /** @mention of another user */ m?: string;
  /** a link: `t` is the text, `a` where it goes */ a?: string;
};

/** How a table's column is set — the only thing a column spec ever says. */
export type Align = "l" | "c" | "r";

export type Block =
  | { k: "p"; s: Span[] }
  /** `lvl` is the depth the source gave it: 2 for a section, 3 for the one under it */
  | { k: "h"; t: string; lvl?: number }
  | { k: "code"; t: string }
  | { k: "quote"; s: Span[] }
  /** `n` marks a numbered list; without it the items are bulleted */
  | { k: "list"; items: Span[][]; n?: boolean }
  /** A table. `align` is the source's, not guessed from the cells. */
  | { k: "table"; align: Align[]; head?: Span[][]; rows: Span[][][] }
  | { k: "art"; name: string; cap?: string }
  /** a formula on its own line, written as LaTeX */
  | { k: "math"; t: string }
  /** A picture. `src` is empty when nothing answered to `name`. */
  | { k: "img"; name: string; src: string; alt: string; cap?: string; w?: number; h?: number };

/** Resolves the file name a statement writes to a picture, or null. */
export type Resolve = (name: string) => { src: string; w?: number; h?: number } | null;

/* ---------------------------------------------------------------- models */

/** How many people pushed each way. The score is derived from these, never stored. */
export type Tally = { up: number; down: number };

export type Comment = Tally & {
  id: string;
  author: string;
  /** a moment, `2026-09-26T08:40:00Z`; after whatever it answers */
  date: string;
  /** Markdown, parsed — a comment can hold a list or a code block like an entry can */
  body: Block[];
  replies: Comment[];
};

export type Post = Tally & {
  /** stable public id, e.g. AOJ-B001 */
  code: string;
  slug: string;
  title: string;
  author: string;
  /** a moment, `2026-09-26T07:44:00Z`, so a new entry can say "3 hours ago" */
  date: string;
  minutes: number;
  /** ranking only, never rendered */
  views: number;
  featured: boolean;
  excerpt: string;
  content: Block[];
  comments: Comment[];
};

export type Difficulty =
  | "trivial"
  | "easy"
  | "medium"
  | "hard"
  | "expert"
  | "insane";

export type Problem = {
  code: string;
  title: string;
  difficulty: Difficulty;
  tags: string[];
  /** a handle in `data/people.json` — never a display name */
  author: string;
  /** further handles, credited beside the author */
  coauthors?: string[];
  /** an organisation slug in `data/orgs.json`, or null for the open archive */
  org: string | null;
  added: string;
  solved: number;
  acceptance: number;
};

/** Sample input/output shown on the problem page and run against by "run". */
export type Sample = {
  id: string;
  input: string;
  output: string;
  note?: string;
};

/** How a submitted answer is compared with the expected one. */
export type Checker =
  | { kind: "exact" }
  | { kind: "tokens" }
  | { kind: "float"; eps: string }
  | { kind: "special"; note: string };

/**
 * Everything the list row does not carry. Its own file because a real API serves
 * it separately: `GET /problems` and `GET /problems/{code}`.
 */
export type ProblemStatement = {
  code: string;
  /** where the problem comes from — a paper, a book, a contest, a person */
  origin: Span[];
  limits: { timeMs: number; memoryMb: number };
  checker: Checker;
  statement: Block[];
  input: Block[];
  output: Block[];
  /** one line each, rendered as mono — they are notation, not prose */
  constraints: string[];
  samples: Sample[];
  notes?: Block[];
};

/** A problem with its statement attached, i.e. what the problem page needs. */
export type FullProblem = Problem & ProblemStatement;

export type Snippet = { trigger: string; label: string; body: string };

/** One entry of the language menu. Drives the editor, not just the dropdown. */
export type Language = {
  id: string;
  label: string;
  extensions: string[];
  lineComment: string;
  indent: string;
  template: string;
  keywords: string[];
  types: string[];
  builtins: string[];
  snippets: Snippet[];
};

export type VerdictCode = "AC" | "WA" | "TLE" | "MLE" | "RE" | "CE" | "EX" | "RUN";

type Judge = {
  defaultLanguage: string;
  maxSourceBytes: number;
  languages: Language[];
  verdicts: Record<VerdictCode, string>;
};

export type Profile = {
  username: string;
  firstName: string;
  lastName: string;
  joined: string;
  /** last time this account was seen, shown the way Codeforces shows it */
  lastVisit: string;
  /** data URL of an uploaded picture, or null for the initials mark */
  avatar: string | null;
  bio: string;
  /** organisation slugs, so the directory stays the one place a name is written */
  orgs: { org: string; since: string }[];
  /** the title is not stored here — it is resolved from the problem */
  recent: { date: string; code: string; verdict: VerdictCode; ms: number }[];
};

type Site = {
  name: string;
  description: string;
  licence: string;
  repo: string;
  nav: { href: string; label: string }[];
  levels: readonly Difficulty[];
  home: { featuredLabel: string; perPage: number };
};

/**
 * Anyone on the site. The account's own activity lives in `profile.json`, so
 * the three activity fields are absent on that one entry and present on the rest.
 */
export type Person = {
  handle: string;
  name: string;
  joined: string;
  blurb: string;
  lastVisit?: string;
  orgs?: Profile["orgs"];
  recent?: Profile["recent"];
};

/* ------------------------------------------------------------------ data */

export const SITE = siteJson as Site;

/** Difficulty tiers, easiest to hardest. The order here is the order everywhere. */
export const LEVELS = SITE.levels;

export const NAV = SITE.nav;

/** The one register of who exists. Every `author` field is a handle in here. */
export const PEOPLE = (peopleJson as { items: Person[] }).items;

export const personByHandle = (handle: string) =>
  PEOPLE.find((p) => p.handle === handle) ?? null;

/** The full name behind a handle, or the handle itself if nobody claims it. */
export const personName = (handle: string) => personByHandle(handle)?.name ?? handle;

export const profileHref = (handle: string) => `/profile/${encodeURIComponent(handle)}`;

/**
 * Anyone's profile, in the account's own shape so one page renders both. The
 * account answers from `profile.json`; everyone else is assembled from the
 * register. Null for a handle nobody holds, so the route can 404.
 */
export function profileOf(handle: string): Profile | null {
  if (handle === PROFILE.username) return PROFILE;
  const p = personByHandle(handle);
  if (!p) return null;
  const [firstName, ...rest] = p.name.split(" ");
  return {
    username: p.handle,
    firstName,
    lastName: rest.join(" "),
    joined: p.joined,
    lastVisit: p.lastVisit ?? p.joined,
    avatar: null,
    bio: p.blurb,
    orgs: p.orgs ?? [],
    recent: p.recent ?? [],
  };
}

/** Two letters for the picture a profile has not uploaded. */
export const initialsOf = (p: Pick<Profile, "firstName" | "lastName" | "username">) =>
  (`${p.firstName[0] ?? ""}${p.lastName[0] ?? ""}` || p.username.slice(0, 2)).toUpperCase();

export const POSTS = postsJson as Post[];
export const PROBLEMS = problemsJson as Problem[];
export const PROFILE = profileJson as Profile;

export const STATEMENTS = statementsJson as Record<string, ProblemStatement>;

export const JUDGE = judgeJson as Judge;

export const LANGUAGES = JUDGE.languages;

/** Everything flagged for the front page, newest first. */
export const FEATURED = POSTS.filter((p) => p.featured).sort((a, b) =>
  b.date.localeCompare(a.date),
);

/** Organisation slugs that have published at least one problem. */
export const ORGS = Array.from(
  new Set(PROBLEMS.map((p) => p.org).filter((o): o is string => Boolean(o))),
);

/** Who to offer in a filter — only authors the list can actually filter down to. */
export const POST_AUTHORS = Array.from(new Set(POSTS.map((p) => p.author))).sort();

export const PROBLEM_AUTHORS = Array.from(new Set(PROBLEMS.map((p) => p.author))).sort();

export const ALL_TAGS = Array.from(new Set(PROBLEMS.flatMap((p) => p.tags))).sort();

/* ---------------------------------------------------------------- helper */

/** A stored date, `2026-09-02`, or a moment, `2026-09-02T14:30:00Z`, as a Date. */
const when = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);

export const fmt = (iso: string) =>
  when(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** URL segment for a problem: `AOJ-P001` → `p001`. One function both ways. */
export const problemSlug = (code: string) =>
  code.replace(/^AOJ-/, "").toLowerCase();

export const problemHref = (code: string) => `/problemset/${problemSlug(code)}`;

/** The problem page's only lookup. Returns null so the route can 404 cleanly. */
export function findProblem(slug: string): FullProblem | null {
  const wanted = slug.toLowerCase();
  const problem = PROBLEMS.find((p) => problemSlug(p.code) === wanted);
  if (!problem) return null;
  const statement = STATEMENTS[problem.code];
  if (!statement) return null;
  return { ...problem, ...statement };
}

export const languageById = (id: string) =>
  LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];

/** Pick a language from a dropped file's name; falls back to the default. */
export function languageForFile(filename: string): Language {
  const dot = filename.lastIndexOf(".");
  const ext = dot === -1 ? "" : filename.slice(dot).toLowerCase();
  return LANGUAGES.find((l) => l.extensions.includes(ext)) ?? languageById(JUDGE.defaultLanguage);
}

export const verdictLabel = (v: VerdictCode) => JUDGE.verdicts[v] ?? v;

/** `1500` → `1.5 s`, `800` → `800 ms`. Used for limits and for timings. */
export const ms = (n: number) => (n >= 1000 ? `${n / 1000} s` : `${n} ms`);

/* --------------------------------------------------------------- authoring */

/** Up less down: what "top" sorts by, since it is the number a reader can see. */
export const net = (t: Tally) => t.up - t.down;

/** Every comment in a thread, replies included. */
export const countComments = (list: Comment[]): number =>
  list.reduce((n, c) => n + 1 + countComments(c.replies), 0);

/** Tags typed as a comma separated line, cleaned up. */
export const parseTags = (input: string) =>
  Array.from(
    new Set(
      input
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  );

/* ------------------------------------------------------------------ people */

export const postsBy = (author: string) =>
  POSTS.filter((p) => p.author === author).sort((a, b) => b.date.localeCompare(a.date));

export const problemsBy = (author: string) =>
  PROBLEMS.filter((p) => p.author === author);

/** Counts for the note beside a name in a menu, as strings the menu can show. */
const countBy = <T,>(items: T[], key: (item: T) => string): Record<string, string> =>
  items.reduce<Record<string, string>>((acc, item) => {
    const k = key(item);
    acc[k] = String(Number(acc[k] ?? 0) + 1);
    return acc;
  }, {});

export const POSTS_PER_AUTHOR = countBy(POSTS, (p) => p.author);

export const PROBLEMS_PER_AUTHOR = countBy(PROBLEMS, (p) => p.author);

export const PROBLEMS_PER_ORG = countBy(
  PROBLEMS.filter((p) => p.org !== null),
  (p) => p.org as string,
);

/** A submission as the profile shows it. The title is resolved, not stored. */
export const submissions = (profile: Profile) =>
  profile.recent.map((r) => ({ ...r, title: problemByCode(r.code)?.title ?? r.code }));

/**
 * How long ago, as a reader says it. A moment reads "just now", "12 minutes
 * ago", "3 hours ago"; past a day, or for a plain date, it is "today",
 * "yesterday", "4 days ago", and after a month the date itself.
 */
export function ago(iso: string, now = new Date()) {
  const then = when(iso);
  if (iso.length > 10) {
    const minutes = Math.floor((now.getTime() - then.getTime()) / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours === 1 ? "an hour ago" : `${hours} hours ago`;
  }
  const days = Math.floor(
    (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      Date.UTC(then.getUTCFullYear(), then.getUTCMonth(), then.getUTCDate())) /
      86400000,
  );
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return fmt(iso);
}

/* ==================================================================== orgs */

export type OrgKind = "university" | "club" | "company" | "community";

/** How a stranger gets in: straight through, by asking, or by holding a code. */
export type OrgAccess = "open" | "request" | "invite";

export type Org = {
  slug: string;
  name: string;
  kind: OrgKind;
  access: OrgAccess;
  blurb: string;
  region: string;
  founded: string;
  members: number;
  admins: string[];
  /** the invite code, which only an admin would really see */
  code: string;
};

type OrgFile = {
  kinds: readonly OrgKind[];
  access: readonly OrgAccess[];
  items: Org[];
};

const orgFile = orgsJson as OrgFile;

export const ORGANISATIONS = orgFile.items;
export const ORG_KINDS = orgFile.kinds;
export const ORG_ACCESS = orgFile.access;

export const orgHref = (slug: string) => `/orgs/${slug}`;

export const findOrg = (slug: string) =>
  ORGANISATIONS.find((o) => o.slug === slug) ?? null;

/** Problems published under an organisation, by its slug. */
export const problemsInOrg = (slug: string) => PROBLEMS.filter((p) => p.org === slug);

/** The display name behind an org slug. The only place `orgs.json` is read for a name. */
export const orgName = (slug: string) => findOrg(slug)?.name ?? slug;

/** `slug -> name` for menus that show organisations by name but filter by slug. */
export const ORG_NAMES: Record<string, string> = Object.fromEntries(
  ORGANISATIONS.map((o) => [o.slug, o.name]),
);

/** A code identifies one organisation, case and spacing ignored. */
export const orgByCode = (code: string) => {
  const wanted = code.trim().replace(/\s+/g, "").toUpperCase();
  if (wanted === "") return null;
  return ORGANISATIONS.find((o) => o.code.toUpperCase() === wanted) ?? null;
};

/** `Sundial School` -> `sundial-school`, so a new org gets the same shaped slug. */
export const slugify = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/* ===================================================================== edu */

/** The curriculum, in the order somebody learns it. */
export type EduSection = { id: string; name: string; note?: string };

export type EduCategory = {
  id: string;
  name: string;
  note?: string;
  sections: EduSection[];
};

export type EduArticle = {
  /** `33-binary-search`: the curriculum number, then the title */
  id: string;
  /** its place in the list, 1..576 */
  n: number;
  title: string;
  category: string;
  section: string;
  /** how many people have worked through it */
  learners: number;
  /** ids of entries worth reading first */
  needs: string[];
  /** problem codes that exercise this */
  problems: string[];
  /** the archive's notes, where somebody has written them */
  body?: Block[];
};

type EduFile = {
  frequency: readonly string[];
  /** the two learner counts that separate the three bands */
  bands: readonly number[];
  categories: EduCategory[];
  articles: EduArticle[];
};

const eduFile = eduJson as EduFile;

export const EDU_FREQUENCY = eduFile.frequency;
export const CATEGORIES = eduFile.categories;
export const ARTICLES = eduFile.articles;

export const SECTIONS = CATEGORIES.flatMap((c) => c.sections);

export const eduHref = (id: string) => `/edu/${id}`;

export const findArticle = (id: string) => ARTICLES.find((a) => a.id === id) ?? null;

export const categoryById = (id: string) => CATEGORIES.find((c) => c.id === id) ?? null;

export const sectionById = (id: string) => SECTIONS.find((s) => s.id === id) ?? null;

export const articlesInCategory = (id: string) => ARTICLES.filter((a) => a.category === id);

export const articlesInSection = (id: string) => ARTICLES.filter((a) => a.section === id);

export const ARTICLES_PER_CATEGORY = countBy(ARTICLES, (a) => a.category);

/** How widely an entry is studied, on the three bands the data supports. */
export const learnerTier = (learners: number) =>
  learners >= eduFile.bands[0] ? 1 : learners >= eduFile.bands[1] ? 2 : 3;

export const tierName = (scale: readonly string[], level: number) =>
  scale[level - 1] ?? String(level);

/** Entries the archive has written notes for, which is a small minority. */
export const WRITTEN = ARTICLES.filter((a) => a.body && a.body.length > 0).length;

/** "Leads to" is the reverse of "needs", derived so the two cannot disagree. */
export const LEADS_TO: Record<string, string[]> = ARTICLES.reduce<Record<string, string[]>>(
  (acc, a) => {
    a.needs.forEach((n) => {
      (acc[n] ??= []).push(a.id);
    });
    return acc;
  },
  {},
);

/** Entries that share a section, minus the one being read. */
export const siblingArticles = (a: EduArticle) =>
  articlesInSection(a.section).filter((x) => x.id !== a.id);

export const problemByCode = (code: string) => PROBLEMS.find((p) => p.code === code) ?? null;
