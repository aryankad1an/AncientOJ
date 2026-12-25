"use client";

import { Suspense, useMemo, useState } from "react";
import { BarButton, Field, FilterBar, MarkdownSource, RichText, Segmented } from "../ui";
import { byGroup, type Recipe } from "@/lib/labs";
import { parseMarkdown } from "@/lib/markdown";
import { useUrlState } from "@/lib/urlstate";

const ALL = "all";

/** One thing that can be written: the box it is typed in, beside the page it makes. Both can be changed. */
function Row({ recipe, src, onChange }: { recipe: Recipe; src: string; onChange: (v: string) => void }) {
  const blocks = useMemo(() => parseMarkdown(src), [src]);

  return (
    <div className="syn__row">
      <dt className="syn__what mono dim">{recipe.what}</dt>
      <dd className="syn__pair ref__pair">
        <div className="ref__half">
          <span className="mono dim ref__cap" aria-hidden>
            you type
          </span>
          <div className="mde__doc ref__src">
            <MarkdownSource
              value={src}
              onChange={onChange}
              label={`${recipe.what}, as typed`}
              placeholder="Type Markdown here"
            />
          </div>
        </div>
        <div className="ref__half">
          <span className="mono dim ref__cap" aria-hidden>
            readers see
          </span>
          <div className="ref__out" aria-label={`${recipe.what}, as it reads`} role="group">
            {blocks.length > 0 ? <RichText blocks={blocks} /> : <p className="mono dim plain">Nothing typed.</p>}
          </div>
        </div>
      </dd>
    </div>
  );
}

/**
 * Every group, the ones not asked for hidden rather than gone, so what was
 * tried in them is kept. What was typed over an example is held here, by
 * group and name, so one reset can put every example back at once.
 */
function Groups({ rows, show, onShow }: { rows: Recipe[]; show: string; onShow?: (v: string) => void }) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const groups = byGroup(rows);
  const names = [ALL, ...groups.map((g) => g.group.toLowerCase())];
  const shown = names.includes(show) ? show : ALL;

  const edit = (id: string, how: string, v: string) =>
    setEdits((all) => {
      const rest = { ...all };
      delete rest[id];
      return v === how ? rest : { ...rest, [id]: v };
    });

  return (
    <>
      <FilterBar
        end={
          <BarButton onClick={() => setEdits({})} disabled={Object.keys(edits).length === 0 && "no example has been changed"}>
            reset all
          </BarButton>
        }
      >
        <Field label="Show">
          <Segmented options={names} value={shown} onChange={onShow} />
        </Field>
      </FilterBar>

      <div className="syn ref">
        {groups.map((g) => (
          <section
            className="syn__grp"
            key={g.group}
            aria-label={g.group}
            hidden={shown !== ALL && shown !== g.group.toLowerCase()}
          >
            <h2 className="mono syn__h">
              <span className="syn__name">{g.group}</span>
              <span className="dim syn__cols" aria-hidden>
                <span>you type</span>
                <span>readers see</span>
              </span>
            </h2>
            <dl className="syn__rows">
              {g.rows.map((r) => {
                const id = `${g.group}/${r.what}`;
                return (
                  <Row key={id} recipe={r} src={edits[id] ?? r.how} onChange={(v) => edit(id, r.how, v)} />
                );
              })}
            </dl>
          </section>
        ))}
      </div>
    </>
  );
}

function FromUrl({ rows }: { rows: Recipe[] }) {
  const { get, set } = useUrlState();
  return <Groups rows={rows} show={get("show", ALL)} onShow={(v) => set({ show: v === ALL ? null : v })} />;
}

/**
 * What the writing box reads, as a ledger of live examples: each one typed in
 * the editor's own box and set beside it as the published page sets it. Which
 * groups are shown is in the address, so a link can point at the maths.
 */
export function Reference({ rows }: { rows: Recipe[] }) {
  return (
    <Suspense fallback={<Groups rows={rows} show={ALL} />}>
      <FromUrl rows={rows} />
    </Suspense>
  );
}
