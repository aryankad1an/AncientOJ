"use client";

import { useState } from "react";
import { PostRow } from "./PostRow";
import { Feed, Pagination, paginate } from "./ui";
import { FEATURED, SITE } from "@/lib/content";

/** The home feed: featured entries in full, five to a page. */
export function FeaturedFeed() {
  const [page, setPage] = useState(1);
  const { pages, page: current, slice } = paginate(FEATURED, page, SITE.home.perPage);

  return (
    <>
      <Feed>
        {slice.map((p) => (
          <PostRow key={p.slug} post={p} collapsible={false} commentsOpen={false} />
        ))}
      </Feed>
      <Pagination page={current} pages={pages} onPage={setPage} />
    </>
  );
}
