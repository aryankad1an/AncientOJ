"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarButton,
  BarLink,
  Block,
  ConfirmButton,
  FormFoot,
  MarkdownEditor,
  PageBar,
  SectionBar,
  toast,
} from "./ui";
import { api } from "@/lib/api";
import { entryHref, entryNo, type Post } from "@/lib/content";
import { readingMinutes, words } from "@/lib/markdown";
import { hasDraft, usePostDraft, type PostDraft } from "@/lib/posts";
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

/**
 * Writing a blog entry, or changing `entry`. A new one is a draft that
 * survives a reload; a change is only kept once it is saved.
 */
export function PostEditor({ handle, entry }: { handle: string; entry?: Post }) {
  const router = useRouter();
  const stored = usePostDraft();
  const [changed, setChanged] = useState<PostDraft>({
    title: entry?.title ?? "",
    body: entry?.body ?? "",
  });
  const [filed, setFiled] = useState<Post | null>(null);
  // saved, and on the way to the entry: not to be sent again while the page changes
  const [saved, setSaved] = useState(false);
  const { busy, error, send } = useSend();

  const draft = entry ? changed : stored.value;
  const patch = entry
    ? (p: Partial<PostDraft>) => setChanged((d) => ({ ...d, ...p }))
    : stored.patch;

  const title = draft.title.trim();
  const count = words(draft.body);
  const minutes = readingMinutes(draft.body);

  const missing = title === "" ? "a title" : draft.body.trim() === "" ? "a body" : null;

  const publish = () => {
    if (missing || saved) return;
    send(async () => {
      if (entry) {
        const done = await api.savePost(entry.code, { title, body: draft.body });
        setSaved(true);
        toast("Entry saved");
        router.push(entryHref(done.code));
        router.refresh();
        return;
      }
      const post = await api.publish({ title, body: draft.body });
      stored.reset();
      setFiled(post);
      toast(`Published ${entryNo(post.code)}`);
      // lists already visited do not have it
      router.refresh();
      // the form was long; the confirmation replaces it from the top
      window.scrollTo({ top: 0 });
    });
  };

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

  return (
    <>
      <PageBar back={{ href: entry ? entryHref(entry.code) : "/blog", label: "blog" }}>
        <span className="mono dim">{entry ? `editing ${entryNo(entry.code)}` : "new entry"}</span>
        <span className="mono dim">
          {entry
            ? "not saved until you say so"
            : stored.ready
              ? "draft saved as you type"
              : "reading any saved draft…"}
        </span>
      </PageBar>

      <Block>
        <div className="desk">
          {/* a textarea so a long title wraps at the size it is read at; it is still one line of text */}
          <textarea
            ref={fitTitle}
            className="desk__title"
            rows={1}
            value={draft.title}
            onChange={(e) => {
              patch({ title: e.target.value.replace(/\s*\n\s*/g, " ") });
              fitTitle(e.target);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            placeholder="Title"
            aria-label="Entry title"
            maxLength={120}
            autoFocus
          />
        </div>
      </Block>

      <SectionBar
        label="Body"
        meta={count === 0 ? "empty" : `${count} ${count === 1 ? "word" : "words"} · ${minutes} min read`}
      />
      <Block>
        <MarkdownEditor
          variant="entry"
          label="Entry body"
          value={draft.body}
          onChange={(v) => patch({ body: v })}
          placeholder="Write in Markdown, or use the tools above. Enter finishes a line, and it reads as it will be published."
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              publish();
            }
          }}
        />
      </Block>

      <Block>
        <FormFoot
          note={
            error ??
            (missing
              ? `still needs ${missing}`
              : entry
                ? "ready · ⌘↵ saves"
                : `ready · published as ${handle} · ⌘↵ publishes`)
          }
        >
          {entry ? (
            <BarLink href={entryHref(entry.code)}>cancel</BarLink>
          ) : (
            <ConfirmButton
              onConfirm={stored.reset}
              question="Discard this draft?"
              detail="The title and body both go. This cannot be undone."
              confirm="discard"
              disabled={!hasDraft(draft)}
            >
              discard
            </ConfirmButton>
          )}
          <BarButton on onClick={publish} disabled={busy || saved || Boolean(missing)}>
            {saved ? "saved" : busy ? "sending…" : entry ? "save entry" : "publish entry"}
          </BarButton>
        </FormFoot>
      </Block>
    </>
  );
}
