"use client";

import type { ReactNode } from "react";
import { BackLink, EditableText, TextButton } from "../ui";
import { size } from "@/lib/bytes";
import { PROJECT, about, word, type Bench, type T } from "./model";
import { ANSWER, About, Add, FROM, InputFile, Lang, More, OutputFile, Pick, Publish, Run, Script, Sections, Seed, notDrawn, scriptActs, tally, toggleSample } from "./parts";

const SHOWN = [
  { value: "no", label: "does not show it" },
  { value: "yes", label: "shows it as an example" },
];

/**
 * A test is told in a sentence, and the words that can be otherwise are the
 * controls. Where the input comes from, the language, the seed, the answer and
 * whether it is a sample were five kinds of button; here they are read, and
 * changed where they are read. The page is set like one of a book, with the
 * contents in its margin.
 */
export function Sentence({ b }: { b: Bench }) {
  const t = b.open;
  return (
    <div className="ps">
      <aside className="ps-margin">
        <BackLink onClick={() => notDrawn("The list of projects")}>projects</BackLink>
        <h1><EditableText label="Project name" value={PROJECT.name} onChange={() => notDrawn("Renaming")} /></h1>
        <Sections b={b} className="ps-toc">
          <div className="ps-nums" role="group" aria-label="The set">
            {b.tests.map((x) => (
              <button key={x.id} type="button" data-look={b.running.has(x.id) ? "busy" : x.look} aria-current={x === t || undefined}
                aria-label={`${b.name(x)}, ${about(x)}, ${word(x, b.running.has(x.id))}`} onClick={() => b.pick(x.id)}>
                {b.name(x)}
              </button>
            ))}
            <Add b={b}>{({ open, toggle }) => <button type="button" aria-label="Add one" aria-expanded={open} onClick={toggle}>+</button>}</Add>
          </div>
          <p className="mono dim plain ps-tally" role="status">{tally(b)}</p>
          <TextButton onClick={b.runAll} disabled={b.running.size > 0 && "a run is under way"}>run all</TextButton>
        </Sections>
        <div className="ps-margin__end">
          <Publish b={b} align="start" />
          <TextButton onClick={() => notDrawn("The preview")}>preview</TextButton>
        </div>
      </aside>

      {t ? <Page key={t.id} t={t} b={b} /> : <p className="pt-none">Nothing here yet. Add an input with + in the margin.</p>}
    </div>
  );
}

function Page({ t, b }: { t: T; b: Bench }) {
  const scripted = t.origin === "script";
  const [before, after] = [b.tests[b.i - 1], b.tests[b.i + 1]];
  return (
    <article className="ps-page">
      <p className="ps-no">{t.sample ? "Sample" : "No."} {b.name(t).replace("S", "")}</p>
      <div className="ps-say">
        Its input is <Pick label="Where the input comes from" value={t.origin} options={FROM} onChange={(v) => b.patch(t.id, { origin: v as T["origin"] })} />
        {scripted && <> in <Lang t={t} b={b} />, from <Seed t={t} b={b} say={(s) => (s ? `seed ${s}` : "a seed of its own")} /></>}.
        {" "}The right answer is <Pick label="Where the answer comes from" value={t.answer} options={ANSWER} onChange={(v) => b.patch(t.id, { answer: v as T["answer"] })} />,
        {" "}and the statement <Pick label="Whether the statement shows it" value={t.sample ? "yes" : "no"} options={SHOWN} onChange={() => toggleSample(t, b)} />.
        {" "}<Outcome t={t} busy={b.running.has(t.id)} />
      </div>
      <div className="ps-do">
        <Run t={t} b={b}>{t.look === "waiting" ? "run it" : "run it again"}</Run>
        <More t={t} b={b} align="start" acts={[{ id: "copy", label: "duplicate", run: () => void b.add(t.origin, t) }]} />
      </div>

      <div className="ps-files">
        <File title="The input" said={t.inputBytes ? size(t.inputBytes) : ""}><InputFile t={t} b={b} /></File>
        <File title="The answer" said={t.outputBytes ? size(t.outputBytes) : ""}><OutputFile t={t} b={b} /></File>
      </div>
      {scripted && (
        <File title="The script" act={<More t={t} b={b} word="start over" acts={scriptActs(t, b)} />}>
          <div className="ps-code" style={{ height: 24 + 23 * Math.max(8, t.code.split("\n").length) + 34 }}><Script t={t} b={b} /></div>
        </File>
      )}

      <nav className="ps-turn" aria-label="Turn the page">
        {before ? <button type="button" onClick={() => b.step(-1)}><span className="mono dim">← {b.name(before)}</span><About t={before} /></button> : <span />}
        {after && <button type="button" onClick={() => b.step(1)}><span className="mono dim">{b.name(after)} →</span><About t={after} /></button>}
      </nav>
    </article>
  );
}

const File = ({ title, said, act, children }: { title: string; said?: string; act?: ReactNode; children: ReactNode }) => (
  <section className="ps-file">
    <header><h2>{title}</h2><span className="mono dim plain">{said}</span>{act}</header>
    {children}
  </section>
);

/** The last run, as the end of the paragraph. */
function Outcome({ t, busy }: { t: T; busy: boolean }) {
  const said = busy ? "It is running now."
    : t.look === "right" ? `It passed in ${t.ms} ms.`
    : t.look === "wrong" ? "It failed: the checker returned false."
    : t.look === "stopped" ? `It failed: your solution went ${t.said}.`
    : t.look === "empty" ? "It has no input yet."
    : t.said === "changed" ? "It has changed since it was last run." : "It has not been run.";
  return <span className="ps-out" data-look={busy ? "busy" : t.look} role="status">{said}</span>;
}
