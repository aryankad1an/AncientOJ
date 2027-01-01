import type { ReactNode } from "react";
import { Comments } from "./Comments";
import { RichText } from "./RichText";
import type { Block, Post } from "@/lib/content";

/**
 * A whole entry: content, then its comment thread, folded until a reader opens
 * it. Its vote sits in the row, under the id.
 */
export function PostBody({
  post,
  blocks,
  actions,
  continuation,
}: {
  post: Post;
  /** its body, parsed */
  blocks: Block[];
  /** what its author can do with it */
  actions?: ReactNode;
  continuation?: ReactNode;
}) {
  return (
    <div className="post">
      <RichText blocks={blocks} known={post.mentions} />
      {continuation && <div className="post__acts">{continuation}</div>}
      {actions && <div className="post__acts">{actions}</div>}
      <Comments entry={post.code} count={post.comments} />
    </div>
  );
}
