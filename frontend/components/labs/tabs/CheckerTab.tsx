"use client";

import {
  BarButton,
  Block,
  ConfirmButton,
  FormGrid,
  FormRow,
  SectionBar,
  Segmented,
  TextArea,
  TextField,
} from "../../ui";
import { BuildNote } from "../BuildNote";
import { CodeField } from "../CodeField";
import {
  BUILTINS,
  builtinById,
  checkerFrame,
  checkerLabel,
  isStarter,
  rereads,
  starterOf,
  toleranceOk,
} from "@/lib/labs";
import { languageById } from "@/lib/content";
import { patchProject, startBuild, toChecker, useBuild, type Project } from "@/lib/projects";

/** The last of the choices: a program the setter writes. */
const OWN = "custom";
const CHOICES = [...BUILTINS.map((b) => b.id), OWN];

/** What a program is handed, and how that is said. */
const READS = ["output", "answer"] as const;
const READS_SAID = {
  output: { label: "output and input", hint: "Standard input is the submission’s output. The test’s input is passed to your function." },
  answer: {
    label: "output and answer",
    hint: "Standard input is the submission’s output. The test’s input and its expected output are passed to your function.",
  },
};

/** How an answer is compared with the expected one. */
export function CheckerTab({ project }: { project: Project }) {
  const c = project.checker;
  const set = (patch: Partial<Project["checker"]>) =>
    patchProject(project.id, { checker: { ...c, ...patch } });

  const fresh = { reads: "output", code: starterOf("checker", c.lang) } as const;

  const builtin = builtinById(c.builtin);
  const shown = toChecker(project);
  const { running } = useBuild(project.id);

  return (
    <>
      <SectionBar
        label="Checker"
        meta={checkerLabel(shown)}
        actions={
          <BarButton
            on
            onClick={() => void startBuild(project.id)}
            disabled={running || project.tests.length === 0}
            title="runs the reference solution on every test and judges it with this checker"
          >
            {running ? "running…" : "run all tests"}
          </BarButton>
        }
      />
      <BuildNote id={project.id} tally />
      <Block>
        <FormGrid>
          <FormRow
            label="Compare answers as"
            as="group"
            hint={c.mode === "builtin" ? builtin.hint : "Your program reads the output and decides. For problems with several right answers."}
          >
            <Segmented
              options={CHOICES}
              label={(v) => (v === OWN ? "your own checker" : builtinById(v).label)}
              value={c.mode === "custom" ? OWN : c.builtin}
              onChange={(v) =>
                set(
                  v !== OWN
                    ? { mode: "builtin", builtin: v }
                    : // a program nobody has written starts on the streams
                      isStarter("checker", c.code) && !c.reads
                      ? { mode: "custom", ...fresh }
                      : { mode: "custom" },
                )
              }
            />
          </FormRow>

          {c.mode === "builtin" ? (
            <>
              {builtin.compare === "float" && (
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
            </>
          ) : (
            <>
              {c.reads ? (
                <FormRow label="Your program reads" as="group" hint={READS_SAID[c.reads].hint}>
                  <Segmented
                    options={READS}
                    value={c.reads}
                    label={(v) => READS_SAID[v].label}
                    onChange={(reads) => {
                      if (c.reads !== reads) set({ reads, code: rereads(c.code, c.lang, c.reads, reads) });
                    }}
                  />
                </FormRow>
              ) : (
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
              <FormRow label="What counts as valid" hint="Printed in the statement, under the output format.">
                <TextArea
                  rows={3}
                  value={c.note}
                  onChange={(v) => set({ note: v })}
                  placeholder="Any pair of indices whose values sum to x is accepted."
                />
              </FormRow>
            </>
          )}
        </FormGrid>
      </Block>

      {c.mode === "custom" && (
        <>
          <SectionBar label="Checker program" meta={languageById(c.lang).label} />
          <Block>
            <CodeField
              label="Checker"
              kind="checker"
              slot={`${project.id}:checker`}
              lang={c.lang}
              code={c.code}
              frame={checkerFrame(c.reads, c.lang)}
              onRun={() => {
                if (project.tests.length && !running) void startBuild(project.id);
              }}
              onChange={set}
            />
          </Block>
        </>
      )}
    </>
  );
}
