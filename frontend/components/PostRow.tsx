"use client";

import { useState } from "react";
import {
  Disclosure,
  FeedRowExpandable,
  FeedRowPanel,
  PostBody,
  UserLink,
  Votes,
  When,
  useVote,
} from "./ui";
import type { Post } from "@/lib/content";

/** The anchor an entry's row carries, so `?read=` can bring it into view. */
export const entryAnchor = (code: string) => `entry-${code.replace("AOJ-", "").toLowerCase()}`;

/**
 * A blog entry in a list. Collapsible shows the excerpt and opens in place.
 * A list that keeps open entries in the address passes `open` and `onToggle`;
 * anywhere else the row remembers for itself.
 */
export function PostRow({
  post,
  collapsible = true,
  commentsOpen = true,
  open: opened,
  onToggle,
}: {
  post: Post;
  collapsible?: boolean;
  commentsOpen?: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  const [own, setOwn] = useState(false);
  const open = opened ?? own;
  const toggle = onToggle ?? (() => setOwn((o) => !o));
  const { vote, cast } = useVote();

  const cells = {
    className: "row--post",
    // the id, and the vote straight under it where a reader's eye starts the row
    lead: (
      <>
        <span>{post.code.replace("AOJ-", "")}</span>
        <Votes tally={post} vote={vote} onVote={cast} stacked />
      </>
    ),
    title: post.title,
  };

  const byline = (
    <>
      {/* who and when; the comment count heads the thread itself */}
      <UserLink handle={post.author} /> — <When iso={post.date} />
    </>
  );

  const body = <PostBody post={post} commentsOpen={commentsOpen} />;

  if (!collapsible) {
    return (
      <FeedRowPanel {...cells} sub={byline}>
        {body}
      </FeedRowPanel>
    );
  }

  return (
    <FeedRowExpandable
      {...cells}
      id={entryAnchor(post.code)}
      open={open}
      onToggle={toggle}
      sub={
        <>
          {byline} — {open ? "click to close" : "click to read"}
        </>
      }
      body={
        <Disclosure open={!open}>
          <span>{post.excerpt}</span>
        </Disclosure>
      }
    >
      <Disclosure open={open}>{body}</Disclosure>
    </FeedRowExpandable>
  );
}
