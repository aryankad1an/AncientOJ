"use client";

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { Feed, FeedEmpty, FeedRow, FilterBar, SearchField, Spot, TextButton } from "../ui";
import { HelpHead } from "./HelpHead";
import { Parts } from "./Parts";
import { ASKED, HELP_GROUPS, HOME_PARTS, searchHelp } from "@/lib/help";
import { helpHref, hrefIn } from "@/lib/helplinks";
import { useUrlState } from "@/lib/urlstate";

const Part = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} className="guide__part" aria-label={title}>
    <header className="guide__head"><h2>{title}</h2></header>
    {children}
  </section>
);

/** A place in the help. The whole row is its link. */
const Row = ({ href, title, body, sub }: { href: string; title: ReactNode; body?: ReactNode; sub?: ReactNode }) => (
  <FeedRow className="row--help" title={<Link className="row__link" href={href}>{title}</Link>} body={body} sub={sub} />
);

/** Every guide, and what is asked most. */
function Contents({ lang }: { lang: string }) {
  const [asked] = HOME_PARTS;
  return (
    <Parts of={HOME_PARTS}>
      <Part {...asked}>
        <ul className="asked">
          {ASKED.map((a) => <li key={a.href}><Link href={hrefIn(a.href, lang)}>{a.q}</Link></li>)}
        </ul>
      </Part>
      {HELP_GROUPS.map((g) => (
        <Part key={g.id} id={g.id} title={g.label}>
          <Feed>
            {g.topics.map((t) => <Row key={t.id} href={helpHref(t.id, lang)} title={t.label} body={t.blurb} />)}
          </Feed>
        </Part>
      ))}
    </Parts>
  );
}

/** What the guides say about a question. */
function Answers({ q, lang, onClear }: { q: string; lang: string; onClear: () => void }) {
  const { hits, close } = searchHelp(q);
  if (!hits.length)
    return (
      <Parts of={[]}>
        <FeedEmpty action={<TextButton onClick={onClear}>show every guide</TextButton>}>nothing in the help is about that</FeedEmpty>
      </Parts>
    );
  const found = { id: "found", title: close ? "Closest results" : `${hits.length} found` };
  return (
    <Parts of={[found]}>
      <Part {...found}>
        {close && <p>Nothing has all of those words.</p>}
        <Feed>
          {hits.map((h) => <Row key={`${h.href} ${h.title}`} href={hrefIn(h.href, lang)} title={h.title} body={h.line} sub={h.on} />)}
        </Feed>
      </Part>
    </Parts>
  );
}

function Page({ q, lang, onQ }: { q: string; lang: string; onQ: (v: string) => void }) {
  return (
    <>
      <FilterBar
        end={
          <Spot name="help-search">
            <SearchField value={q} onChange={onQ} label="Search the help" placeholder="search the help" />
          </Spot>
        }
      >
        {null}
      </FilterBar>
      {q.trim() ? <Answers q={q} lang={lang} onClear={() => onQ("")} /> : <Contents lang={lang} />}
    </>
  );
}

function FromUrl() {
  const { get, setAll } = useUrlState();
  return <Page q={get("q")} lang={get("lang")} onQ={(v) => setAll("q", v ? [v] : [], true)} />;
}

/**
 * The way into the help, laid out as a guide is: a search over all of it, and
 * every guide. What is searched for is in the address.
 */
export function HelpHome() {
  return (
    <article>
      <HelpHead title="All guides">Search every guide at once, or pick one to read.</HelpHead>
      <Suspense fallback={<Page q="" lang="" onQ={() => {}} />}>
        <FromUrl />
      </Suspense>
    </article>
  );
}
