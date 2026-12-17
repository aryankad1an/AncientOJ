"use client";

import { useState } from "react";
import { BarButton, Dialog, FormRow, TextField } from "../ui";
import { PROJECT_TYPES } from "@/lib/labs";
import { createProject, type ProjectKind, type Stored } from "@/lib/projects";
import { reason } from "@/lib/api";

/** Names a new project. Enter creates it. */
export function NewProject({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (project: Stored) => void;
}) {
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
    <Dialog
      title="New project"
      note="Choose a working name. You’ll set the public title in Overview."
      onClose={onClose}
      foot={
        <>
          {error && (
            <span role="alert" className="mono plain acc dlg__stop">
              {error}
            </span>
          )}
          <BarButton onClick={onClose}>cancel</BarButton>
          <BarButton on onClick={() => void create()} disabled={!ready} title="⏎">
            {busy ? "creating…" : "create project"}
          </BarButton>
        </>
      }
    >
      <form
        className="nprj"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) void create();
        }}
        /* handled here rather than by implicit submit, which needs a button nobody can see */
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          if (ready) void create();
        }}
      >
        <FormRow label="Project name" hint="You can rename it later.">
          <TextField value={name} onChange={setName} placeholder="Largest rectangle" maxLength={80} />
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
      </form>
    </Dialog>
  );
}
