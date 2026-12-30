"use client";

import { BarButton, BarLink, Popover, SlideToConfirm, Spot, toast, usePress, type Why } from "../ui";
import { reason } from "@/lib/api";
import { unpublish, type Stored } from "@/lib/projects";
import { useMe } from "@/lib/session";
import type { Published } from "@/lib/projects/api";
import { waitingHref } from "@/lib/content";

/** Why a project whose problem is up to date cannot be published. */
export const UNCHANGED = "nothing has changed since it was published";

/** How a published problem stands, as every list and bar says it. */
export const standing = (p: NonNullable<Published>) =>
  p.withdrawn ? "withdrawn" : !p.approved ? "waiting for approval" : p.waiting ? "public · new version waiting" : "public";

/**
 * Where the project's problem stands, on the bar beside the button that
 * publishes it. It opens onto what that means, the public page, and the way
 * to take the problem out.
 */
export function PublishState({ project, behind }: {
  project: Stored & { published: NonNullable<Published> };
  /** there are edits that are not published */
  behind: boolean;
}) {
  const { published } = project;
  const { code, approved, withdrawn } = published;
  const operator = !!useMe()?.operator;
  const own = project.role === "owner";
  const takeOut = usePress(() =>
    unpublish(project.id, published).then(
      () => toast(`${code} is out of the problemset`),
      (e) => toast(reason(e)),
    ));
  return (
    <Spot name={(own || operator) && !withdrawn && "status"}>
      <Popover
        arrow
        align="end"
        width={340}
        trigger={({ open, toggle }) => (
          <BarButton expanded={open} busy={takeOut.working} onClick={toggle}>
            <span className="pubst" data-state={withdrawn ? "out" : behind ? "behind" : approved ? "ok" : undefined}>
              {code.replace("AOJ-", "")}{" "}
              <span className="pubst__word">· {standing(published)}</span>
            </span>
          </BarButton>
        )}
      >
        {(close) => (
          <Panel published={published} behind={behind}
            may={own || operator}
            // one that goes by a problem's code has no project: the seed would bring it back
            unable={project.id === code && "this problem came with the site, and goes when it is taken out of the seed"}
            back={own ? "Publishing again brings it back." : `Only ${project.owner} can publish it again.`}
            onUnpublish={() => {
              close();
              takeOut.press();
            }} />
        )}
      </Popover>
    </Spot>
  );
}

function Panel({ published, behind, may, unable, back, onUnpublish }: {
  published: NonNullable<Published>;
  behind: boolean;
  /** whether taking it out is this reader's to do: its owner's, or an operator's */
  may: boolean;
  unable: Why;
  /** how it comes back once it is out */
  back: string;
  onUnpublish: () => void;
}) {
  const { code, approved, waiting, withdrawn } = published;
  return (
    <div className="pubst__panel">
      <p className="mono">{code} · {standing(published)}</p>
      <p>
        {withdrawn
          ? `It is out of the problemset. ${back}`
          : !approved
            ? "Only its setters and admins see it. It is in the problemset once an admin approves it."
            : waiting
              ? "The problemset has the version approved before. The new one takes its place once an admin approves it."
              : "It is in the problemset."}
      </p>
      {!withdrawn && (
        <p className={behind ? "acc" : undefined}>
          {behind ? "The latest edits are not published yet." : "Every edit is published."}
        </p>
      )}
      <BarLink href={`/problemset/${code}`}>view problem page</BarLink>
      {waiting && !withdrawn && <BarLink href={waitingHref(code)}>view new version</BarLink>}
      {may && !withdrawn && (
        <div className="pubst__out">
          <p>Taken out, it leaves the problemset. Its page and submissions stay. {back}</p>
          <SlideToConfirm disabled={unable} onConfirm={onUnpublish}>unpublish</SlideToConfirm>
        </div>
      )}
    </div>
  );
}
