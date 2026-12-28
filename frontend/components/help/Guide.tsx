"use client";

import { Suspense, useState, type ReactNode } from "react";
import { DataPane, DefList, FeedEmpty, Field, FilterBar, RichLine, RichText, SearchField, Segmented, TextButton } from "../ui";
import { Example } from "./Example";
import { Library } from "./Library";
import { Tries } from "./Tries";
import { LANGUAGES, languageById } from "@/lib/content";
import { finder, type HelpSection } from "@/lib/help";
import { LIBRARY, toolkitOf, type Ready } from "@/lib/labs";
import { parseMarkdown, spans } from "@/lib/markdown";
import { useUrlState } from "@/lib/urlstate";

const LANGS = LANGUAGES.map((l) => l.id);

/** How each language reads its standard input: the test, or for a checker what a submission printed. */
const STDIN: Record<string, string> = {
  cpp20: "cin",
  python3: "sys.stdin",
  java17: "System.in",
  rust: "std::io::stdin()",
};

const pairs = (rows: [string, string][]) => (
  <DefList termWidth={230} rows={rows.map(([what, how]) => [what, <code key={how} className="plain">{how}</code>])} />
);

/** What stands beside a section's words. */
function picture(s: HelpSection): ReactNode {
  if (s.tries)
    return (
      <>
        <p className="guide__of"><RichLine spans={spans(s.tries.problem)} /></p>
        <Tries of={s.tries} />
      </>
    );
  if (!s.shows) return null;
  return (
    <>
      {s.shows.map((f) => <DataPane key={f.label} label={f.label} text={f.text} />)}
      {s.reads && (
        <div className="guide__reads">
          <span className="mono dim">as readers see it</span>
          <RichText blocks={parseMarkdown(s.reads)} />
        </div>
      )}
    </>
  );
}

/** The programs a question is about by name; failing that, the ones that speak of it. */
function askedFor(list: Ready[], about: (text: string) => boolean) {
  const named = list.filter((r) => about(`${r.title} ${r.also}`));
  return named.length ? named : list.filter((r) => about(r.line));
}

function Page({ sections, lang, onLang }: { sections: HelpSection[]; lang: string; onLang?: (v: string) => void }) {
  const [q, setQ] = useState("");
  const asked = q.trim() !== "";
  const about = finder(q);
  /* a question is answered by the parts it is about, and by the templates it is about */
  const shown = sections.flatMap((s) => {
    const list = s.library ? askedFor(LIBRARY[s.library], about) : [];
    return (s.library ? list.length > 0 : about(`${s.title} ${s.also} ${s.body} ${s.after ?? ""}`)) ? [{ s, list }] : [];
  });
  // what can be used at once goes before what has to be read
  if (asked) shown.sort((a, b) => Number(!!b.s.library) - Number(!!a.s.library));

  return (
    <>
      <FilterBar end={<SearchField value={q} onChange={setQ} label="Find on this page" placeholder="find on this page" />}>
        {sections.some((s) => s.example || s.library) && (
          <Field label="Code in">
            <Segmented options={LANGS} value={lang} onChange={onLang} label={(l) => languageById(l).label} />
          </Field>
        )}
      </FilterBar>
      <div className="guide">
        <nav className="guide__nav mono" aria-label="On this page">
          {shown.map(({ s }) => <a key={s.id} href={`#${s.id}`}>{s.title}</a>)}
        </nav>
        <div className="guide__body">
          {shown.map(({ s, list }) => {
            const beside = picture(s);
            return (
              <section key={s.id} id={s.id} className="guide__part" aria-label={s.title}>
                <h2>{s.title}</h2>
                <div className="guide__pair" data-lone={!beside || undefined}>
                  <div className="guide__words">
                    <RichText blocks={parseMarkdown(s.body)} />
                    {s.toolkit && pairs(toolkitOf(s.toolkit, lang).map((r) => [r.what, r.how]))}
                    {s.streams && pairs([["what the submission printed", STDIN[lang]], ["the test’s input", "inp"], ["the expected output", "ans"]])}
                    {s.stdin && pairs([["the test", STDIN[lang]]])}
                    {s.after && <RichText blocks={parseMarkdown(s.after)} />}
                  </div>
                  {beside && <div className="guide__pic">{beside}</div>}
                </div>
                {s.example && (
                  <Example kind={s.example.kind} ready={LIBRARY[s.example.kind].find((r) => r.id === s.example!.id)!} lang={lang} />
                )}
                {s.library && <Library kind={s.library} list={list} found={asked} lang={lang} />}
              </section>
            );
          })}
          {!shown.length && (
            <FeedEmpty action={<TextButton onClick={() => setQ("")}>show everything</TextButton>}>nothing here is about that</FeedEmpty>
          )}
        </div>
      </div>
    </>
  );
}

function FromUrl({ sections }: { sections: HelpSection[] }) {
  const { get, set } = useUrlState();
  const lang = LANGS.find((l) => l === get("lang")) ?? LANGS[0];
  return <Page sections={sections} lang={lang} onLang={(l) => set({ lang: l === LANGS[0] ? null : l })} />;
}

/**
 * A guide: its parts named down the side, each with its words and a picture of
 * what they are about, and a box that finds the part a question is about. Its
 * code is all in one language at a time, which is in the address, so a link can
 * point at the Python ones.
 */
export function Guide({ sections }: { sections: HelpSection[] }) {
  return (
    <Suspense fallback={<Page sections={sections} lang={LANGS[0]} />}>
      <FromUrl sections={sections} />
    </Suspense>
  );
}
