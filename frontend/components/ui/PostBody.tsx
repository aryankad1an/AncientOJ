import type { ReactNode } from "react";
import { Comments } from "./Comments";
import { RichText } from "./RichText";
import type { Block, Comment, Post } from "@/lib/content";

/** A whole entry: content, then its comment thread. Its vote sits in the row, under the id. */
export function PostBody({
  post,
  blocks,
  actions,
  thread,
}: {
  post: Post;
  /** its body, parsed */
  blocks: Block[];
  /** what its author can do with it */
  actions?: ReactNode;
  /** its comments, if they came with it */
  thread?: Comment[] | null;
}) {
  return (
    <div className="post">
      <RichText blocks={blocks} known={post.mentions} />
      {actions && <div className="post__acts">{actions}</div>}
      <Comments
        entry={post.code}
        count={post.comments}
        thread={thread}
      />
    </div>
  );
}
