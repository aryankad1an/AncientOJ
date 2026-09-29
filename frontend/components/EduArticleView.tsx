import Link from "next/link";
import { ArticleRow } from "./ArticleRow";
import { ProblemRow } from "./ProblemRow";
import { Block, Feed, FeedEmpty, RichText, SectionBar } from "./ui";
import {
  ARTICLES,
  EDU_FREQUENCY,
  LEADS_TO,
  categoryById,
  findArticle,
  learnerTier,
  problemByCode,
  sectionById,
  siblingArticles,
  tierName,
  type EduArticle,
} from "@/lib/content";

const resolve = (ids: string[]) =>
  ids.map(findArticle).filter((a): a is EduArticle => Boolean(a));

/** One entry of the curriculum. Most have no notes yet, and say so. */
export function EduArticleView({ article }: { article: EduArticle }) {
  const category = categoryById(article.category);
  const section = sectionById(article.section);
  const needs = resolve(article.needs);
  const leadsTo = resolve(LEADS_TO[article.id] ?? []);
  const siblings = siblingArticles(article);
  const problems = article.problems
    .map(problemByCode)
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  const written = Boolean(article.body?.length);
  const next = ARTICLES.find((a) => a.n === article.n + 1);
  const prev = ARTICLES.find((a) => a.n === article.n - 1);

  return (
    <article>
      <div className="subbar">
        <div className="bar">
          <Link className="mono dim backlink" href="/edu">
            ← curriculum
          </Link>
          {category && (
            <Link className="mono dim backlink" href={`/edu?cat=${category.id}`}>
              {category.name}
            </Link>
          )}
          {section && <span className="mono dim plain">{section.name}</span>}
          <span className="bar__end mono dim plain">
            {article.learners.toLocaleString("en-GB")} people ·{" "}
            {tierName(EDU_FREQUENCY, learnerTier(article.learners))}
          </span>
        </div>
      </div>

      <header className="art-head">
        <span className="mono dim art-head__kicker">entry {article.n} of {ARTICLES.length}</span>
        <h1 className="h2">{article.title}</h1>
      </header>

      <SectionBar label="Notes" meta={written ? undefined : "not written yet"} />
      <Block>
        {written ? (
          <RichText blocks={article.body ?? []} />
        ) : (
          <p className="mono dim plain edu__todo">
            Nobody has written this one up yet.
          </p>
        )}
      </Block>

      <SectionBar label="Read first" meta={`${needs.length}`} />
      {needs.length > 0 ? (
        <div className="ents">
          {needs.map((a) => (
            <ArticleRow key={a.id} article={a} showSection />
          ))}
        </div>
      ) : (
        <Block>
          <p className="mono dim plain">Nothing — this is a starting point.</p>
        </Block>
      )}

      {leadsTo.length > 0 && (
        <>
          <SectionBar label="Leads to" meta={`${leadsTo.length}`} />
          <div className="ents">
            {leadsTo.map((a) => (
              <ArticleRow key={a.id} article={a} showSection />
            ))}
          </div>
        </>
      )}

      <SectionBar label="Practise on" meta={`${problems.length}`} />
      <Feed>
        {problems.map((p) => (
          <ProblemRow key={p.code} problem={p} showTags />
        ))}
        {problems.length === 0 && (
          <FeedEmpty>No problem in the archive is filed under this entry yet.</FeedEmpty>
        )}
      </Feed>

      {siblings.length > 0 && (
        <>
          <SectionBar label={section?.name ?? "Alongside"} meta={`${siblings.length} more`} />
          <div className="ents">
            {siblings.map((a) => (
              <ArticleRow key={a.id} article={a} />
            ))}
          </div>
        </>
      )}

      <nav className="edu__nav" aria-label="Curriculum order">
        {prev ? (
          <Link className="mono dim backlink" href={`/edu/${prev.id}`}>
            ← {prev.n}. {prev.title}
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link className="mono dim backlink edu__next" href={`/edu/${next.id}`}>
            {next.n}. {next.title} →
          </Link>
        )}
      </nav>
    </article>
  );
}
