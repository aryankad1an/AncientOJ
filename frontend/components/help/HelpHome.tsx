"use client";

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { Feed, FeedEmpty, FeedRow, FilterBar, PageHead, SearchField, SectionBar, Spot, SubBar, TextButton } from "../ui";
import { TipsSwitch } from "./TipsSwitch";
import { ASKED, HELP_GROUPS, searchHelp } from "@/lib/help";
import { helpHref } from "@/lib/helplinks";
import { useUrlState } from "@/lib/urlstate";

/** A place in the help. The whole row is its link. */
const Row = ({ href, title, body, sub }: { href: string; title: ReactNode; body?: ReactNode; sub?: ReactNode }) => (
  <FeedRow className="row--help" title={<Link className="row__link" href={href}>{title}</Link>} body={body} sub={sub} />
);

/** Every guide, and what is asked most. */
function Contents() {
  return (
    <>
      <section aria-label="Common questions">
        <SectionBar label="Common questions" />
        <ul className="asked">
          {ASKED.map((a) => <li key={a.href}><Link href={a.href}>{a.q}</Link></li>)}
        </ul>
      </section>
      {HELP_GROUPS.map((g) => (
        <section key={g.id} aria-label={g.label}>
          <SectionBar label={g.label} />
          <Feed>
            {g.topics.map((t) => <Row key={t.id} href={helpHref(t.id)} title={t.label} body={t.blurb} />)}
          </Feed>
        </section>
      ))}
    </>
  );
}

/** What the guides say about a question. */
function Answers({ q, onClear }: { q: string; onClear: () => void }) {
  const { hits, close } = searchHelp(q);
  if (!hits.length)
    return <FeedEmpty action={<TextButton onClick={onClear}>show every guide</TextButton>}>Nothing in the help is about that.</FeedEmpty>;
  return (
    <section aria-label="What was found">
      <SectionBar label={close ? "Nothing has all of those words. The closest" : `${hits.length} found`} />
      <Feed>
        {hits.map((h) => <Row key={`${h.href} ${h.title}`} href={h.href} title={h.title} body={h.line} sub={h.on} />)}
      </Feed>
    </section>
  );
}

function Page({ q, onQ }: { q: string; onQ: (v: string) => void }) {
  return (
    <main className="shelf">
      <PageHead scene="slabs" title="Help" />
      <SubBar>
        <FilterBar
          lead={
            <Spot name="help-search">
              <SearchField value={q} onChange={onQ} label="Search the help" placeholder="search the help" />
            </Spot>
          }
          end={<TipsSwitch />}
        >
          {null}
        </FilterBar>
      </SubBar>
      {q.trim() ? <Answers q={q} onClear={() => onQ("")} /> : <Contents />}
    </main>
  );
}

function FromUrl() {
  const { get, setAll } = useUrlState();
  return <Page q={get("q")} onQ={(v) => setAll("q", v ? [v] : [], true)} />;
}

/** The way into the help: a search over all of it, and every guide. What is searched for is in the address. */
export function HelpHome() {
  return (
    <Suspense fallback={<Page q="" onQ={() => {}} />}>
      <FromUrl />
    </Suspense>
  );
}
