"use client";

import { useMemo, useState } from "react";
import { BarButton, Block, RichText, SectionBar, Segmented, TextButton, TextLink, useReadOnly } from "../../ui";
import type { Piece } from "../../ProblemStatement";
import { BuildNote } from "../BuildNote";
import { CodeField } from "../CodeField";
import { shelfOf } from "../LabTemplates";
import { isStarter, starterOf } from "@/lib/labs";
import { parseMarkdown } from "@/lib/markdown";
import { cannotRun, patchProject, resolver, startBuild, useBuild, validates, type Project } from "@/lib/projects";

const SWITCH = ["off", "on"] as const;

/**
 * The setter's validator: a function that reads a test and says if it is a
 * valid one. It is optional, and nothing of it is run while it is off. What was
 * written is kept for when it is on again.
 */
export function ValidatorTab({ project, onPick }: {
  project: Project;
  onPick: (section: string, test?: string, of?: Piece) => void;
}) {
  const { validator: v } = project;
  const { running } = useBuild(project.id);
  const locked = useReadOnly();
  const on = validates(project);
  // one from before there was a step to run it was handed something else, and is started again
  const code = v.reads && !isStarter("validator", v.code) ? v.code : starterOf("validator", v.lang);
  const set = (patch: Partial<Project["validator"]>) =>
    patchProject(project.id, { validator: { lang: v.lang, code: on ? v.code : code, reads: "stdin", on, ...patch } });
  /* just switched on, it is there to be written */
  const [asked, setAsked] = useState(false);

  return (
    <>
      <SectionBar
        label="Validator"
        meta={
          <span role="group" aria-label="Check every test with this validator">
            <Segmented
              spots={{ on: "validator" }}
              options={SWITCH}
              disabled={locked}
              value={on ? "on" : "off"}
              onChange={(next) => {
                if ((next === "on") === on) return;
                setAsked(next === "on");
                set({ on: next === "on" });
              }}
            />
          </span>
        }
        actions={
          <>
            <TextLink href="/help/validators">how to write one</TextLink>
            <BarButton
              on
              onClick={() => void startBuild(project.id)}
              disabled={cannotRun(project, running) || (!on && "turn the validator on first")}
              title="checks every test with this validator, then runs the solution on it"
            >
              {running ? "running…" : "run all tests"}
            </BarButton>
          </>
        }
      />
      {on ? (
        <>
          <BuildNote id={project.id} of="valid" />
          <div className="cwk">
            <CodeField
              label="Validator program"
              hint="Reads one test from standard input, and returns true if it is valid."
              kind="validator"
              templates={shelfOf("validator", project)}
              slot={`${project.id}:validator`}
              lang={v.lang}
              code={v.code}
              autoFocus={asked}
              onRun={() => {
                if (!cannotRun(project, running)) void startBuild(project.id);
              }}
              onChange={set}
            />
            <InputFormat project={project} onEdit={() => onPick("statement", undefined, "input")} />
          </div>
        </>
      ) : (
        <Block>
          <p className="mono dim plain">
            {locked
              ? "This problem has no validator switched on."
              : "Optional. While it is off nothing checks that your tests keep to the input format. What you write here is kept either way."}
          </p>
        </Block>
      )}
    </>
  );
}

/** The input format as the statement has it, in view while the code that holds tests to it is written. */
function InputFormat({ project: { doc, files }, onEdit }: { project: Project; onEdit: () => void }) {
  const locked = useReadOnly();
  const blocks = useMemo(() => parseMarkdown(doc.input, resolver({ files })), [doc.input, files]);
  return (
    <aside className="cwk__side" aria-label="Input format">
      <div className="cwk__stick">
        <span className="mono dim">input format</span>
        {blocks.length ? <RichText blocks={blocks} /> : <p className="mono dim plain">The statement does not say it yet.</p>}
        {!locked && <TextButton onClick={onEdit}>{blocks.length ? "edit →" : "write it →"}</TextButton>}
      </div>
    </aside>
  );
}
