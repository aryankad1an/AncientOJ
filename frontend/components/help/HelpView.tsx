import Link from "next/link";
import { BackLink, Block, RichLine, SectionBar } from "../ui";
import { Recipes, Spec } from "../labs/Recipes";
import { SyntaxRows } from "./SyntaxRows";
import { Specimen } from "./Specimen";
import { Reference } from "./Reference";
import { GUIDES, SYNTAX, toolkitOf } from "@/lib/labs";
import { LANGUAGES } from "@/lib/content";
import { spans } from "@/lib/markdown";
import { HELP_GROUPS, helpHref, type HelpTopic } from "@/lib/help";
import { isProseMode, type ProseMode } from "@/lib/prose";

/** One help page: what the thing is, what it is handed, and a worked example. */
export function HelpView({ topic }: { topic: HelpTopic }) {
  return (
    <article>
      <Block>
        <header className="phead">
          <BackLink href="/help">help</BackLink>
          <h1 className="h2 phead__title">{topic.label}</h1>
          <p className="hlp__blurb">
            <RichLine spans={spans(topic.blurb)} />
          </p>
        </header>
      </Block>

      {topic.sections.map((s) => (
        <section key={s.heading}>
          <SectionBar label={s.heading} />
          <Block>
            {s.body && (
              <p className="hlp__body">
                <RichLine spans={spans(s.body)} />
              </p>
            )}
            {s.list && (
              <ul className="hlp__list">
                {s.list.map((line) => (
                  <li key={line} className="hlp__item">
                    <RichLine spans={spans(line)} />
                  </li>
                ))}
              </ul>
            )}
            {s.example &&
              (isProseMode(s.example.lang) ? (
                <div className="hlp__ex">
                  <Specimen src={s.example.code} mode={s.example.lang} />
                </div>
              ) : (
                <pre className="mono hlp__code">
                  <code>{s.example.code}</code>
                </pre>
              ))}
          </Block>
        </section>
      ))}

      {topic.kind === "guide" ? null : topic.kind === "reference" ? (
        <Reference rows={SYNTAX[topic.syntax] ?? []} />
      ) : topic.kind === "syntax" ? (
        <>
          <SectionBar label="Everything that reads" />
          <div className="syn">
            <SyntaxRows rows={SYNTAX[topic.syntax] ?? []} mode={topic.syntax as ProseMode} />
          </div>
        </>
      ) : (
        <>
          <SectionBar label="The contract" meta="what it gets, what it returns" />
          <Block>
            <div className="hlp__spec">
              <Recipes rows={GUIDES[topic.program] ?? []} />
            </div>
          </Block>

          {LANGUAGES.filter((l) => toolkitOf(topic.program, l.id).length > 0).length > 0 && (
            <>
              <SectionBar label="What you are given" meta="per language" />
              <Block>
                <div className="hlp__kits">
                  {LANGUAGES.map((l) => {
                    const kit = toolkitOf(topic.program, l.id);
                    return kit.length === 0 ? null : <Spec key={l.id} label={l.label} rows={kit} />;
                  })}
                </div>
              </Block>
            </>
          )}
        </>
      )}

      <SectionBar label="Other help" />
      <Block>
        <nav className="hlp__more" aria-label="Other help">
          {HELP_GROUPS.map((g) => (
            <div key={g.id} className="hlp__grp">
              <span className="mono dim">{g.label}</span>
              {g.topics
                .filter((t) => t.id !== topic.id)
                .map((t) => (
                  <Link key={t.id} className="mono hlp__link" href={helpHref(t.id)}>
                    {t.label}
                  </Link>
                ))}
            </div>
          ))}
        </nav>
      </Block>
    </article>
  );
}
