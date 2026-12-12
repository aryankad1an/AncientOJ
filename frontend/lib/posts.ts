/** The entry being written, kept in this browser until it is published or discarded. */
"use client";

import { useDraft } from "./drafts";

export type PostDraft = { title: string; body: string };

const EMPTY_DRAFT: PostDraft = { title: "", body: "" };

export const usePostDraft = () => useDraft<PostDraft>("aoj:post-draft", EMPTY_DRAFT);

/** Whether anything has been typed into the draft yet. */
export const hasDraft = (d: PostDraft) => `${d.title}${d.body}`.trim() !== "";
