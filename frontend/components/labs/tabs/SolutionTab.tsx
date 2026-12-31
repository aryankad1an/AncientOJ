"use client";

import { CodeField } from "../CodeField";
import { BuildNote } from "../BuildNote";
import { RunAll, RunBar, useRunAll } from "../RunAll";
import { Block, SectionBar, useReadOnly } from "../../ui";
import { languageById } from "@/lib/content";
import { isStarter } from "@/lib/labs";
import { patchProject, type Project } from "@/lib/projects";

/**
 * The reference solution: what a correct answer is, written out.
 *
 * It is the source of every expected answer the test set does not type by hand,
 * so it is a section of its own rather than a field on the test that uses it.
 */
export function SolutionTab({ project }: { project: Project }) {
  const { solution } = project;
  const set = (patch: Partial<Project["solution"]>) =>
    patchProject(project.id, { solution: { ...solution, ...patch } });
  const { refused, run } = useRunAll(project);
  const locked = useReadOnly();
  const written = !isStarter("solution", solution.code);
  // a problem kept without its solution has nothing to run
  const runs = written || !locked;
  const why = locked || written ? refused : "write the solution first";

  return (
    <>
      <SectionBar
        label="Solution"
        actions={<RunAll id={project.id} at="solution-run" disabled={why} title="runs the solution on every test" />}
        meta={written ? languageById(solution.lang).label : "not written"}
      />
      {runs && <BuildNote id={project.id} of="verdict" />}
      <Block>
        <CodeField
          label="Reference solution"
          hint={
            locked && !written
              ? "No solution is kept with this problem."
              : "Your solution generates expected answers unless a test supplies its own."
          }
          onRun={() => {
            if (written) run();
          }}
          kind="solution"
          slot={`${project.id}:solution`}
          lang={solution.lang}
          code={solution.code}
          onChange={set}
        />
      </Block>
      {runs && <RunBar id={project.id} of="verdict" at="solution-run" disabled={why} />}
    </>
  );
}
