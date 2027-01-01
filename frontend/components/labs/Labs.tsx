"use client";

import { ProjectList } from "./ProjectList";
import { ProjectView } from "./ProjectView";
import { Start } from "./Start";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { BarButton, FeedEmpty, Loading, toast } from "../ui";
import { useUrlState } from "@/lib/urlstate";
import { useMe } from "@/lib/session";
import { onNewer, useProject } from "@/lib/projects";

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
  return id ? <OpenProject key={me.username + ":" + id} id={id} /> : <ProjectList key={me.username} />;
}

function OpenProject({ id }: { id: string }) {
  const { set } = useUrlState();
  const { project, state, reason, reload, openFull } = useProject(id);
  const me = useMe()?.username;
  useEffect(
    () =>
      onNewer((e) => {
        // what both changed is asked on the page itself
        if (e.id !== id || e.clash) return;
        const who = !e.by ? "Somebody" : e.by === me ? "You" : `@${e.by}`;
        toast(`${who} saved this project${e.by === me ? " elsewhere" : ""}. ${e.mine ? "Your unsaved edits are kept on top." : "You have the latest now."}`);
      }),
    [id, me],
  );
  const back = <BarButton onClick={() => set({ project: null, tab: null, view: null })}>back to projects</BarButton>;

  if (project) return <ProjectView project={project} />;
  if (state === "large") return <FeedEmpty action={<><BarButton on onClick={openFull}>Open full project</BarButton>{back}</>}>{reason}</FeedEmpty>;
  if (state === "loading") return <Loading label="Opening the project" />;
  if (reason === "No project with that id.") return <FeedEmpty action={back}>{reason}</FeedEmpty>;
  return (
    <FeedEmpty
      action={
        <>
          <BarButton on onClick={reload}>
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
