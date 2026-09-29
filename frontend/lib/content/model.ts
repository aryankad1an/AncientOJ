/** The shapes of everything the site reads and writes. Types only; no data is loaded here. */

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
