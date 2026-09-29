/** The blog archive and the arithmetic every entry and comment shares. */
import postsJson from "@/data/posts.json";
import { countBy } from "./count";
import type { Comment, Post, Tally } from "./model";

export const POSTS = postsJson as Post[];

/** Everything flagged for the front page, newest first. */
export const FEATURED = POSTS.filter((p) => p.featured).sort((a, b) =>
  b.date.localeCompare(a.date),
);

/** Who to offer in a filter — only authors the list can actually filter down to. */
export const POST_AUTHORS = Array.from(new Set(POSTS.map((p) => p.author))).sort();

export const POSTS_PER_AUTHOR = countBy(POSTS, (p) => p.author);

/** Up less down: what "top" sorts by, since it is the number a reader can see. */
export const net = (t: Tally) => t.up - t.down;

/** Every comment in a thread, replies included. */
export const countComments = (list: Comment[]): number =>
  list.reduce((n, c) => n + 1 + countComments(c.replies), 0);
