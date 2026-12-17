"use client";

import { useState } from "react";
import { BarButton, Dialog, FormRow, TextField } from "../ui";
import { patchProject, type Stored } from "@/lib/projects";

export function RenameProject({ project, onClose }: { project: Stored; onClose: () => void }) {
  const [name, setName] = useState(project.name);
  const changed = !!name.trim() && name.trim() !== project.name;
  const apply = () => {
    if (!changed) return;
    patchProject(project.id, { name: name.trim() });
    onClose();
  };
  return (
    <Dialog
      title="Rename project"
      note="The public problem title stays the same."
      onClose={onClose}
      foot={
        <>
          <BarButton onClick={onClose}>cancel</BarButton>
          <BarButton on onClick={apply} disabled={!changed}>
            rename
          </BarButton>
        </>
      }
    >
      <FormRow label="Project name" bad={!name.trim()} hint={!name.trim() ? "Enter a name." : undefined}>
        <TextField value={name} onChange={setName} maxLength={80} onEnter={apply} />
      </FormRow>
    </Dialog>
  );
}
