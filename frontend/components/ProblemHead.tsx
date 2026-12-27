import type { ReactNode } from "react";
import { DefList, ReviewMark, Spot, UserLink } from "./ui";
import { ms, type FullProblem } from "@/lib/content";

/** What the problem is called, whose it is, and the limits it is judged under. */
export function ProblemHead({ problem, edit }: {
  problem: FullProblem;
  /** the way to change the limits, where they can be */
  edit?: ReactNode;
}) {
  return (
    <header className="phead">
      <h1 className="h2 phead__title">{problem.title}</h1>
      <div className="phead__meta mono dim">
        <Spot name="person"><UserLink handle={problem.author} /></Spot>
        {problem.withdrawn ? <ReviewMark kind="withdrawn" /> : problem.approved === false && <ReviewMark kind="unreviewed" />}
      </div>
      <div className="phead__limits">
        <DefList
          rows={[
            ["Time limit", ms(problem.limits.timeMs)],
            ["Memory limit", `${problem.limits.memoryMb} MB`],
          ]}
        />
        {edit}
      </div>
    </header>
  );
}
