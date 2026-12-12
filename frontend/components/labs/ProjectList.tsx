// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
"use client";

import { useState } from "react";
import { NewProject } from "./NewProject";
import { BarButton, ConfirmButton, Feed, FeedRow, SectionBar, When } from "../ui";
import { useUrlState } from "@/lib/urlstate";
import {
  duplicateProject,
  progress,
  removeProject,
  useProjects,
  type Project,
} from "@/lib/projects";
import { PROJECT_TYPES } from "@/lib/labs";
import { fmt } from "@/lib/content";

/** The shelf. Removing is undoable rather than confirmed. */
export function ProjectList() {
  const projects = useProjects();
  const { set } = useUrlState();
  const [creating, setCreating] = useState(false);

  const open = (id: string) => set({ project: id, tab: null });

  return (
    <>
      {projects.length === 0 ? (
        <div className="done">
          <span className="mono dim">Nothing on the shelf</span>
          <h1 className="pgtitle">Start a project</h1>
          <p className="pcard__bio">
            One problem end to end: statement, constraints, samples, tests, checker.
          </p>
          <div className="done__acts">
            <BarButton on onClick={() => setCreating(true)}>
              new project
            </BarButton>
          </div>
        </div>
      ) : (
        <>
          <SectionBar
            label="Projects"
            meta={`${projects.length}`}
            actions={
              <BarButton on onClick={() => setCreating(true)}>
                new project
              </BarButton>
            }
          />
          <Feed>
            {projects.map((p, i) => (
              <ProjectRow
                key={p.id}
                project={p}
                n={i + 1}
                onOpen={() => open(p.id)}
                onDuplicate={() => {
                  const copy = duplicateProject(p.id);
                  if (copy) open(copy.id);
                }}
                onRemove={() => removeProject(p.id)}
              />
            ))}
          </Feed>
        </>
      )}

      {creating && (
        <NewProject
          onClose={() => setCreating(false)}
          onCreated={(project) => {
            setCreating(false);
            open(project.id);
          }}
        />
      )}
    </>
  );
}

const typeLabel = (kind: string) =>
  PROJECT_TYPES.find((t) => t.id === kind)?.label ?? kind;

function ProjectRow({
  project,
  n,
  onOpen,
  onDuplicate,
  onRemove,
}: {
  project: Project;
  n: number;
  onOpen: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const { done, of } = progress(project);

  return (
    <FeedRow
      className="row--wide"
      lead={String(n).padStart(2, "0")}
      title={
        <>
          <button type="button" className="row__link prj__open" onClick={onOpen}>
            {project.name}
          </button>
          <span className="mono prj__kind">{typeLabel(project.kind)}</span>
        </>
      }
      body={project.meta.title.trim() || "no title typed yet"}
      sub={
        <>
          {done} of {of} sections done · started {fmt(project.created)} · saved{" "}
          <When iso={project.updated} />
        </>
      }
      right={
        <span className="row__end prj__acts">
          <BarButton onClick={onDuplicate} title={`copy ${project.name} into a new project`}>
            duplicate
          </BarButton>
          <ConfirmButton
            onConfirm={onRemove}
            question="Remove this project?"
            detail={project.name}
          />
        </span>
      }
    />
  );
}
