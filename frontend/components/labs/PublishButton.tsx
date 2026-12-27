"use client";

import { BarButton, ConfirmButton } from "../ui";
import { UNCHANGED } from "./PublishState";
import type { Publishing, Stored } from "@/lib/projects";

/**
 * Publishes the project, or its edits, a slide away. While something is left
 * to fix there is nothing to ask: a press says what.
 */
export function PublishButton({ published, publishing, behind, onPublish }: {
  published: Stored["published"];
  publishing: Publishing;
  /** there are edits the public page does not have */
  behind: boolean;
  onPublish: () => void;
}) {
  const live = !!published && !published.withdrawn;
  const word = publishing.busy ? "publishing…" : live ? "publish edits" : published ? "publish again" : "publish";
  const same = {
    on: !live || behind,
    disabled: publishing.busy ? "it is being published" : live && !behind && UNCHANGED,
  };
  if (publishing.blocking) return <BarButton {...same} onClick={onPublish}>{word}</BarButton>;
  return (
    <ConfirmButton
      {...same}
      slide
      question={live ? "Publish these edits?" : published ? `Publish ${published.code} again?` : "Publish this problem?"}
      detail={!live
        ? "Anyone can open and solve it at once. It is marked unreviewed until an operator approves it."
        : published.approved
          ? "They replace the public version at once, and the problem goes back to unreviewed."
          : "They replace the public version at once."}
      confirm={live ? "publish edits" : "publish"}
      onConfirm={onPublish}
    >
      {word}
    </ConfirmButton>
  );
}
