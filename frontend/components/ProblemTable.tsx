"use client";

import { useMemo } from "react";
import { NO_ORG, PROBLEM_SEARCH_LIMIT, problemSearchTooLong, type Problem, type ProblemPage } from "@/lib/content";
import { ProblemRow } from "./ProblemRow";
import {
  BarButton,
  FeedEmpty,
  Field,
  FilterBar,
  PageHead,
  Pagination,
  SearchField,
  Segmented,
  SelectField,
  SortHeader,
  Spot,
  SubBar,
  type Dir,
} from "./ui";
import { useProblemHistory } from "@/lib/problemHistory";
import { graph } from "@/lib/graphql/client";
import { useMe } from "@/lib/session";
import { useUrlState } from "@/lib/urlstate";

/** Orgs filter by slug and read by name. None of them is a real choice, labelled and counted. */
const ORG_LABELS = { [NO_ORG]: "no organisation" };

/** The problemset is what operators have approved. What waits for them is listed for its setters and for them. */
const searchFacet = (kind: "author" | "org") => async (q: string) =>
  (await graph("problemFacets", { kind, q })).map(({ name, count }) => ({
    value: name, label: kind === "org" ? ORG_LABELS[name as keyof typeof ORG_LABELS] ?? name : name, meta: String(count),
  }));
const searchOrg = searchFacet("org");
const searchAuthor = searchFacet("author");

const SHOWS = ["approved", "waiting"] as const;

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
};

/** The table as data: header order, names and alignment together, so they cannot drift. */
const COLUMNS: Column[] = [
  { id: "code", head: "code", words: true },
  { id: "title", head: "problem", label: "title", words: true },
  { id: "author", head: "author", words: true },
  { id: "solved", head: "solved", label: "solve count", align: "right" },
  { id: "ac", head: "accepted", label: "acceptance rate", align: "right" },
  { id: "added", head: "added", label: "date added", align: "right" },
];

const COLUMN = Object.fromEntries(COLUMNS.map((c) => [c.id, c])) as Record<Col, Column>;

/** The way a column reads best, which it opens in. */
const opensIn = (col: Col): Dir => (COLUMN[col].words ? "asc" : "desc");

/** The sort menu names a column the way its header does. */
const SORT_LABELS = Object.fromEntries(COLUMNS.map((c) => [c.id, c.head])) as Record<Col, string>;

/** Which problems the reader has solved, by code; one only tried is there as not solved. */
function useSolved(problems: Problem[]) {
  const who = useMe()?.username;
  const { data } = useProblemHistory(who, problems.map(p => p.code));
  return useMemo(() => new Map((who && data ? data : []).map((p) => [p.code, p.solved])), [who, data]);
}

/** Some problems and nothing to sort them by, under the same column heads: the ones somebody set. */
export function ProblemList({ problems }: { problems: Problem[] }) {
  const solved = useSolved(problems);
  return (
    <>
      <div className="ptab__head">
        {COLUMNS.map((c) => <span key={c.id} className="mono dim ptab__col" data-align={c.align}>{c.head}</span>)}
      </div>
      <div className="ptab">
        {problems.map((p) => <ProblemRow key={p.code} problem={p} solved={solved.get(p.code)} />)}
      </div>
    </>
  );
}

const counts = (rows: { name?: string; handle?: string; count: number }[], key: "name" | "handle") =>
  Object.fromEntries(rows.map((row) => [row[key]!, String(row.count)]));

/** Filters, sort and page live in the URL, so a view is a link. The server answers for them. */
export function ProblemTable({ problems }: { problems: ProblemPage }) {
  const { get, set, clear } = useUrlState();
  const solved = useSolved(problems.items);
  const query = get("q");
  const tooLong = problemSearchTooLong(query);
  const names = problems.orgs.map((o) => o.name);
  const orgs = names.includes(NO_ORG) ? [NO_ORG, ...names.filter((name) => name !== NO_ORG)] : names;
  const org = orgs.includes(get("org")) ? get("org") : "";
  const authors = problems.authors.map((a) => a.handle);
  const author = authors.includes(get("author")) ? get("author") : "";
  const review = problems.waiting && get("show") === "waiting";
  const col = (Object.hasOwn(COLUMN, get("sort")) ? get("sort") : "code") as Col;
  const askedDir = get("dir");
  const dir: Dir = askedDir === "asc" || askedDir === "desc" ? askedDir : opensIn(col);

  /** A different list: from its first page. */
  const show = (patch: Record<string, string | null>) => set({ page: null, ...patch });

  /** The same column reverses; a new one opens the way that column reads best. */
  const sort = (next: Col) => {
    const to = next !== col ? opensIn(next) : dir === "asc" ? "desc" : "asc";
    show({
      sort: next === "code" && to === "asc" ? null : next,
      dir: next === col ? to : null,
    });
  };

  const narrowed = [org, author, review].filter(Boolean).length;
  const rows = problems.items;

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
                onChange={(v) => show({ q: v || null })}
                label="Search by title or code"
                placeholder="Title or code"
                invalid={tooLong}
                describedBy={tooLong ? "problem-search-error" : undefined}
              />
            </Spot>
          }
        >
          {problems.waiting && (
            <Field label="Show">
              <Segmented
                options={SHOWS}
                spots={{ waiting: "show-waiting" }}
                value={review ? "waiting" : "approved"}
                onChange={(v) => show({ show: v === "waiting" ? v : null })}
              />
            </Field>
          )}
          <Field label="Org">
            <SelectField
              value={org}
              options={orgs}
              onChange={(v) => show({ org: v || null })}
              noneLabel="any"
              labels={ORG_LABELS}
              meta={counts(problems.orgs, "name")}
              searchLabel="find an org"
              searchOptions={orgs.length >= 50 ? searchOrg : undefined}
            />
          </Field>
          <Field label="Author">
            <Spot name="author-filter">
              <SelectField
                value={author}
                options={authors}
                onChange={(v) => show({ author: v || null })}
                meta={counts(problems.authors, "handle")}
                searchable
                searchLabel="find an author"
                searchOptions={authors.length >= 50 ? searchAuthor : undefined}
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
        {!tooLong && rows.map((p) => (
          <ProblemRow key={p.code} problem={p} solved={solved.get(p.code)} toReview={review} />
        ))}

        {tooLong ? (
          <FeedEmpty action={<BarButton onClick={() => show({ q: null })}>clear search</BarButton>}>
            <span id="problem-search-error" role="alert">Search must be {PROBLEM_SEARCH_LIMIT} characters or fewer.</span>
          </FeedEmpty>
        ) : problems.total === 0 && (
          <FeedEmpty action={<BarButton onClick={clear}>clear filters</BarButton>}>
            No problems match those filters.
          </FeedEmpty>
        )}
      </div>
      {!tooLong && <Pagination
        page={problems.page}
        pages={problems.pages}
        onPage={(p) => set({ page: p === 1 ? null : String(p) })}
      />}
    </main>
  );
}
