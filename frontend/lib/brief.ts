/** Entries cut down to what a list shows of one that is closed, so a page does not carry what nobody has opened. */
import type { Post, PostHead, PostPage } from "./content/model";
import { excerpt, parseMarkdown } from "./markdown";

export function brief({ body, ...head }: Post): PostHead {
  return { ...head, excerpt: excerpt(parseMarkdown(body)) };
}

/** A page of them, with the available body only where `open` says so. */
export const briefPage = (
  posts: PostPage,
  open: (p: Post) => boolean = () => false,
): PostPage<Post | PostHead> => ({
  ...posts,
  items: posts.items.map((p) => (open(p) ? p : brief(p))),
});
