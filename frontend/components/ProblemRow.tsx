import Link from "next/link";
import { Tags, Disclosure, LevelMark, ReviewMark, SolveMark } from "./ui";
import { fmt, orgName, problemHref, waitingHref, type Problem } from "@/lib/content";

/** One line of the problemset. Cell order matches the header exactly. */
export function ProblemRow({ problem, showTags, solved, toReview }: {
  problem: Problem;
  showTags: boolean;
  /** whether the reader solved it; nothing for one they have not tried */
  solved?: boolean;
  /** it is listed for what waits for approval, so it opens on that */
  toReview?: boolean;
}) {
  return (
    <Link className="ptab__row" href={toReview && problem.waiting ? waitingHref(problem.code) : problemHref(problem.code)}>
      <span className="mono dim">{problem.code.replace("AOJ-", "")}</span>

      <span className="ptab__title">
        <span className="ptab__name">{problem.title}</span>
        <span className="ptab__marks">
          {problem.difficulty !== "unrated" && <LevelMark level={problem.difficulty} />}
          {solved !== undefined && <SolveMark solved={solved} />}
          {problem.approved === false ? <ReviewMark kind="waiting" /> : problem.waiting && <ReviewMark kind="newer" />}
        </span>
        <Disclosure open={showTags} className="disc--tags">
          <Tags items={problem.tags} />
        </Disclosure>
      </span>

      <span className="ptab__who mono">
        <span>{problem.author}</span>
        <span className="dim">{problem.org ? orgName(problem.org) : "public"}</span>
      </span>

      {/* three cells of the table; below it, where there are no column heads, one
          wrapping line that names its own numbers */}
      <span className="ptab__stats">
        <span className="ptab__num mono">
          {problem.solved.toLocaleString("en-GB")}
          <span className="ptab__unit"> solved</span>
        </span>
        <span className="ptab__num mono">
          {problem.acceptance}%<span className="ptab__unit"> accepted</span>
        </span>
        <span className="mono dim ptab__added">{fmt(problem.added)}</span>
      </span>
    </Link>
  );
}
