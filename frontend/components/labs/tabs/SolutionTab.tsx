// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
"use client";

import { CodeField } from "../CodeField";
import { Block, SectionBar } from "../../ui";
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

  return (
    <>
      <SectionBar
        label="Solution"
        meta={
          isStarter("solution", solution.code) ? "not written" : languageById(solution.lang).label
        }
      />
      <Block>
        <CodeField
          label="Reference solution"
          hint="every test that takes its answer from the solution takes it from this"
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
