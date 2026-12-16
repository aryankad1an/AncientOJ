"use client";

import { ProjectList } from "./ProjectList";
import { ProjectView } from "./ProjectView";
import { SignInFirst } from "../SignInFirst";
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

  if (me === undefined) return <Loading label="Loading Labs" />;
  if (me === null) return <SignInFirst next="/labs">Sign in to write problems in Labs.</SignInFirst>;
  return id ? <OpenProject key={me.username + ":" + id} id={id} /> : <ProjectList key={me.username} />;
}

function OpenProject({ id }: { id: string }) {
  const { set } = useUrlState();
  const { project, state, reason, reload } = useProject(id);
  const back = <BarButton onClick={() => set({ project: null, tab: null })}>back to projects</BarButton>;

  if (project) return <ProjectView project={project} />;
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
