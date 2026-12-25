"use client";

import { useState } from "react";
import { BarButton, BarLink, Confirm, Popover, toast } from "../ui";
import { reason } from "@/lib/api";
import { unpublish, type Stored } from "@/lib/projects";
import type { Published } from "@/lib/projects/api";

/** Why a project whose problem is up to date cannot be published. */
export const UNCHANGED = "nothing has changed since it was published";

/** How a published problem stands, in the two words every list and bar says it with. */
export const standing = (p: NonNullable<Published>) =>
  p.withdrawn ? "withdrawn" : p.approved ? "approved" : "awaiting review";

/**
 * Where the project's problem stands, on the bar beside the button that
 * publishes it. It opens onto what that means, the public page, and the way
 * to take the problem out.
 */
export function PublishState({ project, behind }: {
  project: Stored & { published: NonNullable<Published> };
  /** there are edits the public page does not have */
  behind: boolean;
}) {
  const { published } = project;
  const { code, approved, withdrawn } = published;
  return (
    <Popover
      arrow
      align="end"
      width={340}
      trigger={({ open, toggle }) => (
        <BarButton expanded={open} onClick={toggle}>
          <span className="pubst" data-state={withdrawn ? "out" : behind ? "behind" : approved ? "ok" : undefined}>
            {code.replace("AOJ-", "")}{" "}
            <span className="pubst__word">· {standing(published)}</span>
          </span>
        </BarButton>
      )}
    >
      {(close) => (
        <Panel published={published} behind={behind} own={project.role === "owner"} onClose={close}
          onUnpublish={() => {
            close();
            void unpublish(project.id, published).then(
              () => toast(`${code} is out of the problemset`),
              (e) => toast(reason(e)),
            );
          }} />
      )}
    </Popover>
  );
}

function Panel({ published, behind, own, onClose, onUnpublish }: {
  published: NonNullable<Published>;
  behind: boolean;
  own: boolean;
  onClose: () => void;
  onUnpublish: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const { code, approved, withdrawn } = published;
  if (asking)
    return (
      <Confirm
        question={`Take ${code} out of the problemset?`}
        detail="Its page and submissions stay. Publishing again brings it back."
        confirm="unpublish"
        onKeep={onClose}
        onConfirm={onUnpublish}
      />
    );
  return (
    <div className="pubst__panel">
      <p className="mono">{code} · {standing(published)}</p>
      <p>
        {withdrawn
          ? "It is out of the problemset. Publishing again brings it back under the same code."
          : approved
            ? "It is in the problemset."
            : "Anyone can open and solve it. It is marked unreviewed until an operator approves it."}
      </p>
      {!withdrawn && (
        <p className={behind ? "acc" : undefined}>
          {behind ? "Your latest edits are not public yet." : "The public page is up to date."}
        </p>
      )}
      <div className="cfm__acts">
        <BarLink href={`/problemset/${code}`}>view problem page</BarLink>
        {own && !withdrawn && <BarButton onClick={() => setAsking(true)}>unpublish</BarButton>}
      </div>
    </div>
  );
}
