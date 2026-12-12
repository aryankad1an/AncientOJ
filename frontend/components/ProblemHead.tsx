// TBD in other phases: Problemset. No page uses this yet; it is kept for when the section is built.
import { DefList, LevelMark, Tags, UserList } from "./ui";
import { checkerLabel } from "@/lib/labs";
import { fmt, ms, orgName, type FullProblem } from "@/lib/content";

/** The head of a problem page. Shared by the published page and the builder's overview rail. */
export function ProblemHead({ problem }: { problem: FullProblem }) {
  return (
    <header className="phead">
      <span className="mono dim">{problem.code.replace("AOJ-", "")}</span>
      <h1 className="h2 phead__title">{problem.title}</h1>
      <div className="phead__meta mono dim">
        <LevelMark level={problem.difficulty} />
        <UserList handles={[problem.author, ...(problem.coauthors ?? [])]} />
        <span>{problem.org ? orgName(problem.org) : "public"}</span>
        <span>{fmt(problem.added)}</span>
      </div>
      <Tags items={problem.tags} />

      <div className="phead__limits">
        <DefList
          termWidth={150}
          rows={[
            ["time limit", ms(problem.limits.timeMs)],
            ["memory limit", `${problem.limits.memoryMb} MB`],
            ["checker", checkerLabel(problem.checker)],
            ["solved by", problem.solved.toLocaleString("en-GB")],
            ["acceptance", `${problem.acceptance}%`],
          ]}
        />
      </div>
    </header>
  );
}
