"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import { CodePane, DataPane, DefList, FeedEmpty, Field, FilterBar, RichLine, RichText, SearchField, Segmented, TextButton, TextLink, VerdictMark, spot } from "../ui";
import { Example } from "./Example";
import { Library } from "./Library";
import { Tries } from "./Tries";
import { useCopy } from "@/lib/clipboard";
import { LANGUAGES, languageById } from "@/lib/content";
import { finder, type HelpSection } from "@/lib/help";
import { inLang } from "@/lib/helplinks";
import { LIBRARY, toolkitOf, type Ready } from "@/lib/labs";
import { parseMarkdown, spans } from "@/lib/markdown";
import { useNamedPart, useReading } from "@/lib/reading";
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
        <p><RichLine spans={spans(s.tries.problem)} /></p>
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

/** A part's name, and a way to send somebody straight to it. */
function Heading({ of: s }: { of: HelpSection }) {
  const { done, copy } = useCopy(() => `${location.origin}${location.pathname}${location.search}#${s.id}`);
  return (
    <header className="guide__head">
      <h2>{s.title}</h2>
      {s.verdict && <VerdictMark code={s.verdict} />}
      <span className="guide__copy" {...spot("help-part")}>
        <TextButton onClick={copy}>{done ? "copied" : "copy link"}</TextButton>
      </span>
    </header>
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
  // a link may lead to a part that the question has put away: the question gives way to it
  const named = useNamedPart();
  const [was, setWas] = useState(named);
  if (was !== named) {
    setWas(named);
    setQ("");
  }
  useEffect(() => {
    if (named) document.getElementById(named.id)?.scrollIntoView();
  }, [named]);
  const words = (md: string) => <RichText blocks={parseMarkdown(inLang(md, lang === LANGS[0] ? null : lang))} />;
  /* a question is answered by the parts it is about, and by the templates it is about */
  const shown = sections.flatMap((s) => {
    const list = s.library ? askedFor(LIBRARY[s.library], about) : [];
    return (s.library ? list.length > 0 : about(`${s.title} ${s.also} ${s.body} ${s.after ?? ""}`)) ? [{ s, list }] : [];
  });
  // what can be used at once goes before what has to be read
  if (asked) shown.sort((a, b) => Number(!!b.s.library) - Number(!!a.s.library));

  const reading = useReading(shown.map(({ s }) => s.id));

  return (
    <>
      <FilterBar end={<SearchField value={q} onChange={setQ} label="Find on this page" placeholder="find on this page" />}>
        {sections.some((s) => s.example || s.library || s.code) && (
          <Field label="Code in">
            <Segmented options={LANGS} value={lang} onChange={onLang} label={(l) => languageById(l).label} />
          </Field>
        )}
      </FilterBar>
      <div className="guide">
        <nav className="guide__nav mono" aria-label="On this page">
          {shown.map(({ s }) => (
            <a key={s.id} href={`#${s.id}`} aria-current={s.id === reading ? "location" : undefined}>{s.title}</a>
          ))}
        </nav>
        <div className="guide__body">
          {shown.map(({ s, list }) => {
            const beside = picture(s);
            return (
              <section key={s.id} id={s.id} className="guide__part" aria-label={s.title}>
                <Heading of={s} />
                <div className="guide__pair" data-lone={!beside || undefined}>
                  <div className="guide__words">
                    {words(s.body)}
                    {s.toolkit && pairs(toolkitOf(s.toolkit, lang).map((r) => [r.what, r.how]))}
                    {s.streams && pairs([["what the submission printed", STDIN[lang]], ["the test’s input", "inp"], ["the expected output", "ans"]])}
                    {s.stdin && pairs([["the test", STDIN[lang]]])}
                    {s.after && words(s.after)}
                  </div>
                  {beside && <div className="guide__pic">{beside}</div>}
                </div>
                {s.code && <CodePane label={languageById(lang).label} text={s.code[lang]} numbered />}
                {s.example && (
                  <Example ready={LIBRARY[s.example.kind].find((r) => r.id === s.example!.id)!} lang={lang} />
                )}
                {s.library && <Library list={list} found={asked} lang={lang} named={named} />}
              </section>
            );
          })}
          {!shown.length && (
            <FeedEmpty
              action={
                <>
                  <TextButton onClick={() => setQ("")}>show everything</TextButton>
                  <TextLink href={`/help?q=${encodeURIComponent(q)}`}>search all the help</TextLink>
                </>
              }
            >
              nothing on this page is about that
            </FeedEmpty>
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
 * what they are about, and a box that finds the part a question is about. The
 * part being read is marked, and each has a link of its own to copy. Its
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
