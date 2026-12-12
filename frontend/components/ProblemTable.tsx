// TBD in other phases: Problemset. No page uses this yet; it is kept for when the section is built.
"use client";

import { useMemo } from "react";
import {
  ALL_TAGS,
  LEVELS,
  ORGS,
  ORG_NAMES,
  PROBLEMS,
  PROBLEMS_PER_AUTHOR,
  PROBLEMS_PER_ORG,
  PROBLEM_AUTHORS,
  type Problem,
} from "@/lib/content";
import { ProblemRow } from "./ProblemRow";
import {
  BarButton,
  BarLink,
  FeedEmpty,
  Field,
  FilterBar,
  SelectField,
  SortHeader,
  TagPicker,
  ToggleChip,
  useTagFilter,
  type Dir,
} from "./ui";
import { useUrlState } from "@/lib/urlstate";

const RANK = Object.fromEntries(LEVELS.map((l, i) => [l, i])) as Record<string, number>;

/** Org filter value for "belongs to no organisation", i.e. published in the open. */
const NO_ORG = "none";

/** Orgs filter by slug and read by name. `none` is a real choice, labelled and counted. */
const ORG_LABELS = { ...ORG_NAMES, [NO_ORG]: "no organisation" };
const ORG_COUNTS = {
  ...PROBLEMS_PER_ORG,
  [NO_ORG]: String(PROBLEMS.filter((p) => p.org === null).length),
};

type Col = "code" | "level" | "title" | "author" | "solved" | "ac" | "added";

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
  { id: "code", head: "code", words: true, by: (a, b) => a.code.localeCompare(b.code) },
  { id: "level", head: "difficulty", by: (a, b) => RANK[a.difficulty] - RANK[b.difficulty] },
  { id: "title", head: "problem", label: "title", words: true, by: (a, b) => a.title.localeCompare(b.title) },
  { id: "author", head: "author", words: true, by: (a, b) => a.author.localeCompare(b.author) },
  { id: "solved", head: "solved", label: "solve count", align: "right", by: (a, b) => a.solved - b.solved },
  { id: "ac", head: "accepted", label: "acceptance rate", align: "right", by: (a, b) => a.acceptance - b.acceptance },
  { id: "added", head: "added", label: "date added", align: "right", by: (a, b) => a.added.localeCompare(b.added) },
];

const COLUMN = Object.fromEntries(COLUMNS.map((c) => [c.id, c])) as Record<Col, Column>;

/** The sort menu names a column the way its header does. */
const SORT_LABELS = Object.fromEntries(COLUMNS.map((c) => [c.id, c.head])) as Record<Col, string>;

/** Filters, sort and the column switches live in the URL, so a view is a link. */
export function ProblemTable() {
  const { get, set, clear } = useUrlState();
  const tf = useTagFilter("tag");

  const diff = get("level");
  const org = get("org");
  const author = get("author");
  const hidden = get("hide").split(",").filter(Boolean);
  const showLevel = !hidden.includes("level");
  const showTags = !hidden.includes("tags");
  const col = (COLUMN[get("sort") as Col] ? get("sort") : "code") as Col;
  const dir: Dir = (get("dir") || (COLUMN[col].words ? "asc" : "desc")) === "asc" ? "asc" : "desc";

  const hide = (what: string, on: boolean) => {
    const next = on ? hidden.filter((h) => h !== what) : [...hidden, what];
    set({ hide: next.join(",") || null });
  };

  /** The same column reverses; a new one opens the way that column reads best. */
  const sort = (next: Col) => {
    const opens = COLUMN[next].words ? "asc" : "desc";
    const to = next === col ? (dir === "asc" ? "desc" : "asc") : opens;
    set({
      sort: next === "code" && to === "asc" ? null : next,
      dir: to === opens && next !== col ? null : to,
    });
  };

  /** Every filter at once, tags included, in a single write to the address. */
  const reset = clear;

  const rows = useMemo(() => {
    const out = PROBLEMS.filter(
      (p) =>
        (diff === "" || p.difficulty === diff) &&
        (org === "" || (org === NO_ORG ? p.org === null : p.org === org)) &&
        (author === "" || p.author === author) &&
        tf.match(p.tags),
    );
    const by = COLUMN[col].by;
    return out.sort((a, b) => (dir === "asc" ? by(a, b) : by(b, a)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diff, org, author, col, dir, tf.tags, tf.mode]);

  return (
    <>
      <FilterBar
        onReset={reset}
        end={<BarLink href="/setter">new problem</BarLink>}
        fold
        active={[diff, org, author].filter(Boolean).length + (tf.tags.length > 0 ? 1 : 0)}
      >
        <Field label="Difficulty">
          <SelectField
            value={diff}
            options={LEVELS}
            onChange={(v) => set({ level: v || null })}
            noneLabel="any"
          />
        </Field>
        <Field label="Org">
          <SelectField
            value={org}
            options={[NO_ORG, ...ORGS]}
            onChange={(v) => set({ org: v || null })}
            noneLabel="any"
            labels={ORG_LABELS}
            meta={ORG_COUNTS}
            searchLabel="find an org"
          />
        </Field>
        <Field label="Author">
          <SelectField
            value={author}
            options={PROBLEM_AUTHORS}
            onChange={(v) => set({ author: v || null })}
            meta={PROBLEMS_PER_AUTHOR}
            searchable
            searchLabel="find an author"
          />
        </Field>
        <TagPicker
          options={ALL_TAGS}
          selected={tf.tags}
          onToggle={tf.toggle}
          onClear={tf.clear}
          mode={tf.mode}
          onMode={tf.setMode}
        />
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
        <ToggleChip
          on={showLevel}
          onChange={(v) => hide("level", v)}
          title={showLevel ? "hide the difficulty column" : "show the difficulty column"}
        >
          difficulty
        </ToggleChip>
        <ToggleChip
          on={showTags}
          onChange={(v) => hide("tags", v)}
          title={showTags ? "hide the tags under each title" : "show the tags under each title"}
        >
          tags
        </ToggleChip>
      </FilterBar>

      <div className="ptab" data-hide-level={!showLevel || undefined}>
        <div className="ptab__head">
          {COLUMNS.map((c) => {
            const header = (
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
            );
            // the difficulty cell collapses with its column, header included
            return c.id === "level" ? (
              <span key={c.id} className="ptab__lvl">
                {header}
              </span>
            ) : (
              header
            );
          })}
        </div>

        {rows.map((p) => (
          <ProblemRow key={p.code} problem={p} showTags={showTags} />
        ))}

        {rows.length === 0 && (
          <FeedEmpty action={<BarButton onClick={reset}>clear filters</BarButton>}>
            No problems match those filters.
          </FeedEmpty>
        )}
      </div>
    </>
  );
}
