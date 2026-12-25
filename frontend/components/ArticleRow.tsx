// TBD in other phases: Edu. No page uses this yet; it is kept for when the section is built.
import Link from "next/link";
import {
  EDU_FREQUENCY,
  eduHref,
  learnerTier,
  sectionById,
  tierName,
  type EduArticle,
} from "@/lib/content";
import { tip } from "./ui/Tip";

/** One line of the index: number, title, and how many have worked through it. */
export function ArticleRow({
  article,
  /** where it sits, for lists that are not already grouped by section */
  showSection = false,
}: {
  article: EduArticle;
  showSection?: boolean;
}) {
  const written = Boolean(article.body?.length);
  const section = showSection ? sectionById(article.section) : null;

  return (
    <Link className="ent" href={eduHref(article.id)}>
      <span className="mono dim ent__n">{article.n}</span>

      <span className="ent__main">
        <span className="ent__title">{article.title}</span>
        {section && <span className="mono dim plain ent__where">{section.name}</span>}
      </span>

      <span className="mono dim plain ent__note" data-on={written || undefined}>
        {written ? "notes" : ""}
      </span>

      <span
        className="mono ent__learners"
        {...tip(`${article.learners.toLocaleString("en-GB")} people — ${tierName(EDU_FREQUENCY, learnerTier(article.learners))}`)}
      >
        <span className="dim">{article.learners.toLocaleString("en-GB")}</span>
      </span>
    </Link>
  );
}
