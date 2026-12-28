"use client";

import { useState, type ReactNode } from "react";
import { DefList, LevelMark, ReviewMark, Spot, Tags, TextButton, UserLink } from "./ui";
import { ms, type FullProblem } from "@/lib/content";

/** What the problem is called, whose it is, and the limits it is judged under. */
export function ProblemHead({ problem, edit }: {
  problem: FullProblem;
  /** the way to change the limits, where they can be */
  edit?: ReactNode;
}) {
  // what it is about gives half of it away, so it is shown when asked for
  const [tags, showTags] = useState(false);
  return (
    <header className="phead">
      <h1 className="h2 phead__title">{problem.title}</h1>
      <div className="phead__meta mono dim">
        <Spot name="person"><UserLink handle={problem.author} /></Spot>
        {problem.withdrawn ? <ReviewMark kind="withdrawn" /> : problem.approved === false && <ReviewMark kind="unreviewed" />}
        {problem.tags.length > 0 && (
          <span className="phead__tags">
            <Spot name="problem-tags">
              <TextButton expanded={tags} onClick={() => showTags(!tags)}>{tags ? "hide tags" : "show tags"}</TextButton>
            </Spot>
            {tags && <Tags items={problem.tags} />}
          </span>
        )}
      </div>
      <div className="phead__limits">
        <DefList
          rows={[
            ["Time limit", ms(problem.limits.timeMs)],
            ["Memory limit", `${problem.limits.memoryMb} MB`],
            ...(problem.difficulty === "unrated" ? [] : [["Level", <LevelMark key="level" level={problem.difficulty} />] as [string, ReactNode]]),
          ]}
        />
        {edit}
      </div>
    </header>
  );
}
