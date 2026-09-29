"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { CollapseButton } from "./CollapseButton";
import { Composer } from "./Composer";
import { Disclosure } from "./Disclosure";
import { RichText } from "./RichText";
import { UserLink } from "./UserLink";
import { When } from "./When";
import { Votes, useVote } from "./Votes";
import { countComments, type Comment } from "@/lib/content";
import { parseMarkdown } from "@/lib/markdown";
import { ACCOUNT } from "@/lib/profile";
import { useDraft } from "@/lib/drafts";

/** Ids only have to be unique within the page, since none of this is sent anywhere. */
let seq = 0;
const draftComment = (text: string): Comment => ({
  id: `local-${++seq}`,
  // authorship follows the account, not the display handle — see lib/profile
  author: ACCOUNT,
  date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  up: 0,
  down: 0,
  body: parseMarkdown(text),
  replies: [],
});

/** Rebuilds the branch down to `parentId` and leaves the rest of the tree alone. */
function withReply(list: Comment[], parentId: string, reply: Comment): Comment[] {
  return list.map((c) =>
    c.id === parentId
      ? { ...c, replies: [...c.replies, reply] }
      : { ...c, replies: withReply(c.replies, parentId, reply) },
  );
}

const NO_DRAFT = { text: "" };

/*
 * One writing box open at a time, across the whole page: opening a reply
 * closes the comment box, or the reply under another entry. What was typed in
 * the box that closed is its draft, so nothing is lost by the switch.
 */
let openBox: string | null = null;
const boxListeners = new Set<() => void>();

function setOpenBox(key: string | null) {
  openBox = key;
  boxListeners.forEach((l) => l());
}

function subscribeBox(fn: () => void) {
  boxListeners.add(fn);
  return () => boxListeners.delete(fn);
}

/** Whether box `key` is the open one, and the way to open or close it. */
function useBox(key: string) {
  const open = useSyncExternalStore(subscribeBox, () => openBox === key, () => false);
  // a box that leaves the page does not stay open on paper
  useEffect(() => () => {
    if (openBox === key) setOpenBox(null);
  }, [key]);
  return {
    open,
    set: (on: boolean) => setOpenBox(on ? key : openBox === key ? null : openBox),
  };
}

/**
 * What is being typed into one box, kept across closing it and across a reload.
 * The key names the entry and the comment being answered, so two open replies
 * never share a draft.
 */
function useCommentDraft(key: string) {
  const { value, patch, reset } = useDraft(key, NO_DRAFT);
  return { text: value.text, set: (text: string) => patch({ text }), clear: reset };
}

function Thread({
  comment,
  entry,
  onReply,
}: {
  comment: Comment;
  /** the entry's code, for the draft key */
  entry: string;
  onReply: (parentId: string, text: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const box = useBox(`reply:${entry}:${comment.id}`);
  const replying = box.open;
  const { vote, cast } = useVote();
  const draft = useCommentDraft(`aoj:reply:${entry}:${comment.id}`);
  const id = useId();
  const hidden = countComments(comment.replies);
  const pending = !replying && draft.text.trim() !== "";

  return (
    <li className="cmt">
      <div className="cmt__head">
        <CollapseButton
          open={open}
          onToggle={() => setOpen((o) => !o)}
          label={`thread by ${comment.author}`}
          controls={id}
        />
        <UserLink className="mono" handle={comment.author} />
        <span className="mono dim">
          <When iso={comment.date} />
        </span>
        {!open && hidden > 0 && (
          <span className="mono dim">
            {hidden} {hidden === 1 ? "reply" : "replies"} hidden
          </span>
        )}
      </div>

      <div id={id}>
        <Disclosure open={open}>
          <div className="cmt__inner">
            <div className="cmt__body">
              <RichText blocks={comment.body} />
            </div>

            {/* what a reader does with a comment follows it, on the left where its text starts */}
            <div className="cmt__acts">
              <Votes tally={comment} vote={vote} onVote={cast} size="sm" />
              <button
                type="button"
                className="cmt__reply mono"
                onClick={() => box.set(!replying)}
                aria-expanded={replying}
              >
                {replying ? "close" : pending ? "reply · draft" : "reply"}
              </button>
            </div>

            {replying && (
              <div className="cmt__composer">
                <Composer
                  autoFocus
                  label={`Reply to ${comment.author}`}
                  submitLabel="reply"
                  placeholder={`Reply to ${comment.author}…`}
                  value={draft.text}
                  onChange={draft.set}
                  onClose={() => box.set(false)}
                  onSubmit={(text) => {
                    onReply(comment.id, text);
                    draft.clear();
                    box.set(false);
                  }}
                />
              </div>
            )}

            {comment.replies.length > 0 && (
              <ul className="cmt__replies">
                {comment.replies.map((r) => (
                  <Thread key={r.id} comment={r} entry={entry} onReply={onReply} />
                ))}
              </ul>
            )}
          </div>
        </Disclosure>
      </div>
    </li>
  );
}

export function Comments({
  comments,
  entry,
  defaultOpen = true,
}: {
  comments: Comment[];
  /** the entry's code: drafts are kept per entry */
  entry: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [list, setList] = useState(comments);
  const box = useBox(`comment:${entry}`);
  const writing = box.open;
  const draft = useCommentDraft(`aoj:comment:${entry}`);
  const id = useId();
  const count = countComments(list);
  const pending = !writing && draft.text.trim() !== "";

  const addReply = (parentId: string, text: string) =>
    setList((l) => withReply(l, parentId, draftComment(text)));

  // a new comment heads the thread, where its writer is looking; replies keep
  // the order of the conversation under what they answer
  const addComment = (text: string) => setList((l) => [draftComment(text), ...l]);

  return (
    <section className="cmts" aria-label="Comments">
      <div className="cmts__head">
        <CollapseButton
          open={open}
          onToggle={() => setOpen((o) => !o)}
          label="all comments"
          controls={id}
        />
        {/* the count is the thread's name, so it opens and closes it like the chevron */}
        {count > 0 ? (
          <button
            type="button"
            className="cmt__reply mono"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls={id}
          >
            {count} {count === 1 ? "comment" : "comments"}
          </button>
        ) : (
          <span className="mono dim">0 comments</span>
        )}
        <span className="mono dim" aria-hidden>
          ·
        </span>
        {/* writing is its own thing: the box opens under the head and leaves the
            thread as it was, open or shut */}
        <button
          type="button"
          className="cmt__reply mono"
          onClick={() => box.set(!writing)}
          aria-expanded={writing}
        >
          {writing ? "close" : pending ? "add comment · draft" : "add comment"}
        </button>
      </div>

      {writing && (
        <div className="cmts__composer">
          <Composer
            autoFocus
            label="Comment"
            placeholder="Add to the thread…"
            submitLabel="comment"
            value={draft.text}
            onChange={draft.set}
            onClose={() => box.set(false)}
            onSubmit={(text) => {
              addComment(text);
              draft.clear();
              box.set(false);
              // the new comment heads the thread, so the thread is shown
              setOpen(true);
            }}
          />
        </div>
      )}

      <div id={id}>
        <Disclosure open={open && count > 0}>
          <ul>
            {list.map((c) => (
              <Thread key={c.id} comment={c} entry={entry} onReply={addReply} />
            ))}
          </ul>
        </Disclosure>
      </div>
    </section>
  );
}
