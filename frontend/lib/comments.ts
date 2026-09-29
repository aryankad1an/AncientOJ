/**
 * Comments written here: a new one as the record the thread renders, a reply
 * put into its place, what is typed into each box, and which box is open.
 * Nothing is sent anywhere; the component above only draws what this keeps.
 */
"use client";

import { useEffect, useSyncExternalStore } from "react";
import { now, type Comment } from "./content";
import { parseMarkdown } from "./markdown";
import { ACCOUNT } from "./profile";
import { useDraft } from "./drafts";

/** Ids only have to be unique within the page, since none of this is sent anywhere. */
let seq = 0;

export const newComment = (text: string): Comment => ({
  id: `local-${++seq}`,
  // authorship follows the account, not the display handle — see lib/profile
  author: ACCOUNT,
  date: now(),
  up: 0,
  down: 0,
  body: parseMarkdown(text),
  replies: [],
});

/** Rebuilds the branch down to `parentId` and leaves the rest of the tree alone. */
export function withReply(list: Comment[], parentId: string, reply: Comment): Comment[] {
  return list.map((c) =>
    c.id === parentId
      ? { ...c, replies: [...c.replies, reply] }
      : { ...c, replies: withReply(c.replies, parentId, reply) },
  );
}

/*
 * One writing box open at a time, across the whole page: opening a reply
 * closes the comment box, or the reply under another entry. What was typed in
 * the box that closed is its draft, so nothing is lost by the switch.
 */
let openBox: string | null = null;
const boxListeners = new Set<() => void>();

function setOpenBox(key: string | null) {
  openBox = key;
  boxListeners.forEach((l) => l());
}

function subscribeBox(fn: () => void) {
  boxListeners.add(fn);
  return () => boxListeners.delete(fn);
}

/** Whether box `key` is the open one, and the way to open or close it. */
export function useCommentBox(key: string) {
  const open = useSyncExternalStore(subscribeBox, () => openBox === key, () => false);
  // a box that leaves the page does not stay open on paper
  useEffect(
    () => () => {
      if (openBox === key) setOpenBox(null);
    },
    [key],
  );
  return {
    open,
    set: (on: boolean) => setOpenBox(on ? key : openBox === key ? null : openBox),
  };
}

const NO_DRAFT = { text: "" };

/**
 * What is being typed into one box, kept across closing it and across a reload.
 * The key names the entry and the comment being answered, so two open replies
 * never share a draft.
 */
export function useCommentDraft(key: string) {
  const { value, patch, reset } = useDraft(key, NO_DRAFT);
  return { text: value.text, set: (text: string) => patch({ text }), clear: reset };
}
