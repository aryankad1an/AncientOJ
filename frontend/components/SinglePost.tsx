"use client";

import { useRouter } from "next/navigation";
import type { Post } from "@/lib/content";
import { PostRow } from "./PostRow";
import { Feed } from "./ui";

/** A long entry is the only body on its reading page. */
export function SinglePost({ post }: { post: Post }) {
  const router = useRouter();
  return (
    <main className="shelf">
      <Feed>
        <PostRow post={post} collapsible={false} relist={async () => router.replace("/blog")} />
      </Feed>
    </main>
  );
}
