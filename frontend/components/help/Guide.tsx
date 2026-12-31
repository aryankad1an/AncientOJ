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
import { finder, wordsIn, type HelpSection } from "@/lib/help";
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

/** What stands beside the words of a section, or of a step. */
function picture(s: Pick<HelpSection, "tries" | "shows" | "reads">): ReactNode {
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

/** Words, and what they are about beside them, where there is something. */
function Pair({ beside, children }: { beside: ReactNode; children: ReactNode }) {
  return (
    <div className="guide__pair" data-lone={!beside || undefined}>
      <div className="guide__words">{children}</div>
      {beside && <div className="guide__pic">{beside}</div>}
    </div>
  );
}

/** A row of a walkthrough: its name down the side, and all there is to do and see in it beside that. */
function Row({ name, n, children }: { name: string; n?: number; children: ReactNode }) {
  return (
    <>
      <h3>{n && <span className="mono dim">step {n}</span>} {name}</h3>
      <div className="guide__do">{children}</div>
    </>
  );
}

/** A whole program, in the language the page is read in. */
const Program = ({ code, lang }: { code: Record<string, string>; lang: string }) => (
  <CodePane label={languageById(lang).label} text={code[lang]} lang={lang} numbered />
);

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
    return (s.library ? list.length > 0 : about(`${s.title} ${s.also} ${wordsIn(s)}`)) ? [{ s, list }] : [];
  });
  // what can be used at once goes before what has to be read
  if (asked) shown.sort((a, b) => Number(!!b.s.library) - Number(!!a.s.library));

  return (
    <>
      {sections.some((s) => s.example || s.library || s.code || s.steps?.some((step) => step.code)) && (
        <FilterBar>
          <Field label="Code in">
            <Segmented options={LANGS} value={lang} onChange={onLang} label={(l) => languageById(l).label} />
          </Field>
        </FilterBar>
      )}
      <Parts of={shown.map(({ s }) => s)}>
        {shown.map(({ s, list }) => (
          <section key={s.id} id={s.id} className="guide__part" aria-label={s.title}>
            <Heading of={s} lang={inUrl} />
            <Pair beside={s.steps ? null : picture(s)}>
              {words(s.body)}
              {s.toolkit && pairs(toolkitOf(s.toolkit, lang).map((r) => [r.what, r.how]))}
              {s.streams && pairs([["what the submission printed", STDIN[lang]], ["the test’s input", "inp"], ["the expected output", "ans"]])}
              {s.stdin && pairs([["the test", STDIN[lang]]])}
              {s.after && words(s.after)}
            </Pair>
            {s.code && <Program code={s.code} lang={lang} />}
            {s.example && (
              <Example ready={LIBRARY[s.example.kind].find((r) => r.id === s.example!.id)!} lang={lang} />
            )}
            {s.library && <Library list={list} found={asked} lang={lang} named={named} />}
            {s.steps && (
              <div className="guide__steps">
                {s.tries && <div className="guide__step"><Row name="The problem">{picture(s)}</Row></div>}
                <ol>
                  {s.steps.map((step, i) => (
                    <li key={step.title} className="guide__step">
                      <Row name={step.title} n={i + 1}>
                        <div className="guide__words">{words(step.body)}</div>
                        {picture(step)}
                        {step.code && <Program code={step.code} lang={lang} />}
                        {step.after && <div className="guide__words">{words(step.after)}</div>}
                      </Row>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        ))}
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
