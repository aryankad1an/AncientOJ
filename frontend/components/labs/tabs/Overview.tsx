"use client";

import { FormGrid, FormRow, MemberPicker, NumberField, SectionBar, TextField } from "../../ui";
import { Group } from "../Group";
import { ORIGINAL, patchProject, type Project, type Stored } from "@/lib/projects";

/** The title, where it is from, who wrote it, and what it costs to run. */
export function Overview({ project }: { project: Stored }) {
  const owner = project.owner;
  const mayCredit = project.role === "owner";
  const meta = project.meta;
  const set = (patch: Partial<Project["meta"]>) =>
    patchProject(project.id, { meta: { ...meta, ...patch } });

  const coauthors = meta.coauthors.filter((h) => h !== owner);
  const original = [ORIGINAL, ""].includes(meta.origin.trim());

  return (
    <>
      <SectionBar label="Overview" meta={meta.title.trim() || "untitled"} />

      <div className="cols" data-cols="2">
        <div className="cols__c">
          <Group label="Identity">
            <FormGrid>
              <FormRow label="Title">
                <TextField
                  value={meta.title}
                  onChange={(v) => set({ title: v })}
                  placeholder="Largest Rectangle in a Histogram"
                  maxLength={80}
                />
              </FormRow>

              <FormRow
                label="Source"
                hint={
                  original
                    ? "set here first; if it is from a contest or a book, name that instead"
                    : "where the problem was set first"
                }
              >
                <TextField
                  value={meta.origin}
                  onChange={(v) => set({ origin: v })}
                  placeholder={ORIGINAL}
                  maxLength={120}
                />
              </FormRow>
            </FormGrid>
          </Group>

          <Group label="Limits">
            <FormGrid cols>
              <FormRow label="Time limit" hint="100–10000 ms per test">
                <NumberField
                  value={meta.timeMs}
                  onChange={(v) => set({ timeMs: v })}
                  unit="ms"
                  min={1}
                />
              </FormRow>

              <FormRow label="Memory limit" hint="16–1024 MB per test">
                <NumberField
                  value={meta.memoryMb}
                  onChange={(v) => set({ memoryMb: v })}
                  unit="MB"
                  min={1}
                />
              </FormRow>
            </FormGrid>
          </Group>
        </div>

        <div className="cols__c">
          <Group label="Credit">
            <FormGrid>
              <FormRow label="Author" hint={mayCredit ? "the project is yours" : "who owns the project"}>
                <span className="mono frm__static">{owner}</span>
              </FormRow>

              <FormRow
                label="Co-authors"
                as="group"
                hint={
                  mayCredit
                    ? "find a member by handle; credited beside you on the problem page, and able to edit"
                    : "only the owner changes who writes the project"
                }
              >
                {mayCredit ? (
                  <MemberPicker
                    value={coauthors}
                    leave={[owner]}
                    onChange={(next) => set({ coauthors: next })}
                    label="Co-authors"
                    empty="nobody yet"
                  />
                ) : (
                  <span className="mono frm__static">{coauthors.join(", ") || "nobody"}</span>
                )}
              </FormRow>
            </FormGrid>
          </Group>
        </div>
      </div>
    </>
  );
}
