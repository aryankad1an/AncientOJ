"use client";

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { Feed, FeedRow } from "../ui";
import { Parts } from "./Parts";
import { NoAnswer, useQuestion } from "./question";
import { ASKED, HELP_GROUPS, HOME_PARTS, searchHelp } from "@/lib/help";
import { helpHref, hrefIn } from "@/lib/helplinks";
import { useUrlState } from "@/lib/urlstate";

/** A list under its name, which is set as the headings of the lists inside a guide are. */
const Part = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} className="guide__part guide__list" aria-label={title}>
    <h2 className="mono dim">{title}</h2>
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
        <NoAnswer onClear={onClear}>nothing in the help is about that</NoAnswer>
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

function FromUrl() {
  const { q, ask } = useQuestion();
  const lang = useUrlState().get("lang");
  return q.trim() ? <Answers q={q} lang={lang} onClear={() => ask("")} /> : <Contents lang={lang} />;
}

/** The way into the help, laid out as a guide is: every guide, or what they say about what is asked in the bar. */
export function HelpHome() {
  return (
    <article>
      <Suspense fallback={<Contents lang="" />}>
        <FromUrl />
      </Suspense>
    </article>
  );
}
