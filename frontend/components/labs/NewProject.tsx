// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
"use client";

import { useState } from "react";
import { BarButton, Dialog, FormRow, TextField } from "../ui";
import { PROJECT_TYPES } from "@/lib/labs";
import { createProject, type Project, type ProjectKind } from "@/lib/projects";

/** Names a new project. Enter creates it. */
export function NewProject({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (project: Project) => void;
}) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProjectKind>("problem");

  const ready = name.trim() !== "";
  const create = () => onCreated(createProject(name, kind));
  const only = PROJECT_TYPES.length === 1 ? PROJECT_TYPES[0] : null;

  return (
    <Dialog
      title="New project"
      note="the problem's own title is set inside it"
      onClose={onClose}
      foot={
        <>
          <span className="mono dim plain dlg__stop">
            {ready ? "⏎ creates it" : "give it a name first"}
          </span>
          <BarButton onClick={onClose}>cancel</BarButton>
          <BarButton on onClick={create} disabled={!ready} title="⏎">
            create project
          </BarButton>
        </>
      }
    >
      <form
        className="nprj"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) create();
        }}
        /* handled here rather than by implicit submit, which needs a button nobody can see */
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey) return;
          e.preventDefault();
          if (ready) create();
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
