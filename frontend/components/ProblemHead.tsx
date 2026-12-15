import { ReviewMark, UserLink } from "./ui";
import type { FullProblem } from "@/lib/content";

export function ProblemHead({ problem }: { problem: FullProblem }) {
  return (
    <header className="phead">
      <h1 className="h2 phead__title">{problem.title}</h1>
      <div className="phead__meta mono dim">
        <UserLink handle={problem.author} />
        {problem.withdrawn ? <ReviewMark kind="withdrawn" /> : problem.approved === false && <ReviewMark kind="unreviewed" />}
      </div>
    </header>
  );
}
