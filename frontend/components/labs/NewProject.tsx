"use client";

import { useState } from "react";
import { BarButton, FormRow, Popover, Spot, TextField } from "../ui";
import { PROJECT_TYPES } from "@/lib/labs";
import { createProject, type ProjectKind, type Stored } from "@/lib/projects";
import { reason } from "@/lib/api";

/** The button that starts a project, and the panel under it that asks for its name. */
export function NewProject({
  align = "end",
  onCreated,
}: {
  align?: "start" | "end";
  onCreated: (project: Stored) => void;
}) {
  return (
    <Popover
      arrow
      align={align}
      width={360}
      trigger={({ open, toggle }) => (
        <Spot name="new-project">
          <BarButton on expanded={open} onClick={toggle}>
            <span aria-hidden>＋ </span>write problem
          </BarButton>
        </Spot>
      )}
    >
      {() => <NewProjectForm onCreated={onCreated} />}
    </Popover>
  );
}

function NewProjectForm({ onCreated }: { onCreated: (project: Stored) => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProjectKind>("problem");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = name.trim() !== "" && !busy;
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      onCreated(await createProject(name.trim(), kind));
    } catch (e) {
      setError(reason(e));
      setBusy(false);
    }
  };

  return (
    <form
      className="nprj"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) void create();
      }}
    >
      <FormRow label="Project name" hint="You can rename it later. The public title is set in Overview.">
        <TextField value={name} onChange={setName} placeholder="Largest rectangle" maxLength={80} autoFocus />
      </FormRow>

      {PROJECT_TYPES.length > 1 && (
        <fieldset className="pick">
          <legend className="mono dim">What it is</legend>
          {PROJECT_TYPES.map((t) => (
            <label key={t.id} className="pick__opt" data-on={kind === t.id || undefined}>
              <input
                className="pick__in"
                type="radio"
                name="project-kind"
                value={t.id}
                checked={kind === t.id}
                onChange={() => setKind(t.id as ProjectKind)}
              />
              <span className="mono pick__label">{t.label}</span>
              <span className="mono dim plain pick__hint">{t.hint}</span>
            </label>
          ))}
        </fieldset>
      )}

      {error && (
        <span role="alert" className="mono plain acc">
          {error}
        </span>
      )}
      <BarButton on submit busy={busy} disabled={busy ? "it is being created" : !ready && "name the project first"}>
        create project
      </BarButton>
    </form>
  );
}
