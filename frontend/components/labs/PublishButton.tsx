"use client";

import { BarButton, ConfirmButton } from "../ui";
import { UNCHANGED } from "./PublishState";
import { usePhone } from "@/lib/media";
import type { Publishing, Stored } from "@/lib/projects";

/**
 * Publishes the project, or its edits, a slide away. While something is left
 * to fix there is nothing to ask: a press says what.
 */
export function PublishButton({ published, publishing, behind, second = false, onPublish }: {
  published: Stored["published"];
  publishing: Publishing;
  /** there are edits that are not published */
  behind: boolean;
  /** there is something else to do first, so it is not the filled button of the bar */
  second?: boolean;
  onPublish: () => void;
}) {
  const live = !!published && !published.withdrawn;
  // a phone's bar has room for the one word, and the question says the rest
  const word = usePhone() ? "publish" : live ? "publish edits" : published ? "publish again" : "publish";
  const same = {
    on: !second && (!live || behind),
    busy: publishing.busy,
    disabled: publishing.busy ? "it is being published" : live && !behind && UNCHANGED,
  };
  if (publishing.blocking) return <BarButton {...same} onClick={onPublish}>{word}</BarButton>;
  return (
    <ConfirmButton
      {...same}
      question={live ? "Publish these edits?" : published ? `Publish ${published.code} again?` : "Publish this problem?"}
      detail={!live
        ? "It is in the problemset once an admin approves it. Until then only you, your co-authors and admins see it."
        : published.approved
          ? "The problemset keeps the version it has until an admin approves this one."
          : "They take the place of the version that waits for approval."}
      confirm={live ? "publish edits" : "publish"}
      onConfirm={onPublish}
    >
      {word}
    </ConfirmButton>
  );
}
