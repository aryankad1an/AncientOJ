"use client";

import { CodeField } from "../CodeField";
import { BuildNote } from "../BuildNote";
import { BarButton, Block, SectionBar, Spot, useReadOnly } from "../../ui";
import { languageById } from "@/lib/content";
import { isStarter } from "@/lib/labs";
import { cannotRun, patchProject, startBuild, useBuild, type Project } from "@/lib/projects";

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
  const { running } = useBuild(project.id);
  const locked = useReadOnly();
  const written = !isStarter("solution", solution.code);

  return (
    <>
      <SectionBar
        label="Solution"
        actions={
          <Spot name="solution-run">
            <BarButton
              on
              onClick={() => void startBuild(project.id)}
              disabled={locked ? cannotRun(project, running) : !written ? "write the solution first" : cannotRun(project, running)}
              title="runs the solution on every test"
            >
              {running ? "running…" : "run all tests"}
            </BarButton>
          </Spot>
        }
        meta={isStarter("solution", solution.code) ? "not written" : languageById(solution.lang).label}
      />
      {(written || !locked) && <BuildNote id={project.id} tally />}
      <Block>
        <CodeField
          label="Reference solution"
          hint={
            locked && !written
              ? "No solution is kept with this problem."
              : project.tests.length === 0
              ? "Add a test in Tests to run your solution."
              : "Your solution generates expected answers unless a test supplies its own."
          }
          onRun={() => {
            if (written && !cannotRun(project, running)) void startBuild(project.id);
          }}
          kind="solution"
          slot={`${project.id}:solution`}
          lang={solution.lang}
          code={solution.code}
          onChange={set}
        />
      </Block>
    </>
  );
}
