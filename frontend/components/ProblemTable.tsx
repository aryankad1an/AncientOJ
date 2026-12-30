"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ORG_NAMES, problemFacets, type Problem } from "@/lib/content";
import { ProblemRow } from "./ProblemRow";
import {
  BarButton,
  FeedEmpty,
  Field,
  FilterBar,
  PageHead,
  SearchField,
  Segmented,
  SelectField,
  SortHeader,
  Spot,
  SubBar,
  type Dir,
} from "./ui";
import { graph } from "@/lib/graphql/client";
import { useMe } from "@/lib/session";
import { useUrlState } from "@/lib/urlstate";

/** Org filter value for "belongs to no organisation", i.e. published in the open. */
const NO_ORG = "none";

/** Orgs filter by slug and read by name. `none` is a real choice, labelled and counted. */
const ORG_LABELS = { ...ORG_NAMES, [NO_ORG]: "no organisation" };

/** The problemset is what operators have approved. What waits for them is listed for its setters and for them. */
const SHOWS = ["approved", "waiting"] as const;
const waits = (p: Problem) => p.approved === false || !!p.waiting;

type Col = "code" | "title" | "author" | "solved" | "ac" | "added";

type Column = {
  id: Col;
  /** the word in the header */
  head: string;
  /** spoken name, where the header word is a shorthand */
  label?: string;
  align?: "right";
  /** a column of words opens A→Z; a column of numbers opens with the largest */
  words?: boolean;
  by: (a: Problem, b: Problem) => number;
};

/** The table as data: header order, names, alignment and comparator together, so they cannot drift. */
const COLUMNS: Column[] = [
  { id: "code", head: "code", words: true, by: (a, b) => a.code.localeCompare(b.code, "en", { numeric: true }) },
  { id: "title", head: "problem", label: "title", words: true, by: (a, b) => a.title.localeCompare(b.title) },
  { id: "author", head: "author", words: true, by: (a, b) => a.author.localeCompare(b.author) },
  { id: "solved", head: "solved", label: "solve count", align: "right", by: (a, b) => a.solved - b.solved },
  { id: "ac", head: "accepted", label: "acceptance rate", align: "right", by: (a, b) => a.acceptance - b.acceptance },
  { id: "added", head: "added", label: "date added", align: "right", by: (a, b) => a.added.localeCompare(b.added) },
];

const COLUMN = Object.fromEntries(COLUMNS.map((c) => [c.id, c])) as Record<Col, Column>;

/** The sort menu names a column the way its header does. */
const SORT_LABELS = Object.fromEntries(COLUMNS.map((c) => [c.id, c.head])) as Record<Col, string>;

/** Which problems the reader has solved, by code; one only tried is there as not solved. */
function useSolved() {
  const who = useMe()?.username;
  const { data } = useQuery({
    queryKey: ["my-problems", who],
    queryFn: () => graph("myProblems", {}),
    enabled: !!who,
    // back from solving one, the list says so
    staleTime: 0,
  });
  return useMemo(() => new Map((who && data ? data : []).map((p) => [p.code, p.solved])), [who, data]);
}

/** A title holds every word typed; a code is found however much of it is. */
const holds = (p: Problem, words: string[]) => {
  const said = `${p.title} ${p.code}`.toLowerCase();
  return words.every((w) => said.includes(w));
};

/** Some problems and nothing to sort them by, under the same column heads: the ones somebody set. */
export function ProblemList({ problems }: { problems: Problem[] }) {
  const solved = useSolved();
  return (
    <>
      <div className="ptab__head">
        {COLUMNS.map((c) => <span key={c.id} className="mono dim ptab__col" data-align={c.align}>{c.head}</span>)}
      </div>
      <div className="ptab">
        {problems.map((p) => <ProblemRow key={p.code} problem={p} showTags={false} solved={solved.get(p.code)} />)}
      </div>
    </>
  );
}

/** Filters and sort live in the URL, so a view is a link. */
export function ProblemTable({ problems }: { problems: Problem[] }) {
  const { get, set, setAll, clear } = useUrlState();
  const solved = useSolved();
  const query = get("q");
  const facets = useMemo(() => {
    const f = problemFacets(problems);
    const { "": open = "0", ...perOrg } = f.perOrg;
    return { ...f, orgCounts: { ...perOrg, [NO_ORG]: open } };
  }, [problems]);
  const org = facets.orgs.includes(get("org")) || (get("org") === NO_ORG && Number(facets.orgCounts[NO_ORG]))
    ? get("org") : "";
  const author = facets.authors.includes(get("author")) ? get("author") : "";
  const some = useMemo(() => problems.some(waits), [problems]);
  const review = some && get("show") === "waiting";
  const col = (Object.hasOwn(COLUMN, get("sort")) ? get("sort") : "code") as Col;
  const dir: Dir = (get("dir") || (COLUMN[col].words ? "asc" : "desc")) === "asc" ? "asc" : "desc";

  /** The same column reverses; a new one opens the way that column reads best. */
  const sort = (next: Col) => {
    const opens = COLUMN[next].words ? "asc" : "desc";
    const to = next === col ? (dir === "asc" ? "desc" : "asc") : opens;
    set({
      sort: next === "code" && to === "asc" ? null : next,
      dir: to === opens && next !== col ? null : to,
    });
  };

  const rows = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const out = problems.filter(
      (p) =>
        holds(p, words) &&
        (review ? waits(p) : p.approved !== false) &&
        (org === "" || (org === NO_ORG ? p.org === null : p.org === org)) &&
        (author === "" || p.author === author),
    );
    const by = COLUMN[col].by;
    return out.sort((a, b) => (dir === "asc" ? by(a, b) : by(b, a)));
  }, [problems, query, review, org, author, col, dir]);

  const narrowed = [org, author, review].filter(Boolean).length;

  return (
    <main className="shelf">
      <PageHead scene="squares" title="Problemset" />
      <SubBar>
        <FilterBar
          onReset={query || narrowed || get("sort") || get("dir") ? clear : undefined}
          fold
          active={narrowed}
          lead={
            <Spot name="problem-search">
              <SearchField
                value={query}
                onChange={(v) => setAll("q", v ? [v] : [], true)}
                label="Search by title or code"
                placeholder="Title or code"
              />
            </Spot>
          }
        >
          {some && (
            <Field label="Show">
              <Segmented
                options={SHOWS}
                spots={{ waiting: "show-waiting" }}
                value={review ? "waiting" : "approved"}
                onChange={(v) => set({ show: v === "waiting" ? v : null })}
              />
            </Field>
          )}
          <Field label="Org">
            <SelectField
              value={org}
              options={Number(facets.orgCounts[NO_ORG]) ? [NO_ORG, ...facets.orgs] : facets.orgs}
              onChange={(v) => set({ org: v || null })}
              noneLabel="any"
              labels={ORG_LABELS}
              meta={facets.orgCounts}
              searchLabel="find an org"
            />
          </Field>
          <Field label="Author">
            <Spot name="author-filter">
              <SelectField
                value={author}
                options={facets.authors}
                onChange={(v) => set({ author: v || null })}
                meta={facets.perAuthor}
                searchable
                searchLabel="find an author"
              />
            </Spot>
          </Field>
          {/* the column heads sort the table; where they are hidden, this does */}
          <div className="ptab__sort">
            <Field label="Sort">
              <SelectField
                value={col}
                options={COLUMNS.map((c) => c.id)}
                labels={SORT_LABELS}
                allowNone={false}
                onChange={(v) => v !== col && sort(v as Col)}
              />
            </Field>
            <BarButton
              onClick={() => sort(col)}
              title={dir === "asc" ? "ascending; press to reverse" : "descending; press to reverse"}
            >
              {dir === "asc" ? "↑ asc" : "↓ desc"}
            </BarButton>
          </div>
        </FilterBar>
        <div className="ptab__head">
          {COLUMNS.map((c) => (
            <SortHeader
              key={c.id}
              id={c.id}
              at={c.id === "solved" && "columns"}
              label={c.label ?? c.head}
              active={col}
              dir={dir}
              onSort={sort}
              align={c.align}
            >
              {c.head}
            </SortHeader>
          ))}
        </div>
      </SubBar>

      <div className="ptab">
        {rows.map((p) => (
          <ProblemRow key={p.code} problem={p} showTags={false} solved={solved.get(p.code)} toReview={review} />
        ))}

        {rows.length === 0 && (
          <FeedEmpty action={<BarButton onClick={clear}>clear filters</BarButton>}>
            No problems match those filters.
          </FeedEmpty>
        )}
      </div>
    </main>
  );
}
