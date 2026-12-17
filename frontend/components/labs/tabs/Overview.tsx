"use client";

import { UserLink, FormGrid, FormRow, MemberPicker, NumberField, SectionBar, TextField } from "../../ui";
import { Group } from "../Group";
import { ORIGINAL, patchProject, type Project, type Stored } from "@/lib/projects";

/** The title, where it is from, who wrote it, and what it costs to run. */
export function Overview({ project }: { project: Stored }) {
  const owner = project.owner;
  const mayCredit = project.role === "owner";
  const meta = project.meta;
  const set = (patch: Partial<Project["meta"]>) => patchProject(project.id, { meta: { ...meta, ...patch } });

  const coauthors = meta.coauthors.filter((h) => h !== owner);
  const badTime = meta.timeMs < 100 || meta.timeMs > 10000;
  const badMemory = meta.memoryMb < 16 || meta.memoryMb > 1024;
  const original = [ORIGINAL, ""].includes(meta.origin.trim());

  return (
    <>
      <SectionBar label="Overview" meta="Problem details" />

      <div className="cols" data-cols="2">
        <div className="cols__c">
          <Group label="Problem">
            <FormGrid>
              <FormRow label="Public title" hint="Required. This appears in the problemset.">
                <TextField
                  required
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
                    ? "For an existing problem, enter the original contest or book."
                    : "Where the problem first appeared."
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
              <FormRow
                label="Time limit"
                bad={badTime}
                live
                hint={badTime ? "Enter 100–10,000 ms." : "100–10,000 ms per test"}
              >
                <NumberField value={meta.timeMs} onChange={(v) => set({ timeMs: v })} unit="ms" min={0} />
              </FormRow>

              <FormRow
                label="Memory limit"
                bad={badMemory}
                live
                hint={badMemory ? "Enter 16–1,024 MB." : "16–1,024 MB per test"}
              >
                <NumberField value={meta.memoryMb} onChange={(v) => set({ memoryMb: v })} unit="MB" min={0} />
              </FormRow>
            </FormGrid>
          </Group>
        </div>

        <div className="cols__c">
          <Group label="Authors">
            <FormGrid>
              <FormRow label="Owner" as="group">
                <span className="mono frm__static">
                  <UserLink handle={owner} />
                  {mayCredit && " (you)"}
                </span>
              </FormRow>

              <FormRow
                label="Co-authors"
                as="group"
                hint={
                  mayCredit
                    ? "Find members by handle. Co-authors can edit this project and receive public credit."
                    : "Only the owner can change co-authors."
                }
              >
                {mayCredit ? (
                  <MemberPicker
                    value={coauthors}
                    leave={[owner]}
                    onChange={(next) => set({ coauthors: next })}
                    label="Co-authors"
                    empty="No co-authors"
                  />
                ) : (
                  <span className="mono frm__static">{coauthors.join(", ") || "nobody"}</span>
                )}
              </FormRow>
            </FormGrid>
          </Group>
          <aside className="lab-summary">
            <span className="mono dim">Problem preview</span>
            <h2 className="h2">{meta.title.trim() || project.name}</h2>
            <span className="mono plain">
              {meta.timeMs} ms · {meta.memoryMb} MB · {meta.origin.trim() || ORIGINAL}
            </span>
          </aside>
        </div>
      </div>
    </>
  );
}
