"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { CollapseButton } from "./CollapseButton";
import { Composer } from "./Composer";
import { ConfirmButton } from "./ConfirmButton";
import { Disclosure } from "./Disclosure";
import { FeedFailed } from "./Feed";
import { Loading } from "./Loading";
import { RichText } from "./RichText";
import { TextButton } from "./TextButton";
import { toast } from "./Toast";
import { UserLink } from "./UserLink";
import { When } from "./When";
import { Votes, useVote } from "./Votes";
import { api, commentPath } from "@/lib/api";
import { useCommentBox, useCommentDraft, withComment, without } from "@/lib/comments";
import { countComments, type Comment } from "@/lib/content";
import { counted } from "@/lib/counted";
import { LIMITS } from "@/lib/limits";
import { parseMarkdown } from "@/lib/markdown";
import { useGate, useMe, useSend } from "@/lib/session";
import { useEver } from "@/lib/unfold";

/** What can be done to the comments of a thread. Each settles once the API has agreed. */
type Acts = {
  reply: (parent: string, text: string) => Promise<void>;
  save: (id: string, text: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  more: (parent: string, after?: string) => Promise<void>;
};

/** What a comment says, and everything a reader or its writer does with it. */
function Said({ comment, entry, acts }: { comment: Comment; entry: string; acts: Acts }) {
  const box = useCommentBox(`reply:${entry}:${comment.id}`);
  const editor = useCommentBox(`edit:${entry}:${comment.id}`);
  const draft = useCommentDraft(`reply:${entry}:${comment.id}`);
  const [text, setText] = useState(comment.body);
  const { tally, cast } = useVote(comment, commentPath(comment.id));
  const { gate } = useGate();
  const { busy, error, send } = useSend();
  const me = useMe();
  const own = me?.username === comment.author;
  const blocks = useMemo(() => parseMarkdown(comment.body), [comment.body]);
  const pending = !box.open && draft.text.trim() !== "";

  if (editor.open) {
    return (
      <div className="cmt__composer">
        <Composer
          most={LIMITS.comment}
          autoFocus
          label="Edit comment"
          submitLabel="save"
          value={text}
          onChange={setText}
          busy={busy}
          error={error}
          onClose={() => editor.set(false)}
          onSubmit={(body) =>
            send(async () => {
              await acts.save(comment.id, body);
              setText(body);
              editor.set(false);
            })
          }
        />
      </div>
    );
  }

  return (
    <>
      <div className="cmt__body">
        <RichText blocks={blocks} known={comment.mentions} />
      </div>

      {/* what a reader does with a comment follows it, on the left where its text starts */}
      <div className="cmt__acts">
        <Votes tally={tally} onVote={cast} own={own} size="sm" />
        <TextButton onClick={() => gate() && box.set(!box.open)} expanded={box.open}>
          {box.open ? "close" : pending ? "reply · draft" : "reply"}
        </TextButton>
        {own && (
          <TextButton onClick={() => editor.set(true)}>
            {text === comment.body ? "edit" : "edit · draft"}
          </TextButton>
        )}
        {(own || me?.operator) && (
          <ConfirmButton
            quiet
            disabled={busy && "wait for the last change to be saved"}
            question={own ? "Delete this comment?" : `Delete ${comment.author}’s comment?`}
            detail="Any replies to it stay. This cannot be undone."
            confirm="delete"
            onConfirm={() => send(() => acts.remove(comment.id))}
          >
            delete
          </ConfirmButton>
        )}
        {error && !box.open && <span className="mono dim plain">{error}</span>}
      </div>

      {box.open && (
        <div className="cmt__composer">
          <Composer
            most={LIMITS.comment}
            autoFocus
            label={`Reply to ${comment.author}`}
            submitLabel="reply"
            placeholder={`Reply to ${comment.author}…`}
            noun="reply"
            value={draft.text}
            onChange={draft.set}
            onDiscard={draft.clear}
            saved={draft.saved}
            busy={busy}
            error={error}
            onClose={() => box.set(false)}
            onSubmit={(body) =>
              send(async () => {
                await acts.reply(comment.id, body);
                if (draft.clearSubmitted()) box.set(false);
              })
            }
          />
        </div>
      )}
    </>
  );
}

function Thread({ comment, entry, acts }: { comment: Comment; entry: string; acts: Acts }) {
  const [open, setOpen] = useState(true);
  const id = useId();
  const hidden = comment.replyCount ?? countComments(comment.replies);
  const more = comment.nextReplies !== null && (comment.nextReplies !== undefined || hidden > comment.replies.length);
  const { busy, error, send } = useSend();

  return (
    <li className="cmt">
      <div className="cmt__head">
        <CollapseButton
          open={open}
          onToggle={() => setOpen((o) => !o)}
          label={comment.author ? `thread by ${comment.author}` : "thread under a deleted comment"}
          controls={id}
        />
        {comment.author ? (
          <UserLink className="mono" handle={comment.author} />
        ) : (
          <span className="mono dim">deleted</span>
        )}
        <span className="mono dim">
          <When iso={comment.date} />
          {comment.edited && " · edited"}
        </span>
        {!open && hidden > 0 && (
          <span className="mono dim">{counted(hidden, "reply", "replies")} hidden</span>
        )}
      </div>

      <div id={id}>
        <Disclosure open={open}>
          <div className="cmt__inner">
            {!comment.deleted && <Said comment={comment} entry={entry} acts={acts} />}

            {more && <TextButton onClick={() => send(() => acts.more(comment.id, comment.nextReplies ?? undefined))}>
              {busy ? "Loading replies…" : comment.nextReplies ? "Load more replies" : `Load replies (${hidden})`}
            </TextButton>}
            {error && <span role="alert">{error}</span>}
            {comment.replies.length > 0 && (
              <ul className="cmt__replies">
                {comment.replies.map((r) => (
                  <Thread key={r.id} comment={r} entry={entry} acts={acts} />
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
  entry,
  count: told,
}: {
  /** the entry's code */
  entry: string;
  /** how many there are, before the thread has been fetched to count */
  count: number;
}) {
  // folded until a reader opens it, and fetched only then, each thread by itself
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Comment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useCommentBox(`comment:${entry}`);
  const draft = useCommentDraft(`comment:${entry}`);
  const { gate } = useGate();
  const { busy, error, send } = useSend();
  const id = useId();
  const [total, setTotal] = useState<number | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const count = total ?? (list ? countComments(list) : told);
  const pending = !box.open && draft.text.trim() !== "";

  // asked for once it is open; folding it again does not call the
  // request off, so reopening does not start the wait over
  const asked = useEver(open && told > 0);
  const wanted = asked && list === null && !failed;
  useEffect(() => {
    if (!wanted) return;
    let left = false;
    api.thread(entry).then(
      (found) => { if (!left) {
        setList(found); setTotal(found.total ?? null); setNext(found.next ?? null);
      } },
      () => !left && setFailed(true),
    );
    return () => {
      left = true;
    };
  }, [wanted, entry]);

  const change = (id: string, to: (c: Comment) => Comment) =>
    setList((l) => l && withComment(l, id, to));

  const merge = (old: Comment[], added: Comment[]) => {
    const ids = new Set(old.map(c => c.id));
    return [...old, ...added.filter(c => !ids.has(c.id))];
  };
  const acts: Acts = {
    more: async (parent, after) => {
      const found = await api.thread(entry, parent, after);
      change(parent, c => ({ ...c, replies: merge(c.replies, found).sort((a, b) => a.date.localeCompare(b.date) || a.id.length - b.id.length || a.id.localeCompare(b.id)), nextReplies: found.next ?? null }));
    },
    // replies keep the order of the conversation under what they answer
    reply: async (parent, text) => {
      const made = await api.comment(entry, text, parent);
      // the API flattens a very deep thread, so it says where this one went
      change(made.parent ?? parent, (c) => ({ ...c, replies: [...c.replies, made],
        replyCount: c.replyCount === undefined ? undefined : c.replyCount + 1 }));
      setTotal(n => n === null ? null : n + 1);
      toast("Reply posted");
    },
    save: async (id, text) => {
      const saved = await api.saveComment(id, text);
      change(id, (c) => ({ ...c, ...saved, replies: c.replies }));
      toast("Comment saved");
    },
    remove: async (id) => {
      await api.deleteComment(id);
      setList((l) => l && without(l, id));
      setTotal(n => n === null ? null : Math.max(0, n - 1));
      toast("Comment deleted");
    },
  };

  // a new comment heads the thread, where its writer is looking
  const add = async (text: string) => {
    const made = await api.comment(entry, text);
    toast("Comment posted");
    if (list) {
      setList((l) => l && [made, ...l.filter(c => c.id !== made.id)]);
      setTotal(n => n === null ? null : n + 1);
      return;
    }
    // what it joins has not been fetched yet; it comes back with the rest. If it
    // does not, the comment was still made, so this is no reason to send it again
    try {
      const found = await api.thread(entry);
      setList(found); setTotal(found.total ?? null); setNext(found.next ?? null);
      setFailed(false);
    } catch {
      if (told === 0) setList([made]);
      else setFailed(true);
    }
  };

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
          <TextButton onClick={() => setOpen((o) => !o)} expanded={open} controls={id}>
            {counted(count, "comment")}
          </TextButton>
        ) : (
          <span className="mono dim">0 comments</span>
        )}
        <span className="mono dim" aria-hidden>
          ·
        </span>
        {/* writing is its own thing: the box opens under the head and leaves the
            thread as it was, open or shut */}
        <TextButton onClick={() => gate() && box.set(!box.open)} expanded={box.open}>
          {box.open ? "close" : pending ? "add comment · draft" : "add comment"}
        </TextButton>
      </div>

      {box.open && (
        <div className="cmts__composer">
          <Composer
            most={LIMITS.comment}
            autoFocus
            label="Comment"
            placeholder="Add to the thread…"
            submitLabel="comment"
            value={draft.text}
            onChange={draft.set}
            onDiscard={draft.clear}
            saved={draft.saved}
            busy={busy}
            error={error}
            onClose={() => box.set(false)}
            onSubmit={(text) =>
              send(async () => {
                await add(text);
                if (draft.clearSubmitted()) box.set(false);
                // the new comment heads the thread, so the thread is shown
                setOpen(true);
              })
            }
          />
        </div>
      )}

      <div id={id}>
        <Disclosure open={open && (list ? list.length > 0 : told > 0)}>
          {list ? (
            <>
            <ul>
              {list.map((c) => (
                <Thread key={c.id} comment={c} entry={entry} acts={acts} />
              ))}
            </ul>
            {next && <TextButton onClick={async () => {
              if (loadingMore) return;
              setLoadingMore(true); setMoreFailed(false);
              try {
                const found = await api.thread(entry, undefined, next);
                setList(l => merge(l ?? [], found)); setNext(found.next ?? null);
              } catch { setMoreFailed(true); }
              finally { setLoadingMore(false); }
            }}>{loadingMore ? "Loading comments…" : moreFailed ? "Retry loading comments" : "Load more comments"}</TextButton>}
            </>
          ) : failed ? (
            <FeedFailed onRetry={() => setFailed(false)}>The comments could not be fetched.</FeedFailed>
          ) : (
            wanted && <Loading label="Fetching comments" />
          )}
        </Disclosure>
      </div>
    </section>
  );
}
