/**
 * Data integrity check for `data/*.json`, which the site is configured by, and
 * `backend/seed/*.json`, the sample content.
 *
 * Those files are the single source of truth, which only means anything if the
 * references between them hold: a problem's author is a handle in the people
 * register, its organisation is a slug in the directory, every problem has a
 * statement, every article points at problems that exist, and no fact is stored
 * twice under two names.
 *
 * Plain node, no dependencies: `npm run data:check`.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "data");
const load = (from, name) => JSON.parse(readFileSync(join(from, `${name}.json`), "utf8"));
const read = (name) => load(dir, name);
const seed = (name) => load(join(dir, "../../backend/seed"), name);

const people = seed("people").items;
const orgs = seed("orgs");
const problems = seed("problems");
const statements = seed("statements");
const posts = seed("posts");
const edu = seed("edu");
const profile = seed("profile");
const site = read("site");
const judge = read("judge");
const labs = read("labs");

const handles = new Set(people.map((p) => p.handle));
const slugs = new Set(orgs.items.map((o) => o.slug));
const codes = new Set(problems.map((p) => p.code));
const articles = new Set(edu.articles.map((a) => a.id));
const categories = new Set(edu.categories.map((c) => c.id));
const sections = new Set(edu.categories.flatMap((c) => c.sections.map((s) => s.id)));
const checkers = new Set(labs.checkers.map((c) => c.id));

const problems_ = [];
const fail = (where, text) => problems_.push(`${where}: ${text}`);

/** Every id a file hands out must be unique inside that file. */
const unique = (where, values) => {
  const seen = new Set();
  values.forEach((v) => {
    if (seen.has(v)) fail(where, `${v} is listed twice`);
    seen.add(v);
  });
};

unique("people", people.map((p) => p.handle));
unique("orgs", orgs.items.map((o) => o.slug));
unique("orgs", orgs.items.map((o) => o.code));
unique("problems", problems.map((p) => p.code));
unique("posts", posts.map((p) => p.code));
unique("edu", edu.articles.map((a) => a.id));

unique("labs", labs.tabs.map((t) => t.id));
unique("labs", labs.prose.map((m) => m.id));

/** The two the parsers know; a third would have nothing reading it. */
["markdown", "latex"].forEach((id) => {
  if (!labs.prose.some((m) => m.id === id)) fail("labs", `no ${id} in the prose modes`);
});

if (!(labs.files?.maxBytes > 0) || labs.files.maxBytes > labs.files.totalBytes)
  fail("labs", "a single file may be larger than a whole project");
if (!labs.files?.types?.length || !labs.files?.accept?.length)
  fail("labs", "files are allowed with no kinds listed");

/**
 * Every program the lab writes is a function to finish, so every kind of
 * program needs a frame and a contract in every language the judge runs — a
 * missing one leaves a setter with an empty editor and no signature.
 */
["checker", "validator", "generator"].forEach((kind) => {
  if (!labs.guides?.[kind]?.length) fail("labs", `no contract for the ${kind}`);
  judge.languages.forEach((l) => {
    const frame = labs.frames?.[kind]?.[l.id];
    if (!frame) fail("labs", `no ${kind} frame for ${l.id}`);
    else if (!frame.head?.trim()) fail("labs", `the ${kind} frame for ${l.id} opens nothing`);
  });
});

orgs.items.forEach((o) => {
  if (!orgs.kinds.includes(o.kind)) fail(`orgs/${o.slug}`, `unknown kind ${o.kind}`);
  if (!orgs.access.includes(o.access)) fail(`orgs/${o.slug}`, `unknown access ${o.access}`);
  o.admins.forEach((a) => {
    if (!handles.has(a)) fail(`orgs/${o.slug}`, `admin ${a} is not in people.json`);
  });
});

problems.forEach((p) => {
  const at = `problems/${p.code}`;
  if (!handles.has(p.author)) fail(at, `author ${p.author} is not in people.json`);
  if (p.org !== null && !slugs.has(p.org)) fail(at, `org ${p.org} is not in orgs.json`);
  if (!site.levels.includes(p.difficulty)) fail(at, `unknown difficulty ${p.difficulty}`);
  if (p.tags.length === 0) fail(at, "no tags");
  if (p.acceptance < 0 || p.acceptance > 100) fail(at, "acceptance is not a percentage");

  const s = statements[p.code];
  if (!s) return fail(at, "no statement in statements.json");
  if (s.code !== p.code) fail(`statements/${p.code}`, `carries the code ${s.code}`);
  if (!Array.isArray(s.origin) || s.origin.length === 0)
    fail(`statements/${p.code}`, "no origin");
  if (!checkers.has(s.checker?.kind)) fail(`statements/${p.code}`, "unknown checker");
  if (s.checker?.kind === "float" && !s.checker.eps)
    fail(`statements/${p.code}`, "a float checker with no tolerance");
  if (s.checker?.kind === "special" && !s.checker.note)
    fail(`statements/${p.code}`, "a special judge with nothing said about it");
  if (!Array.isArray(s.constraints) || s.constraints.length === 0)
    fail(`statements/${p.code}`, "no constraints");
  if (!Array.isArray(s.samples) || s.samples.length === 0)
    fail(`statements/${p.code}`, "no samples");
  s.samples.forEach((x) => {
    if (!x.input.trim() || !x.output.trim())
      fail(`statements/${p.code}`, `sample ${x.id} is missing a side`);
  });
  if (!(s.limits?.timeMs > 0) || !(s.limits?.memoryMb > 0))
    fail(`statements/${p.code}`, "limits are not both above zero");
});

Object.keys(statements).forEach((code) => {
  if (!codes.has(code)) fail(`statements/${code}`, "no problem carries this code");
});

/** A tally is two counts, never a stored score that could disagree with them. */
const tally = (at, x) => {
  if (!Number.isInteger(x.up) || !Number.isInteger(x.down) || x.up < 0 || x.down < 0)
    fail(at, "up and down are not both whole numbers");
  if ("score" in x) fail(at, "stores a score; it is derived from up and down");
};

/** Entries and comments carry a moment, not a day, so a page can say "3 hours ago". */
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

const moment = (at, iso) => {
  if (!MOMENT.test(iso) || Number.isNaN(Date.parse(iso))) fail(at, `date ${iso} is not a UTC timestamp`);
};

const walk = (list, at, parent) =>
  list.forEach((c, i) => {
    const here = `${at}/${i + 1}`;
    if (!handles.has(c.author)) fail(here, `author ${c.author} is not in people.json`);
    tally(here, c);
    moment(here, c.date);
    // a reply cannot be older than what it answers
    if (c.date < parent) fail(here, `dated ${c.date}, before ${parent} which it answers`);
    if (typeof c.body !== "string" || !c.body.trim()) fail(here, "says nothing");
    walk(c.replies ?? [], here, c.date);
  });

posts.forEach((p) => {
  if (!handles.has(p.author)) fail(`posts/${p.code}`, `author ${p.author} is not in people.json`);
  tally(`posts/${p.code}`, p);
  moment(`posts/${p.code}`, p.date);
  if (typeof p.body !== "string" || !p.body.trim()) fail(`posts/${p.code}`, "says nothing");
  walk(p.comments, `posts/${p.code}`, p.date);
});

unique("edu", edu.categories.map((c) => c.id));
unique("edu", edu.categories.flatMap((c) => c.sections.map((s) => s.id)));
unique("edu", edu.articles.map((a) => a.n));

edu.articles.forEach((a) => {
  const at = `edu/${a.id}`;
  if (!categories.has(a.category)) fail(at, `unknown category ${a.category}`);
  if (!sections.has(a.section)) fail(at, `unknown section ${a.section}`);
  if (!(a.n > 0)) fail(at, "no place in the curriculum");
  if (!(a.learners >= 0)) fail(at, "no learner count");
  if (!a.section.startsWith(a.category)) fail(at, "its section is in another category");
  a.needs.forEach((n) => {
    if (!articles.has(n)) fail(at, `needs ${n}, which is not an article`);
  });
  a.problems.forEach((c) => {
    if (!codes.has(c)) fail(at, `points at ${c}, which is not a problem`);
  });
});

profile.orgs.forEach((o) => {
  if (!slugs.has(o.org)) fail("profile", `org ${o.org} is not in orgs.json`);
});
profile.recent.forEach((r) => {
  if (!codes.has(r.code)) fail("profile", `submission on ${r.code}, which is not a problem`);
  if (!judge.verdicts[r.verdict]) fail("profile", `unknown verdict ${r.verdict}`);
});
if (!handles.has(profile.username)) fail("profile", "the account is not in people.json");

/* everyone but the account carries their own activity; the account's is in profile.json */
people.forEach((p) => {
  const at = `people/${p.handle}`;
  if (p.handle === profile.username) {
    if (p.orgs || p.recent) fail(at, "activity stored twice — it belongs in profile.json");
    return;
  }
  (p.orgs ?? []).forEach((o) => {
    if (!slugs.has(o.org)) fail(at, `org ${o.org} is not in orgs.json`);
  });
  (p.recent ?? []).forEach((r) => {
    if (!codes.has(r.code)) fail(at, `submission on ${r.code}, which is not a problem`);
    if (!judge.verdicts[r.verdict]) fail(at, `unknown verdict ${r.verdict}`);
  });
  if (p.lastVisit && p.lastVisit < p.joined) fail(at, "last visit is before joining");
});

const help = read("help");
const groups = new Set(help.groups.map((g) => g.id));
unique("help", help.topics.map((t) => t.id));
help.topics.forEach((t) => {
  if (!groups.has(t.group)) fail(`help/${t.id}`, `group ${t.group} is not listed`);
});

site.nav.forEach((n) => {
  if (!n.href.startsWith("/")) fail("site", `nav entry ${n.label} is not a path`);
});

if (problems_.length === 0) {
  console.log(
    `data ok — ${problems.length} problems, ${posts.length} entries, ` +
      `${edu.articles.length} articles, ${orgs.items.length} organisations, ` +
      `${people.length} people`,
  );
  process.exit(0);
}

console.error(`${problems_.length} problem${problems_.length === 1 ? "" : "s"} in the data:`);
problems_.forEach((p) => console.error(`  ${p}`));
process.exit(1);
