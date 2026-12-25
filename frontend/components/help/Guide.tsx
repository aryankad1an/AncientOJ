"use client";

import { Suspense } from "react";
import { CodePane, DataPane, DefList, Field, FilterBar, LabelledSection, RichText, Segmented } from "../ui";
import { languageById } from "@/lib/content";
import { EXAMPLE_LANGS, type ExampleLang, type HelpSection } from "@/lib/help";
import { toolkitOf } from "@/lib/labs";
import { parseMarkdown } from "@/lib/markdown";
import { useUrlState } from "@/lib/urlstate";

/** How each language names what a checker reads. */
const STREAMS: Record<ExampleLang, [what: string, how: string][]> = {
  cpp20: [
    ["what the submission printed", "cin"],
    ["the test’s input", "inp"],
    ["the expected output", "ans"],
  ],
  python3: [
    ["what the submission printed", "sys.stdin"],
    ["the test’s input", "inp"],
    ["the expected output", "ans"],
  ],
};

/** a line longer than this wants the whole width, not a third of it */
const BRIEF = 20;

const pairs = (rows: [string, string][]) => (
  <DefList termWidth={230} rows={rows.map(([what, how]) => [what, <code key={how} className="plain">{how}</code>])} />
);

function Steps({ sections, lang, onLang }: { sections: HelpSection[]; lang: ExampleLang; onLang?: (v: ExampleLang) => void }) {
  return (
    <>
      {sections.some((s) => s.code) && (
        <FilterBar>
          <Field label="Examples in">
            <Segmented options={EXAMPLE_LANGS} value={lang} onChange={onLang} label={(l) => languageById(l).label} />
          </Field>
        </FilterBar>
      )}
      {sections.map((s) => (
        <LabelledSection key={s.title} label={s.title}>
          <div className="guide">
            <RichText blocks={parseMarkdown(s.body)} />
            {s.toolkit && pairs(toolkitOf(s.toolkit, lang).map((r) => [r.what, r.how]))}
            {s.streams && pairs(STREAMS[lang])}
            {s.code && <CodePane label={languageById(lang).label} text={s.code[lang]} copy={s.code[lang]} numbered />}
            {s.shows && (
              <div className="guide__shows" data-long={s.shows.some((f) => f.text.split("\n").some((l) => l.length > BRIEF)) || undefined}>
                {s.shows.map((f) => <DataPane key={f.label} label={f.label} text={f.text} />)}
              </div>
            )}
            {s.after && <RichText blocks={parseMarkdown(s.after)} />}
          </div>
        </LabelledSection>
      ))}
    </>
  );
}

function FromUrl({ sections }: { sections: HelpSection[] }) {
  const { get, set } = useUrlState();
  const lang = EXAMPLE_LANGS.find((l) => l === get("lang")) ?? EXAMPLE_LANGS[0];
  return <Steps sections={sections} lang={lang} onLang={(l) => set({ lang: l === EXAMPLE_LANGS[0] ? null : l })} />;
}

/**
 * A guide, step by step. Its examples are all in one language at a time, which
 * is in the address, so a link can point at the Python ones.
 */
export function Guide({ sections }: { sections: HelpSection[] }) {
  return (
    <Suspense fallback={<Steps sections={sections} lang={EXAMPLE_LANGS[0]} />}>
      <FromUrl sections={sections} />
    </Suspense>
  );
}
