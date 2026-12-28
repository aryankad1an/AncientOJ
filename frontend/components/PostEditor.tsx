"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarButton,
  BarLink,
  Block,
  ConfirmButton,
  Feed,
  FeedEmpty,
  FeedRowPanel,
  FormFoot,
  Loading,
  MarkdownEditor,
  PageBar,
  RichText,
  SectionBar,
  Spot,
  UserLink,
  ViewSwitch,
  When,
  toast,
  type WriteView,
} from "./ui";
import { sessionId, useMe } from "@/lib/session";
import { ReadOnly } from "./ui/ReadOnly";
import { api } from "@/lib/api";
import { entryHref, entryNo, type Post } from "@/lib/content";
import { minutesFor, parseMarkdown, words } from "@/lib/markdown";
import { hasDraft, usePostDraft, type PostDraft } from "@/lib/posts";
import { DRAFT_SAYS, missingNote } from "@/lib/drafts";
import { LIMITS, roomIn } from "@/lib/limits";
import { useSend } from "@/lib/session";

/**
 * Grows the title's box to its text where `field-sizing` is not supported. A
 * measured height is the one inline style here, because it is computed.
 */
const fitTitle = (el: HTMLTextAreaElement | null) => {
  if (!el || CSS.supports("field-sizing", "content")) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
};

/** The entry as the blog will show it, opened. */
function Preview({ draft, handle, entry }: { draft: PostDraft; handle: string; entry?: Post }) {
  const blocks = useMemo(() => parseMarkdown(draft.body), [draft.body]);
  return (
    <Feed>
      <FeedRowPanel
        className="row--post"
        lead={<span>{entry ? entryNo(entry.code) : "new"}</span>}
        title={draft.title.trim() || "Untitled"}
        sub={
          <>
            <UserLink handle={handle} /> — {entry ? <When iso={entry.date} /> : "not published yet"}
          </>
        }
      >
        <div className="post">
          {blocks.length > 0 ? (
            <RichText blocks={blocks} />
          ) : (
            <p className="mono dim plain">Nothing written yet.</p>
          )}
        </div>
      </FeedRowPanel>
    </Feed>
  );
}

/**
 * Writing a blog entry, or changing `entry`. A new one is a draft kept in the
 * account as it is typed; a change is only kept once it is saved.
 */
type EditorProps = { handle: string; entry?: Post };

export function PostEditor(props: EditorProps) {
  const me = useMe();
  return <Editor key={me?.username} {...props} />;
}

function Editor({ handle, entry }: EditorProps) {
  const session = sessionId();
  const router = useRouter();
  const stored = usePostDraft(!entry);
  const [changed, setChanged] = useState<PostDraft>({
    title: entry?.title ?? "",
    body: entry?.body ?? "",
  });
  const [view, setView] = useState<WriteView>("write");
  const [filed, setFiled] = useState<Post | null>(null);
  // saved, and on the way to the entry: not to be sent again while the page changes
  const [saved, setSaved] = useState(false);
  const { busy, error, send } = useSend();
  // saving or discarding the draft, apart from publishing: each button says only what it does
  const kept = useSend();

  const draft = entry ? changed : stored.value;
  const patch = entry
    ? (p: Partial<PostDraft>) => setChanged((d) => ({ ...d, ...p }))
    : stored.patch;

  const title = draft?.title.trim() ?? "";
  const body = draft?.body ?? "";
  // counted once, and behind the typing: a long entry's count waits for a free moment
  const counted = useDeferredValue(body);
  const count = useMemo(() => words(counted), [counted]);
  const minutes = minutesFor(count);

  const room = roomIn(body, LIMITS.entry.body);
  /** why it cannot be sent yet */
  const unready = missingNote({ title, body }) || (room.over && `the body is ${room.note}`);

  const publish = () => {
    if (!draft || unready || saved || busy || kept.busy) return;
    send(async () => {
      if (entry) {
        const done = await api.savePost(entry.code, { title, body });
        setSaved(true);
        toast("Entry saved");
        router.push(entryHref(done.code));
        router.refresh();
        return;
      }
      // a save still on its way must land before the entry, which clears the draft
      await stored.flush().catch(() => {});
      if (sessionId() !== session) return;
      const post = await api.publish({ title, body });
      if (sessionId() !== session) return;
      stored.forget();
      setFiled(post);
      setView("write");
      toast(`Published ${entryNo(post.code)}`);
      // lists already visited do not have it
      router.refresh();
      // the form was long; the confirmation replaces it from the top
      window.scrollTo({ top: 0 });
    });
  };

  const keep = () =>
    kept.send(async () => {
      await stored.save();
      toast("Draft saved");
    });

  if (filed) {
    return (
      <div className="done">
        <span className="mono dim">Published · {entryNo(filed.code)}</span>
        <h1 className="pgtitle">{filed.title}</h1>
        <p className="pcard__bio">
          It is at the top of the blog, and listed on your profile.
        </p>
        <div className="done__acts">
          <BarLink href={entryHref(filed.code)} on>
            read it on the blog
          </BarLink>
          <BarLink href="/profile">your profile</BarLink>
          <BarButton onClick={() => setFiled(null)}>write another</BarButton>
        </div>
      </div>
    );
  }

  /** why the draft cannot be saved or discarded now */
  const idle = busy ? "the entry is being sent"
    : kept.busy ? "wait for the draft to be saved"
      : (!draft || !hasDraft(draft)) && "nothing is written yet";

  const bar = (
    <PageBar
      back={{ href: entry ? entryHref(entry.code) : "/blog", label: "blog" }}
      end={draft && <ViewSwitch value={view} onChange={setView} spots={{ preview: "entry-preview" }} />}
    >
      <span className="mono dim">{entry ? `editing ${entryNo(entry.code)}` : "new entry"}</span>
      <span className="mono dim" role="status">
        {entry
          ? "not saved until you say so"
          : draft && (stored.status === "saving" || hasDraft(draft))
            ? DRAFT_SAYS[stored.status]
            : null}
      </span>
    </PageBar>
  );

  if (!draft) {
    return (
      <>
        {bar}
        {stored.error ? (
          <FeedEmpty action={<BarButton onClick={() => void stored.retry()}>try again</BarButton>}>
            The draft could not be fetched.
          </FeedEmpty>
        ) : (
          <Loading label="Opening the draft" />
        )}
      </>
    );
  }

  return (
    <>
      {bar}

      {view === "preview" ? (
        <Preview draft={draft} handle={handle} entry={entry} />
      ) : (
        <>
          <Block>
            <div className="desk">
              {/* a textarea so a long title wraps at the size it is read at; it is still one line of text */}
              <textarea
                ref={fitTitle}
                className="desk__title"
                rows={1}
                autoCorrect="off"
                readOnly={busy || saved}
                value={draft.title}
                onChange={(e) => {
                  if (busy || saved) return;
                  patch({ title: e.target.value.replace(/\s*\n\s*/g, " ") });
                  fitTitle(e.target);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                placeholder="Title"
                aria-label="Entry title"
                maxLength={LIMITS.entry.title}
                autoFocus
              />
            </div>
          </Block>

          <SectionBar
            label="Body"
            meta={count === 0 ? "empty" : [`${count} ${count === 1 ? "word" : "words"}`, `${minutes} min read`, room.note].filter(Boolean).join(" · ")}
          />
          <Block>
            <ReadOnly why={busy || saved ? "entry submitted" : ""}>
              <MarkdownEditor
                variant="entry"
                label="Entry body"
                value={draft.body}
                onChange={(v) => { if (!busy && !saved) patch({ body: v }); }}
                placeholder="Write in Markdown, or use the tools above. Enter finishes a line, and it reads as it will be published."
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    publish();
                  }
                }}
              />
            </ReadOnly>
          </Block>
        </>
      )}

      <Block>
        <FormFoot
          note={
            (error ?? kept.error) ??
            (unready ||
              (entry ? "ready · ⌘↵ saves" : `ready · published as ${handle} · ⌘↵ publishes`))
          }
        >
          {entry ? (
            <BarLink href={entryHref(entry.code)}>cancel</BarLink>
          ) : (
            <>
              <ConfirmButton
                onConfirm={() => kept.send(stored.discard)}
                question="Discard this draft?"
                detail="The title and body both go. This cannot be undone."
                confirm="discard"
                disabled={idle}
              >
                discard
              </ConfirmButton>
              <BarButton onClick={keep} disabled={idle}>
                {kept.busy ? "saving…" : "save draft"}
              </BarButton>
            </>
          )}
          <Spot name={!entry && "publish-entry"}>
            <BarButton on onClick={publish} disabled={saved ? "it is saved" : busy ? "it is being sent" : unready}>
              {saved ? "saved" : busy ? "sending…" : entry ? "save entry" : "publish entry"}
            </BarButton>
          </Spot>
        </FormFoot>
      </Block>
    </>
  );
}
