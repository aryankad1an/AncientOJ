/**
 * The state around a thread: putting a comment in its place, what is typed
 * into each box, and which box is open.
 */
"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Comment } from "./content";
import { ownKey, useDraft, useOwner } from "./drafts";
import { listeners } from "./listeners";

/** Changes one comment, wherever in the tree it is. */
export function withComment(
  list: Comment[],
  id: string,
  change: (c: Comment) => Comment,
): Comment[] {
  return list.map((c) =>
    c.id === id ? change(c) : { ...c, replies: withComment(c.replies, id, change) },
  );
}

/** Takes one comment out. It stays as a gap while something living answers it, as the API keeps it. */
export function without(list: Comment[], id: string): Comment[] {
  return list.flatMap((c) => {
    const replies = without(c.replies, id);
    const gone = c.deleted || c.id === id;
    const replyCount = c.replyCount === undefined ? undefined : Math.max(0, c.replyCount - (c.replies.length - replies.length));
    if (gone && replies.length === 0 && !replyCount) return [];
    return [gone ? { ...c, deleted: true, author: null, body: "", replies, replyCount } : { ...c, replies, replyCount }];
  });
}

/*
 * One writing box open at a time, across the whole page: opening a reply
 * closes the comment box, or the reply under another entry. What was typed in
 * the box that closed is its draft, so nothing is lost by the switch.
 */
let openBox: string | null = null;
const boxes = listeners();

function setOpenBox(key: string | null) {
  openBox = key;
  boxes.tell();
}

/** Whether box `key` is the open one, and the way to open or close it. */
export function useCommentBox(key: string) {
  const open = useSyncExternalStore(boxes.on, () => openBox === key, () => false);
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
 * `name` has the entry and the comment being answered, so two open replies
 * never share a draft, and nor do two accounts.
 */
export function useCommentDraft(name: string) {
  const { value, patch, reset, saved, clearSubmitted } = useDraft(ownKey(name, useOwner()), NO_DRAFT);
  return { text: value.text, set: (text: string) => patch({ text }), clear: reset, saved, clearSubmitted };
}
