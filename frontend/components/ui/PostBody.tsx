import { Comments } from "./Comments";
import { RichText } from "./RichText";
import type { Post } from "@/lib/content";

/** A whole entry: content, then its comment thread. Its vote sits in the row, under the id. */
export function PostBody({ post, commentsOpen = true }: { post: Post; commentsOpen?: boolean }) {
  return (
    <div className="post">
      <RichText blocks={post.content} />
      <Comments comments={post.comments} entry={post.code} defaultOpen={commentsOpen} />
    </div>
  );
}
