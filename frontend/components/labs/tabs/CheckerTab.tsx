"use client";

import { useState } from "react";
import {
  Block,
  ConfirmButton,
  FormGrid,
  FormRow,
  SectionBar,
  Segmented,
  TextField,
  TextLink,
  useReadOnly,
} from "../../ui";
import { BuildNote } from "../BuildNote";
import { CodeField } from "../CodeField";
import { RunAll, RunBar } from "../RunAll";
import {
  BUILTINS,
  builtinById,
  checkerFrame,
  checkerLabel,
  isStarter,
  starterOf,
  toleranceOk,
} from "@/lib/labs";
import { usePhone } from "@/lib/media";
import { languageById } from "@/lib/content";
import { cannotRun, patchProject, startBuild, toChecker, useBuild, type Project } from "@/lib/projects";

/** The last of the choices: a program the setter writes. */
const OWN = "custom";
const CHOICES = [...BUILTINS.map((b) => b.id), OWN];

/** How an answer is compared with the expected one. */
export function CheckerTab({ project }: { project: Project }) {
  const c = project.checker;
  const set = (patch: Partial<Project["checker"]>) =>
    patchProject(project.id, { checker: { ...c, ...patch } });

  const fresh = { reads: "answer", code: starterOf("checker", c.lang) } as const;

  const builtin = builtinById(c.builtin);
  const shown = toChecker(project);
  const { running } = useBuild(project.id);
  const locked = useReadOnly();
  const phone = usePhone();
  /* a checker of your own, just chosen, is there to be written */
  const [asked, setAsked] = useState(false);

  return (
    <>
      <SectionBar
        label="Checker"
        meta={checkerLabel(shown)}
        actions={
          <RunAll
            id={project.id}
            disabled={cannotRun(project, running)}
            title="runs the reference solution on every test and judges it with this checker"
          />
        }
      />
      {!(locked && isStarter("solution", project.solution.code)) && <BuildNote id={project.id} of="verdict" />}
      <Block>
        <FormGrid>
          <FormRow
            label="Compare answers as"
            as="group"
            hint={c.mode === "builtin" ? builtin.hint : "Your program reads the submission’s output from standard input, and is passed the test’s input and its expected output."}
          >
            <Segmented
              spots={{ [OWN]: "checker" }}
              options={CHOICES}
              disabled={locked}
              label={(v) => (v === OWN ? (phone ? "your own" : "your own checker") : builtinById(v).label)}
              value={c.mode === "custom" ? OWN : c.builtin}
              onChange={(v) => {
                setAsked(v === OWN);
                set(
                  v !== OWN
                    ? { mode: "builtin", builtin: v }
                    : isStarter("checker", c.code)
                      ? { mode: "custom", ...fresh }
                      : { mode: "custom" },
                );
              }}
            />
          </FormRow>

          {c.mode === "builtin" && builtin.compare === "float" && (
            <FormRow
              label="Tolerance"
              bad={!toleranceOk(c.eps)}
              hint={
                toleranceOk(c.eps)
                  ? "Absolute or relative. The statement prints it."
                  : "Enter a number above 0 and below 1, such as 1e-6."
              }
            >
              <TextField
                value={c.eps}
                onChange={(v) => set({ eps: v })}
                variant="mono"
                placeholder="1e-6"
                maxLength={16}
              />
            </FormRow>
          )}
          {c.mode === "custom" && !c.reads && (
            <FormRow
              label="Your program reads"
              as="group"
              hint="This checker takes the input, answer and output as lists of lines, and still works. New ones read streams."
            >
              <ConfirmButton
                align="start"
                question="Start again with streams?"
                detail="The checker you have written is replaced by a new starting point."
                confirm="replace"
                onConfirm={() => set(fresh)}
              >
                switch to streams
              </ConfirmButton>
            </FormRow>
          )}
        </FormGrid>
      </Block>

      {c.mode === "custom" && (
        <>
          <SectionBar label="Checker program" meta={languageById(c.lang).label}
            actions={<TextLink href="/help/checkers">how to write one</TextLink>} />
          <Block>
            <CodeField
              label="Checker"
              kind="checker"
              // they read streams, which a checker of the older form does not
              templates={!!c.reads}
              // drafts of the one form are no use to the other
              slot={`${project.id}:checker${c.reads && ":streams"}`}
              lang={c.lang}
              code={c.code}
              start={(lang) => starterOf("checker", lang, checkerFrame(c.reads, lang))}
              autoFocus={asked}
              onRun={() => {
                if (!cannotRun(project, running)) void startBuild(project.id);
              }}
              onChange={set}
            />
          </Block>
        </>
      )}
      {!(locked && isStarter("solution", project.solution.code)) && <RunBar id={project.id} of="verdict" disabled={cannotRun(project, running)} />}
    </>
  );
}
