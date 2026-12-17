"use client";

import { CodeField } from "../CodeField";
import { BuildNote } from "../BuildNote";
import { BarButton, Block, SectionBar } from "../../ui";
import { languageById } from "@/lib/content";
import { isStarter } from "@/lib/labs";
import { patchProject, startBuild, useBuild, type Project } from "@/lib/projects";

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
  const written = !isStarter("solution", solution.code);

  return (
    <>
      <SectionBar
        label="Solution"
        actions={
          <BarButton
            on
            onClick={() => void startBuild(project.id)}
            disabled={running || !written || project.tests.length === 0}
            title={written ? "builds every test and judges the solution on them" : "write the solution first"}
          >
            {running ? "running…" : "run all tests"}
          </BarButton>
        }
        meta={isStarter("solution", solution.code) ? "not written" : languageById(solution.lang).label}
      />
      <Block>
        <CodeField
          label="Reference solution"
          hint={
            project.tests.length === 0
              ? "Add a test in Tests to run your solution."
              : "Your solution generates expected answers unless a test supplies its own."
          }
          onRun={() => {
            if (written && project.tests.length && !running) void startBuild(project.id);
          }}
          kind="solution"
          slot={`${project.id}:solution`}
          lang={solution.lang}
          code={solution.code}
          onChange={set}
        />
      </Block>
      <BuildNote id={project.id} tally />
    </>
  );
}
