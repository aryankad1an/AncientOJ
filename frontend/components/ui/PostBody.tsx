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
  copy,
}: {
  post: Post;
  /** its body, parsed */
  blocks: Block[];
  /** what its author can do with it */
  actions?: ReactNode;
  /** which showing of it this is, where a page shows it twice */
  copy?: string;
}) {
  return (
    <div className="post">
      <RichText blocks={blocks} known={post.mentions} />
      {actions && <div className="post__acts">{actions}</div>}
      <Comments entry={post.code} count={post.comments} copy={copy} />
    </div>
  );
}
