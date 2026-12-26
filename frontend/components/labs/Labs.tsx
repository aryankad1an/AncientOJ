"use client";

import { ProblemReading } from "./ProblemReading";
import { ProjectList } from "./ProjectList";
import { ProjectReading } from "./ProjectReading";
import { ProjectView } from "./ProjectView";
import { Start } from "./Start";
import { useSearchParams } from "next/navigation";
import { BarButton, FeedEmpty, Loading } from "../ui";
import { useUrlState } from "@/lib/urlstate";
import { useMe } from "@/lib/session";
import { useProject } from "@/lib/projects";

/**
 * One shelf of projects, and one project open at a time. The open one is in
 * the URL. Projects are kept by the labs service, so only a member has any.
 */
export function Labs() {
  const me = useMe();
  const { get } = useUrlState();
  const id = get("project");
  const params = useSearchParams();

  if (me === undefined) return <Loading label="Loading Labs" />;
  if (me === null) return <Start next={params.size ? `/labs?${params}` : "/labs"} />;
  const problem = get("problem");
  if (!id && problem && me.operator) return <ProblemReading key={problem} code={problem} />;
  return id ? <OpenProject key={me.username + ":" + id} id={id} /> : <ProjectList key={me.username} />;
}

function OpenProject({ id }: { id: string }) {
  const { set } = useUrlState();
  const { project, state, reason, reload } = useProject(id);
  const back = <BarButton onClick={() => set({ project: null, tab: null, view: null })}>back to projects</BarButton>;

  if (project) return project.role === "viewer" ? <ProjectReading project={project} /> : <ProjectView project={project} />;
  if (state === "loading") return <Loading label="Opening the project" />;
  if (reason === "No project with that id.") return <FeedEmpty action={back}>{reason}</FeedEmpty>;
  return (
    <FeedEmpty
      action={
        <>
          <BarButton on onClick={() => void reload()}>
            try again
          </BarButton>
          {back}
        </>
      }
    >
      {`The project could not be opened: ${reason}`}
    </FeedEmpty>
  );
}
