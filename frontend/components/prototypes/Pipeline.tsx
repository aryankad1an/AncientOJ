"use client";

import { useEffect, useRef } from "react";
import { BackLink, BarButton, EditableText, Sweep, TextButton } from "../ui";
import { revealChosen } from "@/lib/strip";
import { PROJECT, about, word, type Bench, type T } from "./model";
import { ANSWER, About, Add, InputFile, Lang, Mark, More, OutputFile, Pick, Publish, Run, Script, Sections, Seed, acts, notDrawn, tally } from "./parts";

/**
 * A test is what happens to it, left to right: a script prints an input, the
 * solution reads it and prints an answer, the checker says yes or no. One line
 * runs through the three, from "run" to the verdict, and a run travels along it.
 * Whether there is a script is whether its column is open.
 */
export function Pipeline({ b }: { b: Bench }) {
  const t = b.open;
  const cells = useRef<HTMLDivElement>(null);
  useEffect(() => revealChosen(cells.current, "[aria-current]"), [b.at]);
  return (
    <div className="pp">
      <aside className="pp-side">
        <BackLink onClick={() => notDrawn("The list of projects")}>projects</BackLink>
        <h1><EditableText label="Project name" value={PROJECT.name} onChange={() => notDrawn("Renaming")} /></h1>
        <Sections b={b} className="pp-nav" />
        <div className="pp-side__end">
          <span className="mono dim plain">Saved</span>
          <TextButton onClick={() => notDrawn("The preview")}>preview</TextButton>
          <Publish b={b} align="start" />
        </div>
      </aside>

      <div className="pp-work">
        <div className="pp-reel">
          <div className="pp-cells" ref={cells} role="group" aria-label="The set"
            onKeyDown={(e) => {
              const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
              if (by) { e.preventDefault(); b.step(by); }
            }}>
            {b.tests.map((x) => (
              <button key={x.id} type="button" className="pp-cell mono" data-look={x.look} data-busy={b.running.has(x.id) || undefined}
                data-first={!x.sample && b.tests[b.tests.indexOf(x) - 1]?.sample ? "" : undefined}
                aria-current={x === t || undefined} aria-label={`${b.name(x)}, ${about(x)}, ${word(x, b.running.has(x.id))}`} onClick={() => b.pick(x.id)}>
                {b.name(x)}
              </button>
            ))}
          </div>
          <Add b={b} align="end">
            {({ open, toggle }) => <button type="button" className="pp-cell pp-cell--add mono" aria-label="Add one" aria-expanded={open} onClick={toggle}>+</button>}
          </Add>
          <span className="pp-reel__end">
            <span className="mono dim plain" role="status">{tally(b)}</span>
            <BarButton onClick={b.runAll} disabled={b.running.size > 0 && "a run is under way"}>run all</BarButton>
          </span>
        </div>

        {t ? <Flow t={t} b={b} /> : <p className="pt-none pp-nothing">Nothing here yet. Add an input with +.</p>}
      </div>
    </div>
  );
}

function Flow({ t, b }: { t: T; b: Bench }) {
  const busy = b.running.has(t.id);
  const scripted = t.origin === "script";
  return (
    <div className="pp-flow" data-typed={!scripted || undefined} data-busy={busy || undefined} data-look={t.look}>
      <div className="pp-title">
        <h2><About t={t} /></h2>
        <More t={t} b={b} acts={[
          ...(scripted ? [{ id: "typed", label: "type the input instead", run: () => b.patch(t.id, { origin: "typed" }) }] : []),
          ...acts(t, b),
        ]} />
      </div>
      <div className="pp-wire">
        <Run t={t} b={b} />
        <span className="pp-wire__line"><Sweep on={busy} /></span>
        <span className="mono plain pp-verdict" data-look={t.look} role="status">
          <Mark look={t.look} busy={busy} />
          {t.look === "right" && !busy ? `accepted in ${t.ms} ms` : t.said && !busy ? t.said : word(t, busy)}
        </span>
      </div>

      {scripted ? (
        <section className="pp-stage">
          <header><h3>Script</h3><Lang t={t} b={b} /><Seed t={t} b={b} /></header>
          <div className="pp-body pp-body--code"><Script t={t} b={b} /></div>
        </section>
      ) : (
        <button type="button" className="pp-spine" onClick={() => b.patch(t.id, { origin: "script" })}>
          <span>+ write a script to print it</span>
        </button>
      )}
      <section className="pp-stage">
        <header><h3>Input</h3><span className="mono dim plain">{scripted ? "printed by the script" : "typed here"}</span></header>
        <div className="pp-body"><InputFile t={t} b={b} /></div>
      </section>
      <section className="pp-stage">
        <header>
          <h3>Answer</h3>
          <Pick label="Where the answer comes from" value={t.answer} options={ANSWER} align="end" onChange={(v) => b.patch(t.id, { answer: v as T["answer"] })} />
        </header>
        <div className="pp-body"><OutputFile t={t} b={b} /></div>
      </section>
    </div>
  );
}
