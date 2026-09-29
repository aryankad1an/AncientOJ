import Link from "next/link";
import { Block, SectionBar } from "@/components/ui";
import { HELP_GROUPS, helpHref } from "@/lib/help";

export const metadata = { title: "Help — AncientOJ" };

export default function HelpIndex() {
  return (
    <article>
      <Block>
        <header className="phead">
          <span className="mono dim">help</span>
          <h1 className="h2 phead__title">How AncientOJ works</h1>
          <p className="hlp__blurb">
            Getting around, solving, writing on the blog and joining organisations — then
            everything a setter needs, from the statement to the checker.
          </p>
        </header>
      </Block>

      {HELP_GROUPS.map((g) => (
        <section key={g.id} aria-label={g.label}>
          <SectionBar label={g.label} meta={`${g.topics.length} topics`} />
          <p className="mono dim plain hlp__grp-b">{g.blurb}</p>
          <div className="hlp__index">
            {g.topics.map((t, i) => (
              <Link key={t.id} className="hlp__row" href={helpHref(t.id)}>
                <span className="mono dim hlp__row-n">{String(i + 1).padStart(2, "0")}</span>
                <span className="hlp__row-t">{t.label}</span>
                <span className="dim hlp__row-b">{t.blurb}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </article>
  );
}
