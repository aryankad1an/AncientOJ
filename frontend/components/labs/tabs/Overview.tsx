"use client";

import { useEffect, useState } from "react";
import {
  ChipPicker,
  FormGrid,
  FormRow,
  NumberField,
  SectionBar,
  SelectField,
  TextField,
} from "../../ui";
import { Group } from "../Group";
import { LEVELS, ORGANISATIONS, type Difficulty } from "@/lib/content";
import { patchProject, type Project, type Stored } from "@/lib/projects";
import { useJoined } from "@/lib/orgs";
import { api } from "@/lib/api";

/** Members whose handle starts with what was typed, asked once typing pauses. */
function useMembers(typed: string, leave: readonly string[]) {
  const [found, setFound] = useState<string[]>([]);
  const prefix = typed.trim().replace(/^@/, "");
  useEffect(() => {
    if (!prefix) return;
    let live = true;
    const t = setTimeout(() => {
      api
        .users(prefix)
        .then((who) => live && setFound(who.map((w) => w.handle)))
        .catch(() => live && setFound([]));
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [prefix]);
  return prefix ? found.filter((h) => !leave.includes(h)) : [];
}

/** The title, who filed it, where it sits, and what it costs to run. */
export function Overview({ project }: { project: Stored }) {
  const orgs = ORGANISATIONS;
  const joined = useJoined();
  const owner = project.owner;
  const mayCredit = project.role === "owner";
  const meta = project.meta;
  const [typed, setTyped] = useState("");
  const set = (patch: Partial<Project["meta"]>) =>
    patchProject(project.id, { meta: { ...meta, ...patch } });

  /** You publish under an organisation you are in, or in the open. */
  const mine = orgs.filter((o) => joined.has(o.slug)).map((o) => o.slug);
  const orgNames = Object.fromEntries(orgs.map((o) => [o.slug, o.name]));

  const coauthors = meta.coauthors.filter((h) => h !== owner);
  /* who is credited already, then whoever the search turns up */
  const others = [...coauthors, ...useMembers(typed, [...coauthors, owner])];

  const toggle = (handle: string) =>
    set({
      coauthors: coauthors.includes(handle)
        ? coauthors.filter((h) => h !== handle)
        : [...coauthors, handle],
    });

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

              <FormRow label="Tags" hint="comma separated">
                <TextField
                  value={meta.tags}
                  onChange={(v) => set({ tags: v })}
                  variant="mono"
                  placeholder="stack, monotonic"
                />
              </FormRow>

              <FormRow label="Source">
                <TextField
                  value={meta.origin}
                  onChange={(v) => set({ origin: v })}
                  placeholder="Ulm Local Contest, 2003"
                />
              </FormRow>
            </FormGrid>
          </Group>

          <Group label="Credit">
            <FormGrid>
              <FormRow label="Author" hint={mayCredit ? "the project is yours" : "who owns the project"}>
                <span className="mono frm__static">{owner}</span>
              </FormRow>

              {mayCredit && (
                <FormRow label="Find a member" hint="by handle; then tick them below">
                  <TextField value={typed} onChange={setTyped} variant="mono" placeholder="@handle" />
                </FormRow>
              )}

              <FormRow
                label="Co-authors"
                as="group"
                hint={
                  !mayCredit
                    ? "only the owner changes who writes the project"
                    : coauthors.length === 0
                      ? "credited beside you on the problem page, and able to edit"
                      : coauthors.join(", ")
                }
              >
                {mayCredit ? (
                <ChipPicker
                  options={others}
                  selected={coauthors}
                  label="nobody yet"
                  empty="find a member above to credit them"
                  onToggle={toggle}
                  onClear={() => set({ coauthors: [] })}
                />
                ) : (
                  <span className="mono frm__static">{coauthors.join(", ") || "nobody"}</span>
                )}
              </FormRow>
            </FormGrid>
          </Group>
        </div>

        <div className="cols__c">
          <Group label="Filing">
            <FormGrid>
              <FormRow label="Difficulty" as="group">
                <SelectField
                  value={meta.difficulty}
                  options={LEVELS}
                  allowNone={false}
                  onChange={(v) => set({ difficulty: v as Difficulty })}
                />
              </FormRow>

              <FormRow
                label="Organisation"
                as="group"
                hint={
                  mine.length === 0
                    ? "you are in none, so this publishes in the open"
                    : "one you belong to, or the open archive"
                }
              >
                <SelectField
                  value={meta.org}
                  /* an org you have since left stays listed */
                  options={meta.org && !mine.includes(meta.org) ? [...mine, meta.org] : mine}
                  labels={orgNames}
                  onChange={(v) => set({ org: v })}
                  noneLabel="no organisation"
                />
              </FormRow>
            </FormGrid>
          </Group>

          <Group label="Limits">
            <FormGrid cols>
              <FormRow label="Time limit" hint="per test">
                <NumberField
                  value={meta.timeMs}
                  onChange={(v) => set({ timeMs: v })}
                  unit="ms"
                  min={1}
                />
              </FormRow>

              <FormRow label="Memory limit" hint="per test">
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
      </div>
    </>
  );
}
