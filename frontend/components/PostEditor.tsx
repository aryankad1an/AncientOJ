"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BarButton,
  BarLink,
  Block,
  ConfirmButton,
  FormFoot,
  MarkdownEditor,
  SectionBar,
} from "./ui";
import { slugify, type Post } from "@/lib/content";
import { excerpt, parseMarkdown, readingMinutes, words } from "@/lib/markdown";
import { ACCOUNT } from "@/lib/profile";
import { addPost, draftCode, hasDraft, usePostDraft, usePublished } from "@/lib/posts";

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
 * Writing a blog entry. Title and body are one draft that survives a
 * reload, and the entry it builds is a real `Post`, so it renders through the
 * same row as everything already in the archive.
 */
export function PostEditor() {
  const { value: draft, patch, reset, ready } = usePostDraft();
  const published = usePublished();
  const [filed, setFiled] = useState<Post | null>(null);

  const title = draft.title.trim();
  const count = words(draft.body);
  const minutes = readingMinutes(draft.body);

  const missing = title === "" ? "a title" : draft.body.trim() === "" ? "a body" : null;

  const publish = () => {
    if (missing) return;
    const code = draftCode(published);
    const content = parseMarkdown(draft.body);
    const post: Post = {
      code,
      slug: `${code.toLowerCase()}-${slugify(title)}`,
      title,
      // authorship follows the account, not the display handle — see lib/profile
      author: ACCOUNT,
      // to the second, as the archive's entries are, so it can read "just now"
      date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      minutes,
      views: 0,
      up: 0,
      down: 0,
      featured: false,
      excerpt: excerpt(content),
      content,
      comments: [],
    };
    addPost(post);
    reset();
    setFiled(post);
    // the form was long; the confirmation replaces it from the top
    window.scrollTo({ top: 0 });
  };

  if (filed) {
    return (
      <div className="done">
        <span className="mono dim">Published · {filed.code.replace("AOJ-", "")}</span>
        <h1 className="pgtitle">{filed.title}</h1>
        <p className="pcard__bio">
          It is at the top of the blog, and listed on your profile.
        </p>
        <div className="done__acts">
          <BarLink href={`/blog?read=${filed.code.replace("AOJ-", "").toLowerCase()}`} on>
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
      <div className="subbar">
        <div className="bar">
          <Link className="mono dim backlink" href="/blog">
            ← blog
          </Link>
          <span className="mono dim">new entry</span>
          <span className="mono dim">{ready ? "draft saved as you type" : "reading any saved draft…"}</span>
        </div>
      </div>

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
          note={missing ? `still needs ${missing}` : `ready · published as ${ACCOUNT} · ⌘↵ publishes`}
        >
          <ConfirmButton
            onConfirm={reset}
            question="Discard this draft?"
            detail="The title and body both go. This cannot be undone."
            confirm="discard"
            disabled={!hasDraft(draft)}
          >
            discard
          </ConfirmButton>
          <BarButton on onClick={publish} disabled={Boolean(missing)}>
            publish entry
          </BarButton>
        </FormFoot>
      </Block>
    </>
  );
}
