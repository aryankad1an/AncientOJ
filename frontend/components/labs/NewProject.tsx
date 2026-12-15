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
      onCreated(await createProject(name, kind));
    } catch (e) {
      setError(reason(e));
      setBusy(false);
    }
  };
  const only = PROJECT_TYPES.length === 1 ? PROJECT_TYPES[0] : null;

  return (
    <Dialog
      title="New project"
      note="the problem's own title is set inside it"
      onClose={onClose}
      foot={
        <>
          <span className={`mono plain dlg__stop ${error ? "acc" : "dim"}`}>
            {error ?? (busy ? "creating…" : ready ? "⏎ creates it" : "give it a name first")}
          </span>
          <BarButton onClick={onClose}>cancel</BarButton>
          <BarButton on onClick={() => void create()} disabled={!ready} title="⏎">
            create project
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
          if (e.key !== "Enter" || e.shiftKey) return;
          e.preventDefault();
          if (ready) void create();
        }}
      >
        <FormRow label="Project name" hint="rename it any time">
          <TextField
            value={name}
            onChange={setName}
            placeholder="Largest rectangle"
            maxLength={60}
            autoFocus
          />
        </FormRow>

        {only ? (
          <section className="made" aria-label="What will be made">
            <span className="mono dim">what will be made</span>
            <p className="mono made__what">{only.label}</p>
            <p className="mono dim plain made__of">{only.hint}</p>
          </section>
        ) : (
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
