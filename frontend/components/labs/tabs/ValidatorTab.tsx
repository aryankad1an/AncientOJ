"use client";

import { BarButton, Block, SectionBar, Spot, TextLink, useReadOnly } from "../../ui";
import { BuildNote } from "../BuildNote";
import { CodeField } from "../CodeField";
import { shelfOf } from "../LabTemplates";
import { languageById } from "@/lib/content";
import { starterOf } from "@/lib/labs";
import { cannotRun, patchProject, startBuild, useBuild, validates, type Project } from "@/lib/projects";

/**
 * The setter's validator: a function that reads a test and says if it is a
 * valid one. It is optional. What an editor starts with is not run until it is
 * changed, and until then the project has a warning in its place.
 */
export function ValidatorTab({ project }: { project: Project }) {
  const { validator: v } = project;
  const { running } = useBuild(project.id);
  const locked = useReadOnly();
  const written = validates(project);
  // one from before there was a step to run it was handed something else, and is started again
  const code = v.reads ? v.code : starterOf("validator", v.lang);
  const idle = locked ? cannotRun(project, running) : !written ? "write the validator first" : cannotRun(project, running);

  return (
    <>
      <SectionBar
        label="Validator"
        meta={written ? languageById(v.lang).label : "optional, not written"}
        actions={
          <>
            <TextLink href="/help/validators">how to write one</TextLink>
            <Spot name="validator">
              <BarButton
                on
                onClick={() => void startBuild(project.id)}
                disabled={idle}
                title="checks every test with this validator, then runs the solution on it"
              >
                {running ? "running…" : "run all tests"}
              </BarButton>
            </Spot>
          </>
        }
      />
      {written && <BuildNote id={project.id} tally />}
      <Block>
        <CodeField
          label="Validator program"
          hint={
            locked && !written
              ? "No validator is kept with this problem."
              : "Reads one test from standard input, and returns true if it is valid."
          }
          kind="validator"
          templates={shelfOf("validator", project)}
          slot={`${project.id}:validator`}
          lang={v.lang}
          code={code}
          onRun={() => {
            if (!idle) void startBuild(project.id);
          }}
          onChange={(patch) => patchProject(project.id, { validator: { lang: v.lang, code, reads: "stdin", ...patch } })}
        />
      </Block>
    </>
  );
}
