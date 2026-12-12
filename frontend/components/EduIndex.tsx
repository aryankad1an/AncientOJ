// TBD in other phases: Edu. No page uses this yet; it is kept for when the section is built.
"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  ARTICLES,
  ARTICLES_PER_CATEGORY,
  CATEGORIES,
  EDU_FREQUENCY,
  WRITTEN,
  articlesInCategory,
  categoryById,
  learnerTier,
  type EduArticle,
} from "@/lib/content";
import { useUrlState } from "@/lib/urlstate";
import { revealChosen } from "@/lib/strip";
import { ArticleRow } from "./ArticleRow";
import {
  BarButton,
  Disclosure,
  FeedEmpty,
  Field,
  FilterBar,
  SearchField,
  SectionBar,
  SelectField,
  SubBar,
  ToggleChip,
} from "./ui";

const BANDS = EDU_FREQUENCY.map((_, i) => String(i + 1));
const BAND_LABELS = Object.fromEntries(EDU_FREQUENCY.map((name, i) => [String(i + 1), name]));

/** The curriculum: a rail of categories against a ledger of entries. Filtering narrows within headings. */
export function EduIndex() {
  const { get, set } = useUrlState();
  const category = get("cat");
  const band = get("band");
  const query = get("q");
  const onlyWritten = get("notes") === "on";

  const reset = () => set({ cat: null, band: null, q: null, notes: null });

  // under 1080px the rail is a strip that scrolls sideways; keep the chosen category in it
  const rail = useRef<HTMLElement>(null);
  useEffect(() => revealChosen(rail.current, '.cat__item[data-on="true"]'), [category]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return ARTICLES.filter(
      (a) =>
        (category === "" || a.category === category) &&
        (band === "" || String(learnerTier(a.learners)) === band) &&
        (!onlyWritten || Boolean(a.body?.length)) &&
        (needle === "" || a.title.toLowerCase().includes(needle) || String(a.n) === needle),
    );
  }, [category, band, query, onlyWritten]);

  /** The categories to print, each with only the sections that still have rows. */
  const groups = useMemo(() => {
    const kept = new Set(matches.map((a) => a.id));
    return CATEGORIES.filter((c) => category === "" || c.id === category)
      .map((c) => ({
        category: c,
        sections: c.sections
          .map((s) => ({
            section: s,
            rows: articlesInCategory(c.id).filter((a) => a.section === s.id && kept.has(a.id)),
          }))
          .filter((g) => g.rows.length > 0),
      }))
      .filter((g) => g.sections.length > 0);
  }, [matches, category]);

  const here = category ? categoryById(category) : null;
  const filtered = matches.length !== ARTICLES.length;

  return (
    <>
      <SubBar>
        <FilterBar onReset={filtered ? reset : undefined}>
          <Field label="Find">
            <SearchField
              value={query}
              onChange={(v) => set({ q: v })}
              placeholder="a topic, or its number"
              label="Find a topic"
            />
          </Field>
          <Field label="Studied">
            <SelectField
              value={band}
              options={BANDS}
              labels={BAND_LABELS}
              onChange={(v) => set({ band: v })}
              noneLabel="by anyone"
            />
          </Field>
          <ToggleChip on={onlyWritten} onChange={(v) => set({ notes: v ? "on" : null })}>
            {onlyWritten ? `notes only · ${WRITTEN}` : "with notes"}
          </ToggleChip>
        </FilterBar>
      </SubBar>

      <div className="cat">
        <aside ref={rail} className="cat__rail" aria-label="Categories">
          <SectionBar label="Categories" meta={`${CATEGORIES.length}`} />
          <CategoryButton
            n="—"
            name="everything"
            count={ARTICLES.length}
            on={category === ""}
            onPick={() => set({ cat: null })}
          />
          {CATEGORIES.map((c, i) => (
            <CategoryButton
              key={c.id}
              n={String(i + 1).padStart(2, "0")}
              name={c.name}
              note={c.note}
              count={Number(ARTICLES_PER_CATEGORY[c.id] ?? 0)}
              on={category === c.id}
              onPick={() => set({ cat: category === c.id ? null : c.id })}
            />
          ))}
        </aside>

        <div className="cat__main">
          <SectionBar
            label={here ? here.name : "The whole curriculum"}
            meta={`${matches.length} of ${ARTICLES.length} entries`}
          />
          {/* the strip has no room to unfold a category's note, so it is said here */}
          {here?.note && <p className="mono dim plain edu__note cat__note">{here.note}</p>}

          {groups.map(({ category: c, sections }) => (
            <section key={c.id}>
              {!here && (
                <h2 className="edu__cat">
                  <span className="mono dim edu__cat-n">{c.name}</span>
                </h2>
              )}
              {sections.map(({ section, rows }) => (
                <div key={section.id}>
                  <SectionBar label={section.name} meta={`${rows.length}`} />
                  {section.note && <p className="mono dim plain edu__note">{section.note}</p>}
                  <div className="ents">
                    {rows.map((a: EduArticle) => (
                      <ArticleRow key={a.id} article={a} />
                    ))}
                  </div>
                </div>
              ))}
            </section>
          ))}

          {groups.length === 0 && (
            <FeedEmpty action={<BarButton onClick={reset}>clear filters</BarButton>}>
              Nothing in the curriculum matches that.
            </FeedEmpty>
          )}
        </div>
      </div>
    </>
  );
}

function CategoryButton({
  n,
  name,
  note,
  count,
  on,
  onPick,
}: {
  n: string;
  name: string;
  note?: string;
  count: number;
  on: boolean;
  onPick: () => void;
}) {
  /* the note is a sibling of the button, not a child: a button holds phrasing
     content, and the disclosure it folds in is a grid */
  return (
    <div className="cat__item" data-on={on}>
      <button type="button" className="cat__t mono" aria-pressed={on} onClick={onPick}>
        <span className="cat__n">{n}</span>
        <span className="cat__name">{name}</span>
        <span className="cat__count">{count}</span>
      </button>
      {note && (
        <Disclosure open={on}>
          <p className="cat__blurb mono">{note}</p>
        </Disclosure>
      )}
    </div>
  );
}
