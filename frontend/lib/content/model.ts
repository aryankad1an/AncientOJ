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

/** A list. `n` marks a numbered one; without it the items are bulleted. */
export type List = {
  k: "list";
  items: Span[][];
  n?: boolean;
  /** set a level in, with no item over it */
  in?: boolean;
  /** the lists inside an item, by the item's place in `items` */
  sub?: Record<number, List[]>;
};

export type Block =
  | { k: "p"; s: Span[] }
  /** `lvl` is the depth the source gave it: 2 for a section, 3 for the one under it */
  | { k: "h"; t: string; lvl?: number }
  /** `lang` is what its writer called the language, after the fence */
  | { k: "code"; t: string; lang?: string }
  | { k: "quote"; s: Span[] }
  | List
  /** A table. `align` is the source's, not guessed from the cells. */
  | { k: "table"; align: Align[]; head?: Span[][]; rows: Span[][][] }
  | { k: "art"; name: string; cap?: string }
  /** a formula on its own line, written as LaTeX */
  | { k: "math"; t: string }
  /** A picture. `src` is empty when nothing answered to `name`. */
  | { k: "img"; name: string; src: string; alt: string; cap?: string; w?: number; h?: number;
      /** `w` and `h` are the size its writer gave it, not the file's own */
      sized?: boolean };

/** Resolves the file name a statement writes to a picture, or null. */
export type Resolve = (name: string) => { src: string; w?: number; h?: number } | null;

/* ---------------------------------------------------------------- models */

/** This reader's vote: up, down, or none. */
export type Vote = 0 | 1 | -1;

/** How many people pushed each way, this reader among them. The score is derived, never stored. */
export type Tally = { up: number; down: number; vote: Vote };

/** What somebody wrote: Markdown, with the handles it mentions that belong to somebody. */
type Writing = {
  /** a moment, `2026-09-26T07:44:00Z`, so a page can say "3 hours ago" */
  date: string;
  edited: string | null;
  body: string;
  mentions: string[];
};

/** A deleted comment with replies keeps its place, with no author and nothing said. */
export type Comment = Tally &
  Writing & {
    id: string;
    /** the id of what it answers */
    parent: string | null;
    author: string | null;
    deleted: boolean;
    replies: Comment[];
  };

export type Post = Tally &
  Writing & {
    /** stable public id, e.g. AOJ-B001 */
    code: string;
    title: string;
    author: string;
    /** on the home page */
    featured: boolean;
    /** at the top of the home page; only one featured is */
    pinned: boolean;
    /** how many are in the thread, which is fetched when it is opened */
    comments: number;
  };

/** An entry as a list has it: its opening words, with the rest fetched when it is opened. */
export type PostHead = Omit<Post, "body"> & { excerpt: string };

export type PostPage<T = Post> = {
  items: T[];
  page: number;
  pages: number;
  total: number;
  /** everybody with an entry, whatever the page was filtered to */
  authors: { handle: string; count: number }[];
};

export type Difficulty =
  | "trivial"
  | "easy"
  | "medium"
  | "hard"
  | "expert"
  | "insane";

/** How hard a problem is, or that nobody has said yet. */
export type Level = Difficulty | "unrated";

/** A problem the reader has had judged: solved, or tried and not solved yet. */
export type ProblemState = { code: string; solved: boolean };

/** An entry that links to a problem, as the problem's page lists it. */
export type PostLink = { code: string; title: string; author: string; date: string };

export type Problem = {
  code: string;
  title: string;
  difficulty: Level;
  tags: string[];
  /** a handle in `data/people.json` — never a display name */
  author: string;
  /** further handles, credited beside the author */
  coauthors?: string[];
  /** an organisation slug, or null for the open archive */
  org: string | null;
  added: string;
  solved: number;
  acceptance: number;
  /** false while what is shown waits for an operator to look it over */
  approved?: boolean;
  /** a newer version waits beside the approved one: said only to its setters and to operators */
  waiting?: boolean;
  /** unpublished by its setter: its page stays, out of the list and not judged */
  withdrawn?: boolean;
};

/** Sample input/output shown on the problem page and run against by "run". */
export type Sample = {
  id: string;
  input: string;
  output: string;
  note?: string | null;
};

/** How a submitted answer is compared with the expected one. */
export type Checker =
  | { kind: "ints" }
  | { kind: "yesno" }
  | { kind: "exact" }
  | { kind: "tokens" }
  | { kind: "float"; eps: string }
  | { kind: "special" };

/**
 * Everything the list row does not carry. Its own file because a real API serves
 * it separately with the `problems` and `problem` queries.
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
  samples: Sample[];
  notes?: Block[] | null;
};

/** A problem with its statement attached, i.e. what the problem page needs. */
export type FullProblem = Problem & ProblemStatement & {
  edition: number;
  /** whether the judge can judge it: the API says, since only it knows how a Labs problem is checked */
  judgeable?: boolean;
};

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
  /** library names that are not called: types, modules and streams */
  builtins: string[];
  /** library functions */
  functions: string[];
  snippets: Snippet[];
};

/** `RUN` is a submission that is saved and has no verdict yet. */
export type VerdictCode = "AC" | "WA" | "TLE" | "MLE" | "RE" | "CE" | "EX" | "RJ" | "RUN";

export type Profile = {
  username: string;
  firstName: string;
  lastName: string;
  joined: string;
  /** last time this account was seen, shown the way Codeforces shows it */
  lastVisit: string;
  /** address of an uploaded picture, or null for the initials mark */
  avatar: string | null;
  bio: string;
  /** may put entries on the home page and pin them there; only ever said about yourself */
  operator?: boolean;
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
