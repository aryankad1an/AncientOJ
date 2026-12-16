"use client";

import { useState } from "react";
import { NewProject } from "./NewProject";
import {
  BarButton,
  ConfirmButton,
  Feed,
  FeedEmpty,
  FeedRow,
  Loading,
  SectionBar,
  TextLink,
  When,
  toast,
} from "../ui";
import { useUrlState } from "@/lib/urlstate";
import { duplicateProject, removeProject, useProjects, type Summary } from "@/lib/projects";
import { PROJECT_TYPES } from "@/lib/labs";
import { fmt } from "@/lib/content";
import { reason as why } from "@/lib/api";

/** The shelf: the member's own projects and those they write with others. */
export function ProjectList() {
  const { items: projects, state, reason, reload } = useProjects();
  const { set } = useUrlState();
  const [creating, setCreating] = useState(false);

  const open = (id: string) => set({ project: id, tab: null });
  /* the list says why an action failed in a toast: it has no row of its own to say it in */
  const attempt = (act: () => Promise<unknown>) =>
    act().catch((e) => toast(why(e)));

  if (state === "loading" && projects.length === 0) return <Loading label="Loading your projects" />;
  if (state === "failed" && projects.length === 0)
    return (
      <FeedEmpty
        action={
          <BarButton on onClick={() => void reload()}>
            try again
          </BarButton>
        }
      >
        {`Your projects could not be loaded: ${reason}`}
      </FeedEmpty>
    );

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
                onDuplicate={() => attempt(async () => open((await duplicateProject(p.id)).id))}
                onRemove={() => attempt(() => removeProject(p.id))}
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

export function ProjectRow({
  project,
  n,
  onOpen,
  onDuplicate,
  onRemove,
}: {
  project: Summary;
  n: number;
  onOpen: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const { done, of, published } = project;
  const own = project.role === "owner";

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
      body={project.title.trim() || "no title typed yet"}
      sub={
        <>
          {published ? (
            <>
              <TextLink href={`/problemset/${published.code}`}>{published.code}</TextLink>
              {published.withdrawn
                ? " · out of the problemset"
                : published.approved
                  ? " · published"
                  : " · published, not reviewed yet"}
            </>
          ) : (
            `${done} of ${of} sections done`
          )}
          {!own && ` · with @${project.owner}`} · started {fmt(project.created)} · saved{" "}
          <When iso={project.updated} />
        </>
      }
      right={
        <span className="row__end prj__acts">
          <BarButton onClick={onDuplicate} title={`copy ${project.name} into a new project`}>
            duplicate
          </BarButton>
          {own && (
            <ConfirmButton
              onConfirm={onRemove}
              question="Remove this project?"
              detail={project.name}
              disabled={published !== null && !published.withdrawn}
              title={
                published && !published.withdrawn
                  ? "unpublish the problem before removing its project"
                  : undefined
              }
            />
          )}
        </span>
      }
    />
  );
}
