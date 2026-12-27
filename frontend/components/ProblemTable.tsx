"use client";

import { useMemo } from "react";
import { ORG_NAMES, problemFacets, type Problem } from "@/lib/content";
import { ProblemRow } from "./ProblemRow";
import {
  BarButton,
  BarLink,
  FeedEmpty,
  Field,
  FilterBar,
  Segmented,
  SelectField,
  SortHeader,
  Spot,
  spot,
  type Dir,
} from "./ui";
import { useUrlState } from "@/lib/urlstate";

/** Org filter value for "belongs to no organisation", i.e. published in the open. */
const NO_ORG = "none";

/** Orgs filter by slug and read by name. `none` is a real choice, labelled and counted. */
const ORG_LABELS = { ...ORG_NAMES, [NO_ORG]: "no organisation" };

/** By default the problemset is what operators have approved; the rest is a click away. */
const SHOWS = ["approved", "all"] as const;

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

/** Filters and sort live in the URL, so a view is a link. */
export function ProblemTable({ problems }: { problems: Problem[] }) {
  const { get, set, clear } = useUrlState();
  const facets = useMemo(() => {
    const f = problemFacets(problems);
    const { "": open = "0", ...perOrg } = f.perOrg;
    return { ...f, orgCounts: { ...perOrg, [NO_ORG]: open } };
  }, [problems]);
  const org = facets.orgs.includes(get("org")) || (get("org") === NO_ORG && Number(facets.orgCounts[NO_ORG]))
    ? get("org") : "";
  const author = facets.authors.includes(get("author")) ? get("author") : "";
  const every = get("show") === "all";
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
    const out = problems.filter(
      (p) =>
        (every || p.approved !== false) &&
        (org === "" || (org === NO_ORG ? p.org === null : p.org === org)) &&
        (author === "" || p.author === author),
    );
    const by = COLUMN[col].by;
    return out.sort((a, b) => (dir === "asc" ? by(a, b) : by(b, a)));
  }, [problems, every, org, author, col, dir]);

  return (
    <>
      <FilterBar
        onReset={clear}
        end={<Spot name="new-problem"><BarLink href="/labs">new problem</BarLink></Spot>}
        fold
        active={[org, author, every].filter(Boolean).length}
      >
        <Field label="Show">
          <Spot name={!every && "show-all"}>
            <Segmented
              options={SHOWS}
              value={every ? "all" : "approved"}
              onChange={(v) => set({ show: v === "all" ? "all" : null })}
            />
          </Spot>
        </Field>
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

      <div className="ptab">
        <div className="ptab__head" {...spot("columns")}>
          {COLUMNS.map((c) => (
            <SortHeader
              key={c.id}
              id={c.id}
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

        {rows.map((p) => (
          <ProblemRow key={p.code} problem={p} showTags={false} />
        ))}

        {rows.length === 0 && (
          <FeedEmpty action={<BarButton onClick={clear}>clear filters</BarButton>}>
            No problems match those filters.
          </FeedEmpty>
        )}
      </div>
    </>
  );
}
