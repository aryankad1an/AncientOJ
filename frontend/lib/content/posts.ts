/** Naming entries, and counting what is under one. */
import type { Comment } from "./model";

/** `AOJ-B029` as a reader sees it, `B029`, and as an address spells it, `b029`. */
export const entryNo = (code: string) => code.replace("AOJ-", "");
export const entrySlug = (code: string) => entryNo(code).toLowerCase();

/** The entry, open, on the blog. */
export const entryHref = (code: string) => `/blog?read=${entrySlug(code)}`;

/** A standalone entry, without the blog list around it. */
export const entryPageHref = (code: string) => `/blog/${entrySlug(code)}`;

/** Every comment in a thread, replies included. One that was deleted is only a gap. */
export const countComments = (list: Comment[]): number =>
  list.reduce((n, c) => n + (c.deleted ? 0 : 1) + countComments(c.replies), 0);
