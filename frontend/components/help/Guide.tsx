"use client";

import { Suspense, type ReactNode } from "react";
import { CodePane, DataPane, DefList, Field, FilterBar, RichLine, RichText, Segmented, TextButton, VerdictMark, spot } from "../ui";
import { Example } from "./Example";
import { Library } from "./Library";
import { Parts } from "./Parts";
import { NoAnswer, useQuestion, useSoughtPart } from "./question";
import { Tries } from "./Tries";
import { useCopy } from "@/lib/clipboard";
import { LANGUAGES, languageById } from "@/lib/content";
import { finder, type HelpSection } from "@/lib/help";
import { hrefIn, inLang } from "@/lib/helplinks";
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
function Heading({ of: s, lang }: { of: HelpSection; lang: string | null }) {
  const { done, copy } = useCopy(() => `${location.origin}${hrefIn(`${location.pathname}#${s.id}`, lang)}`);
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

function Page({ sections, lang, onLang, q = "", onQ = () => {} }: {
  sections: HelpSection[];
  lang: string;
  onLang?: (v: string) => void;
  q?: string;
  onQ?: (q: string) => void;
}) {
  const asked = q.trim() !== "";
  const about = finder(q);
  const named = useSoughtPart(q);
  // the first of them is in no address
  const inUrl = lang === LANGS[0] ? null : lang;
  const words = (md: string) => <RichText blocks={parseMarkdown(inLang(md, inUrl))} />;
  /* a question is answered by the parts it is about, and by the templates it is about */
  const shown = sections.flatMap((s) => {
    const list = s.library ? askedFor(LIBRARY[s.library], about) : [];
    return (s.library ? list.length > 0 : about(`${s.title} ${s.also} ${s.body} ${s.after ?? ""}`)) ? [{ s, list }] : [];
  });
  // what can be used at once goes before what has to be read
  if (asked) shown.sort((a, b) => Number(!!b.s.library) - Number(!!a.s.library));

  return (
    <>
      {sections.some((s) => s.example || s.library || s.code) && (
        <FilterBar>
          <Field label="Code in">
            <Segmented options={LANGS} value={lang} onChange={onLang} label={(l) => languageById(l).label} />
          </Field>
        </FilterBar>
      )}
      <Parts of={shown.map(({ s }) => s)}>
        {shown.map(({ s, list }) => {
          const beside = picture(s);
          return (
            <section key={s.id} id={s.id} className="guide__part" aria-label={s.title}>
              <Heading of={s} lang={inUrl} />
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
              {s.code && <CodePane label={languageById(lang).label} text={s.code[lang]} lang={lang} numbered />}
              {s.example && (
                <Example ready={LIBRARY[s.example.kind].find((r) => r.id === s.example!.id)!} lang={lang} />
              )}
              {s.library && <Library list={list} found={asked} lang={lang} named={named} />}
            </section>
          );
        })}
        {!shown.length && <NoAnswer q={q} lang={inUrl} onClear={() => onQ("")}>nothing on this page is about that</NoAnswer>}
      </Parts>
    </>
  );
}

function FromUrl({ sections }: { sections: HelpSection[] }) {
  const { get, set } = useUrlState();
  const { q, ask } = useQuestion();
  const lang = LANGS.find((l) => l === get("lang")) ?? LANGS[0];
  return <Page sections={sections} lang={lang} onLang={(l) => set({ lang: l === LANGS[0] ? null : l })} q={q} onQ={ask} />;
}

/**
 * A guide: its parts named down the side, each with its words and a picture of
 * what they are about, or only the parts that what is asked in the bar is about.
 * The part being read is marked, and each has a link of its own to copy. Its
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
