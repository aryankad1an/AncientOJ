"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { BarButton } from "./BarButton";
import { CollapseButton } from "./CollapseButton";
import { Composer } from "./Composer";
import { ConfirmButton } from "./ConfirmButton";
import { Disclosure } from "./Disclosure";
import { FeedEmpty } from "./Feed";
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
import { parseMarkdown } from "@/lib/markdown";
import { useGate, useMe, useSend } from "@/lib/session";

/** What can be done to the comments of a thread. Each settles once the API has agreed. */
type Acts = {
  reply: (parent: string, text: string) => Promise<void>;
  save: (id: string, text: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

/** What a comment says, and everything a reader or its writer does with it. */
function Said({ comment, entry, boxes, acts }: { comment: Comment; entry: string; boxes: string; acts: Acts }) {
  const box = useCommentBox(`reply:${boxes}:${comment.id}`);
  const editor = useCommentBox(`edit:${boxes}:${comment.id}`);
  const draft = useCommentDraft(`aoj:reply:${entry}:${comment.id}`);
  const [text, setText] = useState(comment.body);
  const { tally, cast } = useVote(comment, commentPath(comment.id));
  const { gate } = useGate();
  const { busy, error, send } = useSend();
  const own = useMe()?.username === comment.author;
  const blocks = useMemo(() => parseMarkdown(comment.body), [comment.body]);
  const pending = !box.open && draft.text.trim() !== "";

  if (editor.open) {
    return (
      <div className="cmt__composer">
        <Composer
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
          <>
            <TextButton onClick={() => editor.set(true)}>
              {text === comment.body ? "edit" : "edit · draft"}
            </TextButton>
            <ConfirmButton
              quiet
              disabled={busy}
              question="Delete this comment?"
              detail="Any replies to it stay. This cannot be undone."
              confirm="delete"
              onConfirm={() => send(() => acts.remove(comment.id))}
            >
              delete
            </ConfirmButton>
          </>
        )}
        {error && !box.open && <span className="mono dim plain">{error}</span>}
      </div>

      {box.open && (
        <div className="cmt__composer">
          <Composer
            autoFocus
            label={`Reply to ${comment.author}`}
            submitLabel="reply"
            placeholder={`Reply to ${comment.author}…`}
            value={draft.text}
            onChange={draft.set}
            busy={busy}
            error={error}
            onClose={() => box.set(false)}
            onSubmit={(body) =>
              send(async () => {
                await acts.reply(comment.id, body);
                draft.clear();
                box.set(false);
              })
            }
          />
        </div>
      )}
    </>
  );
}

function Thread({ comment, entry, boxes, acts }: { comment: Comment; entry: string; boxes: string; acts: Acts }) {
  const [open, setOpen] = useState(true);
  const id = useId();
  const hidden = countComments(comment.replies);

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
          <span className="mono dim">
            {hidden} {hidden === 1 ? "reply" : "replies"} hidden
          </span>
        )}
      </div>

      <div id={id}>
        <Disclosure open={open}>
          <div className="cmt__inner">
            {!comment.deleted && <Said comment={comment} entry={entry} boxes={boxes} acts={acts} />}

            {comment.replies.length > 0 && (
              <ul className="cmt__replies">
                {comment.replies.map((r) => (
                  <Thread key={r.id} comment={r} entry={entry} boxes={boxes} acts={acts} />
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
  shown = true,
  defaultOpen = false,
  copy,
}: {
  /** the entry's code */
  entry: string;
  /** how many there are, before the thread has been fetched to count */
  count: number;
  /** whether the entry is on screen; the thread is fetched once it is, and open */
  shown?: boolean;
  /** folded until a reader opens it, and fetched only then, each thread by itself */
  defaultOpen?: boolean;
  /** which showing of the entry this is, where one page shows it twice: each has its own boxes */
  copy?: string;
}) {
  // one box is open on a page at a time, by name; drafts are the entry's, wherever it is shown
  const boxes = copy ? `${copy}:${entry}` : entry;
  const [open, setOpen] = useState(defaultOpen);
  const [list, setList] = useState<Comment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useCommentBox(`comment:${boxes}`);
  const draft = useCommentDraft(`aoj:comment:${entry}`);
  const { gate } = useGate();
  const { busy, error, send } = useSend();
  const id = useId();
  const count = list ? countComments(list) : told;
  const pending = !box.open && draft.text.trim() !== "";

  // asked for once it is open and on screen; folding it again does not call the
  // request off, so reopening does not start the wait over
  const [asked, setAsked] = useState(false);
  if (shown && open && told > 0 && !asked) setAsked(true);
  const wanted = asked && list === null && !failed;
  useEffect(() => {
    if (!wanted) return;
    let left = false;
    api.thread(entry).then(
      (found) => !left && setList(found),
      () => !left && setFailed(true),
    );
    return () => {
      left = true;
    };
  }, [wanted, entry]);

  const change = (id: string, to: (c: Comment) => Comment) =>
    setList((l) => l && withComment(l, id, to));

  const acts: Acts = {
    // replies keep the order of the conversation under what they answer
    reply: async (parent, text) => {
      const made = await api.comment(entry, text, parent);
      // the API flattens a very deep thread, so it says where this one went
      change(made.parent ?? parent, (c) => ({ ...c, replies: [...c.replies, made] }));
      toast("Reply posted");
    },
    save: async (id, text) => {
      const saved = await api.saveComment(id, text);
      change(id, (c) => ({ ...saved, replies: c.replies }));
      toast("Comment saved");
    },
    remove: async (id) => {
      await api.deleteComment(id);
      setList((l) => l && without(l, id));
      toast("Comment deleted");
    },
  };

  // a new comment heads the thread, where its writer is looking
  const add = async (text: string) => {
    const made = await api.comment(entry, text);
    toast("Comment posted");
    if (list) {
      setList((l) => l && [made, ...l]);
      return;
    }
    // what it joins has not been fetched yet; it comes back with the rest. If it
    // does not, the comment was still made, so this is no reason to send it again
    try {
      setList(await api.thread(entry));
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
            {count} {count === 1 ? "comment" : "comments"}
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
            autoFocus
            label="Comment"
            placeholder="Add to the thread…"
            submitLabel="comment"
            value={draft.text}
            onChange={draft.set}
            busy={busy}
            error={error}
            onClose={() => box.set(false)}
            onSubmit={(text) =>
              send(async () => {
                await add(text);
                draft.clear();
                box.set(false);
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
            <ul>
              {list.map((c) => (
                <Thread key={c.id} comment={c} entry={entry} boxes={boxes} acts={acts} />
              ))}
            </ul>
          ) : failed ? (
            <FeedEmpty action={<BarButton onClick={() => setFailed(false)}>try again</BarButton>}>
              The comments could not be fetched.
            </FeedEmpty>
          ) : (
            wanted && <Loading label="Fetching comments" />
          )}
        </Disclosure>
      </div>
    </section>
  );
}
