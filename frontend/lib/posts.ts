/**
 * Entries written in this browser. `data/posts.json` is the archive; what is
 * published here is an overlay in front of it, kept across reloads, and `write`
 * is the one place it is persisted.
 */
"use client";

import { useSyncExternalStore } from "react";
import { POSTS, type Post } from "./content";
import { readStored, useDraft, writeStored } from "./drafts";

const KEY = "aoj:posts";
const DRAFT_KEY = "aoj:post-draft";
const NONE: Post[] = [];

/**
 * Entries used to carry tags, and so did the draft. Both are rewritten without
 * them the first time this module loads in a browser, before any hook has read
 * either key, so nothing old can bring a tag back.
 */
function forgetTags() {
  for (const key of [KEY, DRAFT_KEY]) {
    const raw = readStored(key);
    if (!raw?.includes('"tags"')) continue;
    try {
      const value = JSON.parse(raw);
      const strip = (o: Record<string, unknown>) => {
        const rest = { ...o };
        delete rest.tags;
        return rest;
      };
      writeStored(key, JSON.stringify(Array.isArray(value) ? value.map(strip) : strip(value)));
    } catch {
      // unreadable already; `load` starts clean from it
    }
  }
}

if (typeof window !== "undefined") forgetTags();

let state: Post[] | null = null;
const listeners = new Set<() => void>();

function load(): Post[] {
  if (state) return state;
  const raw = readStored(KEY);
  try {
    state = raw ? (JSON.parse(raw) as Post[]) : NONE;
  } catch {
    // a half-written or hand-edited value is not worth an error; start clean
    state = NONE;
  }
  return state;
}

function write(next: Post[]) {
  state = next;
  writeStored(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

export function addPost(post: Post) {
  write([post, ...load()]);
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** What this browser has published, newest first. Server rendering sees none. */
export function usePublished(): Post[] {
  return useSyncExternalStore(subscribe, load, () => NONE);
}

/** The archive with this browser's entries in front of it. */
export function usePosts(): Post[] {
  const mine = usePublished();
  return mine.length === 0 ? POSTS : [...mine, ...POSTS];
}

/* ------------------------------------------------------------ the draft */

export type PostDraft = { title: string; body: string };

const EMPTY_DRAFT: PostDraft = { title: "", body: "" };

/** The one entry being written, kept across reloads until it is published or discarded. */
export const usePostDraft = () => useDraft<PostDraft>(DRAFT_KEY, EMPTY_DRAFT);

/** Whether anything has been typed into the draft yet. */
export const hasDraft = (d: PostDraft) => `${d.title}${d.body}`.trim() !== "";

/** A draft's code, in its own series so it never collides with a shipped `B` entry. */
export const draftCode = (published: Post[]) =>
  `AOJ-D${String(published.length + 1).padStart(3, "0")}`;
