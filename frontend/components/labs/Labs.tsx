// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
"use client";

import { ProjectList } from "./ProjectList";
import { ProjectView } from "./ProjectView";
import { useUrlState } from "@/lib/urlstate";
import { findProject, useProjects } from "@/lib/projects";
import { BarButton, FeedEmpty } from "../ui";

/** One shelf of projects, and one project open at a time. The open one is in the URL. */
export function Labs() {
  const { get, set } = useUrlState();
  const projects = useProjects();
  const id = get("project");
  const open = id ? findProject(projects, id) : null;

  if (id && !open)
    return (
      <FeedEmpty action={<BarButton onClick={() => set({ project: null, tab: null })}>back to projects</BarButton>}>
        No project with that id.
      </FeedEmpty>
    );

  return open ? <ProjectView project={open} /> : <ProjectList />;
}
