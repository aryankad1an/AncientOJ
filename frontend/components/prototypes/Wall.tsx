"use client";

import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from "react";
import { BackLink, BarButton, EditableText, Sweep, TextButton } from "../ui";
import { size } from "@/lib/bytes";
import { LIMIT_MS, PROJECT, about, word, type Bench, type T } from "./model";
import { ANSWER, About, Add, FROM, InputFile, Lang, Mark, More, OutputFile, Pick, Publish, Run, Script, Sections, Seed, acts, notDrawn, tally, toggleSample, tooLong } from "./parts";

/**
 * The set and a test are never on the screen together. The wall shows every
 * input and answer in small, those that need something first, so there is no
 * filter to work. One is opened as a sheet over it, and only there are the
 * controls of a single test.
 */
export function Wall({ b }: { b: Bench }) {
  const [open, setOpen] = useState("");
  const t = b.tests.find((x) => x.id === open);
  const back = useRef<HTMLElement | null>(null);
  const show = (id: string, from?: HTMLElement) => {
    if (from) back.current = from;
    b.pick(id);
    setOpen(id);
  };
  const close = () => setOpen("");
  /* the wall takes the focus only once the sheet has let go of it */
  useEffect(() => {
    if (!open) back.current?.focus({ preventScroll: true });
  }, [open]);
  /* one that is running stays where it is until it is known how it did */
  const needs = b.tests.filter((x) => x.look !== "right");
  const fine = b.tests.filter((x) => x.look === "right");
  const groups: [string, T[]][] = needs.length
    ? [["To look at", needs], ["Passed", fine]]
    : [["", fine]];

  return (
    <div className="pw">
      <header className="pw-top">
        <BackLink onClick={() => notDrawn("The list of projects")}>projects</BackLink>
        <h1><EditableText label="Project name" value={PROJECT.name} onChange={() => notDrawn("Renaming")} /></h1>
        <Sections b={b} className="pw-nav" />
        <span className="pw-top__end">
          <TextButton onClick={() => notDrawn("The preview")}>preview</TextButton>
          <Publish b={b} />
        </span>
      </header>

      <div className="pw-wall" inert={!!t}>
        <div className="pw-lead">
          <h2>{b.passed === b.tests.length ? `All ${b.passed} passed` : `${b.passed} of ${b.tests.length} passed`}</h2>
          <p>{b.running.size ? tally(b) : needs.length ? [b.bad.length && `${b.bad.length} failed`, b.undone.length && `${b.undone.length} not run`].filter(Boolean).join(", ") : `The slowest took ${b.slowest} of its ${LIMIT_MS} ms.`}</p>
          <span className="pt-run"><BarButton on={!t} onClick={b.runAll} disabled={b.running.size > 0 && "a run is under way"}>run all</BarButton></span>
        </div>
        {groups.map(([name, list], g) => (list.length > 0 || g === groups.length - 1) && (
          <section key={name} className="pw-group" aria-label={name || "The set"}>
            {name && <h3 className="mono dim">{name}</h3>}
            <div className="pw-cards">
              {list.map((x) => <Card key={x.id} t={x} b={b} onOpen={(el) => show(x.id, el)} />)}
              {g === groups.length - 1 && (
                <Add b={b} onAdd={(id) => show(id)}>
                  {({ open, toggle }) => <button type="button" className="pw-card pw-card--add mono" aria-expanded={open} onClick={toggle}>+ add</button>}
                </Add>
              )}
            </div>
          </section>
        ))}
      </div>

      {t && <Sheet t={t} b={b} onClose={close} onShow={show} />}
    </div>
  );
}

function Card({ t, b, onOpen }: { t: T; b: Bench; onOpen: (from: HTMLElement) => void }) {
  const busy = b.running.has(t.id);
  return (
    <button type="button" className="pw-card" data-look={t.look} onClick={(e) => onOpen(e.currentTarget)}>
      <span className="pw-card__head">
        <b>{b.name(t)}</b>
        <span><About t={t} /></span>
      </span>
      <span className="pw-card__files" aria-hidden>
        <span>{t.input.slice(0, 260) || "no input yet"}</span>
        <span>{t.output.slice(0, 90) || "no answer"}</span>
      </span>
      <span className="mono plain pw-card__foot" data-look={t.look}>
        <Mark look={t.look} busy={busy} />
        {word(t, busy)}
        <span className="dim">{t.sample ? "in the statement" : t.inputBytes ? size(t.inputBytes) : ""}</span>
      </span>
      <span className="pw-card__time" style={{ "--of": t.ms / LIMIT_MS } as CSSProperties} />
      <Sweep on={busy} />
    </button>
  );
}

function Sheet({ t, b, onClose, onShow }: { t: T; b: Bench; onClose: () => void; onShow: (id: string) => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  const busy = b.running.has(t.id);
  const [before, after] = [b.tests[b.i - 1], b.tests[b.i + 1]];
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    if (e.key === "Escape") onClose();
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) b.run([t.id]);
  });
  useEffect(() => {
    sheet.current?.focus({ preventScroll: true });
    const on = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  return (
    <>
      <button type="button" className="pw-veil" aria-label="Back to the set" onClick={onClose} />
      <div className="pw-sheet" role="dialog" aria-label={about(t)} ref={sheet} tabIndex={-1}>
        <header>
          <button type="button" className="mono dim backlink" onClick={onClose}>← <span className="backlink__to">all {b.tests.length}</span></button>
          <span className="pw-sheet__turn">
            <TextButton onClick={() => onShow(before.id)} disabled={!before && "this is the first"}>previous</TextButton>
            <TextButton onClick={() => onShow(after.id)} disabled={!after && "this is the last"}>next</TextButton>
          </span>
        </header>
        <div className="pw-sheet__in" key={t.id}>
          <div className="pw-facts">
            <p className="pw-facts__no">{b.name(t)}</p>
            <h2><About t={t} /></h2>
            <p className="mono plain pw-facts__res" data-look={t.look} role="status">
              <Mark look={t.look} busy={busy} />{t.look === "right" && !busy ? `accepted in ${t.ms} ms` : t.said && !busy ? t.said : word(t, busy)}
            </p>
            <Run t={t} b={b} />
            <dl>
              <dt>Input</dt>
              <dd><Pick label="Where the input comes from" value={t.origin} options={FROM} onChange={(v) => b.patch(t.id, { origin: v as T["origin"] })} /></dd>
              {t.origin === "script" && <><dt>Language</dt><dd><Lang t={t} b={b} /></dd><dt>Seed</dt><dd><Seed t={t} b={b} say={(s) => s || "its own"} /></dd></>}
              <dt>Answer</dt>
              <dd><Pick label="Where the answer comes from" value={t.answer} options={ANSWER} onChange={(v) => b.patch(t.id, { answer: v as T["answer"] })} /></dd>
              <dt>Statement</dt>
              <dd>
                {tooLong(t) ? <span className="dim">too long to be shown</span> : (
                  <button type="button" className="pt-pick" aria-pressed={t.sample} onClick={() => toggleSample(t, b)}>{t.sample ? "shown as a sample" : "not shown"}</button>
                )}
              </dd>
            </dl>
            <More t={t} b={b} align="start" acts={acts(t, b).filter((a) => a.id !== "sample")} />
          </div>
          <div className="pw-files" data-typed={t.origin === "typed" || undefined}>
            {t.origin === "script" && <section><h3>Script</h3><div className="pw-code"><Script t={t} b={b} /></div></section>}
            <section><h3>Input</h3><InputFile t={t} b={b} /></section>
            <section><h3>Answer</h3><OutputFile t={t} b={b} /></section>
          </div>
        </div>
      </div>
    </>
  );
}
