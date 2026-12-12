// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
"use client";

import { Block, FormGrid, FormRow, SectionBar, Segmented, SelectField, TextArea } from "../../ui";
import { CodeField } from "../CodeField";
import { BUILTINS, builtinById, checkerLabel } from "@/lib/labs";
import { languageById } from "@/lib/content";
import { patchProject, toChecker, type Project } from "@/lib/projects";

const MODES = ["builtin", "custom"] as const;
const BUILTIN_IDS = BUILTINS.map((b) => b.id);
const BUILTIN_LABELS = Object.fromEntries(BUILTINS.map((b) => [b.id, b.label]));
/** A shipped checker's name says nothing, so the menu carries what it does. */
const BUILTIN_DESCS = Object.fromEntries(
  BUILTINS.map((b) => [b.id, (b as { desc?: string }).desc ?? b.hint ?? ""]),
);

/** How an answer is compared with the expected one. */
export function CheckerTab({ project }: { project: Project }) {
  const c = project.checker;
  const set = (patch: Partial<Project["checker"]>) =>
    patchProject(project.id, { checker: { ...c, ...patch } });

  const builtin = builtinById(c.builtin);
  const running = toChecker(project);

  return (
    <>
      <SectionBar label="Checker" meta={checkerLabel(running)} />
      <Block>
        <FormGrid>
          <FormRow
            label="Which checker"
            as="group"
            hint={
              c.mode === "builtin"
                ? "shipped with the judge"
                : "a function of your own"
            }
          >
            <Segmented
              options={MODES}
              value={c.mode}
              onChange={(v) => set({ mode: v })}
            />
          </FormRow>

          {c.mode === "builtin" ? (
            <>
              <FormRow label="Shipped checker" as="group" hint={builtin.hint}>
                <SelectField
                  value={c.builtin}
                  options={BUILTIN_IDS}
                  labels={BUILTIN_LABELS}
                  descs={BUILTIN_DESCS}
                  allowNone={false}
                  searchable={false}
                  width={340}
                  onChange={(v) => set({ builtin: v })}
                />
              </FormRow>

              {builtin.compare === "float" && (
                <p className="mono dim plain ck__eps">
                  tolerance {builtin.eps} — fixed by the checker, not by the problem
                </p>
              )}
            </>
          ) : (
            <FormRow
              label="What counts as valid"
              hint="prints in the statement, under the output format"
            >
              <TextArea
                rows={3}
                value={c.note}
                onChange={(v) => set({ note: v })}
                placeholder="Any pair of indices whose values sum to x is accepted."
              />
            </FormRow>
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
              onChange={set}
            />
          </Block>
        </>
      )}
    </>
  );
}
