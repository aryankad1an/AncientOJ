"use client";

import { useState } from "react";
import { BackLink, BarButton, ConfirmButton, EditableText, Segmented, SortHeader, TextButton, type Dir } from "../ui";
import { size } from "@/lib/bytes";
import { languageById } from "@/lib/content";
import { LIMIT_MS, PROJECT, isEmpty, says, start, word, type Bench, type T } from "./model";
import { ANSWER, About, Add, FROM, InputFile, Lang, Mark, More, OutputFile, Pick, Publish, Run, Script, Sections, Seed, acts, notDrawn, tally } from "./parts";

type Key = "order" | "input" | "answer" | "time";
const BY: Record<Key, (t: T, i: number) => number> = { order: (_, i) => i, input: (t) => t.inputBytes, answer: (t) => t.outputBytes, time: (t) => t.ms };
const SHOW = ["all", "failed", "not run"] as const;

/**
 * The set is a table and a test is a row of it. Opening one unfolds it where it
 * stands, so there is no list beside an editor and no bar for the open test: the
 * row is its title. Ticking rows turns the table's head into what can be done to them.
 */
export function Ledger({ b }: { b: Bench }) {
  const [open, setOpen] = useState("t1");
  const [sort, setSort] = useState<{ by: Key; dir: Dir }>({ by: "order", dir: "asc" });
  const [show, setShow] = useState<(typeof SHOW)[number]>("all");
  const kept = show === "failed" ? b.bad : show === "not run" ? b.undone : b.tests;
  const rows = kept
    .map((t) => ({ t, v: BY[sort.by](t, b.tests.indexOf(t)) }))
    .sort((x, y) => (sort.dir === "asc" ? x.v - y.v : y.v - x.v))
    .map((x) => x.t);
  const by = (id: Key) => setSort((s) => ({ by: id, dir: s.by === id ? (s.dir === "asc" ? "desc" : "asc") : id === "order" ? "asc" : "desc" }));
  const head = { active: sort.by, dir: sort.dir, onSort: by };
  const some = b.marked.size;
  const mixed = b.bad.length + b.undone.length > 0;

  return (
    <>
      <header className="pl-top">
        <BackLink onClick={() => notDrawn("The list of projects")}>projects</BackLink>
        <h1><EditableText label="Project name" value={PROJECT.name} onChange={() => notDrawn("Renaming")} /></h1>
        <span className="mono dim plain">Saved</span>
        <span className="pl-top__end">
          <TextButton onClick={() => notDrawn("The preview")}>preview</TextButton>
          <Publish b={b} />
        </span>
      </header>
      <div className="pl-nav">
        <Sections b={b} className="pl-tabs" />
        <span className="mono dim plain pl-tally" role="status">{tally(b)}</span>
        <BarButton onClick={b.runAll} disabled={b.running.size > 0 && "a run is under way"}>run all</BarButton>
      </div>

      <div className="pl-table">
        <div className="pl-head mono dim" data-marking={some > 0 || undefined}>
          {some ? (
            <>
              <span className="pl-head__n" role="status">{some} selected</span>
              <TextButton onClick={() => b.run([...b.marked])}>run</TextButton>
              <TextButton onClick={() => notDrawn("Downloading")}>download</TextButton>
              <ConfirmButton quiet align="start" question={`Delete ${some}?`} detail="This cannot be undone." confirm="delete" onConfirm={() => b.remove([...b.marked])}>delete</ConfirmButton>
              <span className="pl-head__end"><TextButton onClick={b.unmark}>cancel</TextButton></span>
            </>
          ) : (
            <>
              <span />
              <SortHeader id="order" label="order" {...head}>no.</SortHeader>
              <span className="pl-head__what">
                <span>what it covers</span>
                {mixed && <Segmented options={SHOW} value={show} onChange={setShow}
                  label={(v) => (v === "all" ? `all ${b.tests.length}` : `${v} ${v === "failed" ? b.bad.length : b.undone.length}`)} />}
              </span>
              <span className="pl-wide">made by</span>
              <span className="pl-wide"><SortHeader id="input" label="input size" align="right" {...head}>input</SortHeader></span>
              <span className="pl-wide"><SortHeader id="answer" label="answer size" align="right" {...head}>answer</SortHeader></span>
              <SortHeader id="time" label="time" {...head}>{`time of ${LIMIT_MS} ms`}</SortHeader>
              <span>result</span>
            </>
          )}
        </div>

        <ol className="pl-rows">
          {rows.map((t) => {
            const on = open === t.id;
            const busy = b.running.has(t.id);
            return (
              <li key={t.id} className="pl-row" data-open={on || undefined} data-look={t.look} data-marked={b.marked.has(t.id) || undefined}>
                <label className="pl-tick">
                  <input type="checkbox" checked={b.marked.has(t.id)} onChange={() => b.mark(t.id)} aria-label={`Select ${b.name(t)}`} />
                </label>
                <button type="button" className="pl-line" aria-expanded={on} onClick={() => { setOpen(on ? "" : t.id); b.pick(t.id); }}>
                  <span className="pl-no">{b.name(t)}</span>
                  <span className="pl-about">
                    <b><About t={t} /></b>
                    {says(t) && <i>{start(t)}</i>}
                  </span>
                  <span className="mono dim plain pl-wide">{t.origin === "script" ? `${languageById(t.lang).label} script` : "hand"}</span>
                  <span className="mono dim plain pl-num pl-wide">{t.inputBytes ? size(t.inputBytes) : "–"}</span>
                  <span className="mono dim plain pl-num pl-wide">{t.outputBytes ? size(t.outputBytes) : "–"}</span>
                  <span className="mono plain pl-time">
                    <span className="pl-meter" style={{ "--of": t.ms / LIMIT_MS } as React.CSSProperties} />
                    {t.ms ? t.ms : "–"}
                  </span>
                  <span className="mono plain pl-res" data-look={t.look}>
                    <Mark look={t.look} busy={busy} />
                    {t.look === "right" && !busy ? "passed" : word(t, busy)}
                  </span>
                </button>
                {on && <Opened t={t} b={b} />}
              </li>
            );
          })}
        </ol>
        {!rows.length && <p className="pt-none pl-empty">Nothing here. <TextButton onClick={() => setShow("all")}>show all</TextButton></p>}
        <Add b={b} onAdd={(id) => { setShow("all"); setSort({ by: "order", dir: "asc" }); setOpen(id); }}>
          {({ open, toggle }) => <button type="button" className="pl-add mono" aria-expanded={open} onClick={toggle}>+ add</button>}
        </Add>
      </div>
    </>
  );
}

const Opened = ({ t, b }: { t: T; b: Bench }) => (
  <div className="pl-open" data-script={t.origin === "script" || undefined}>
    {t.origin === "script" && (
      <section className="pl-pane">
        <header><h3>Script</h3><Lang t={t} b={b} /><Seed t={t} b={b} /></header>
        <div className="pl-code"><Script t={t} b={b} /></div>
      </section>
    )}
    <section className="pl-pane">
      <header>
        <h3>Input</h3>
        <Pick label="Where the input comes from" value={t.origin} options={FROM} onChange={(v) => b.patch(t.id, { origin: v as T["origin"] })} />
      </header>
      <InputFile t={t} b={b} />
    </section>
    <section className="pl-pane">
      <header>
        <h3>Answer</h3>
        <Pick label="Where the answer comes from" value={t.answer} options={ANSWER} align="end" onChange={(v) => b.patch(t.id, { answer: v as T["answer"] })} />
      </header>
      <OutputFile t={t} b={b} />
    </section>
    <footer>
      <span className="mono plain pl-said" data-look={t.look}>{t.look === "right" || isEmpty(t) ? "" : t.said}</span>
      <More t={t} b={b} acts={acts(t, b)} />
      <Run t={t} b={b} />
    </footer>
  </div>
);
