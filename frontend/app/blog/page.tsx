import { Fetching } from "@/components/ui";
import { PostList } from "@/components/PostList";
import { POSTS } from "@/lib/content";

export const metadata = { title: "Blog — AncientOJ" };

/** Author and sort live in the query string, so the list waits for it. */
export default function BlogPage() {
  return (
    <Fetching label={`Opening the writing · ${POSTS.length} entries`}>
      <PostList />
    </Fetching>
  );
}

