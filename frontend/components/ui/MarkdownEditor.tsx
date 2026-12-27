"use client";

import { memo, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { EditorSurface } from "./EditorSurface";
import { EditorToolbar } from "./EditorToolbar";
import { useFilePicker } from "./FilePicker";
import { useMentions } from "./MentionMenu";
import { PictureSize } from "./PictureSize";
import { useReadOnly } from "./ReadOnly";
import { RichText } from "./RichText";
import { tip } from "./Tip";
import type { Resolve } from "@/lib/content";
import { parseMarkdown, pictureIn } from "@/lib/markdown";
import type { Kind } from "@/lib/mdblocks";
import type { Tool } from "@/lib/mdedit";
import { MarkdownSurface, type Port } from "@/lib/surface/markdown";

/** The tool that shows as pressed while the caret is in a block of this kind. */
const PRESSED: Partial<Record<Kind, Tool>> = {
  h2: "heading",
  h3: "heading",
  h4: "heading",
  quote: "quote",
  list: "bullets",
  olist: "numbers",
  code: "block",
  math: "mathblock",
};

/** Where the host keeps the pictures its text places. */
export type Pictures = {
  /** the file dialog's filter */
  accept: string;
  /** keeps them, and answers the Markdown that places each one kept, and why it stopped */
  add: (files: File[]) => Promise<{ refs: string[]; error?: string }>;
};

/** A block as it reads, drawn again only when its own source changes. */
const View = memo(function View({ src, resolve }: { src: string; resolve?: Resolve }) {
  return <RichText blocks={parseMarkdown(src, resolve)} />;
});

/** Blank lines left at the end are the editor's, somewhere to go on writing, and not the text's. */
const tidy = (text: string) => text.replace(/\n\s*\n\s*$/, "");

/**
 * Markdown, written the way Obsidian's live preview writes it. The line the
 * caret is on is its own source, styled as it reads: type `# ` and the `#` dims
 * and the line becomes a heading; take the space away and it is text again.
 * Every other line is the page. The host keeps plain Markdown.
 */
export function MarkdownEditor({
  value,
  onChange,
  label,
  placeholder,
  variant = "comment",
  autoFocus = false,
  onKeyDown,
  resolve,
  pictures,
}: {
  value: string;
  onChange: (v: string) => void;
  /** what the field is, for a screen reader: "Comment", "Entry body" */
  label: string;
  placeholder?: string;
  /** a comment is a short box; an entry is a page */
  variant?: "comment" | "entry";
  autoFocus?: boolean;
  /** the keys the host owns — send, cancel — after the editor has had its turn */
  onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void;
  /** finds a picture named in the text, where pictures are kept beside it; keep it stable */
  resolve?: Resolve;
  /** lets a picture be chosen, dropped or pasted into the text */
  pictures?: Pictures;
}) {
  const surface = useRef<MarkdownSurface>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  /** the blocks among the text that are drawn here, as the page has them */
  const [ports, setPorts] = useState<Port[]>([]);
  const [adding, setAdding] = useState(false);
  const [refused, setRefused] = useState("");
  const [hot, setHot] = useState(false);
  const locked = useReadOnly();

  // a handle chosen from the menu replaces what was typed of it
  const mentions = useMentions((from, to, text) =>
    surface.current?.edit({ from, to, text, select: [from + text.length, from + text.length] }));

  // what is drawn in the ports has its height only now, and the caret may be under it
  useLayoutEffect(() => surface.current?.paint(), [ports]);

  const take = async (files: File[]) => {
    if (!pictures || adding || files.length === 0) return;
    setAdding(true);
    setRefused("");
    const { refs, error } = await pictures.add(files);
    setAdding(false);
    if (error) setRefused(error);
    // the text may have moved on while they went up
    if (refs.length) surface.current?.place(refs);
  };

  const picker = useFilePicker({
    accept: pictures?.accept ?? "",
    multiple: true,
    onFiles: (files) => void take(files),
  });

  /** A file held over the text, which the browser would otherwise open in its place. */
  const carries = (e: DragEvent) => !!pictures && Array.from(e.dataTransfer.types).includes("Files");

  const keys = (e: KeyboardEvent<HTMLElement>) => {
    // while a mention is offered, its menu has the arrows, Enter, Tab and Escape
    if (mentions.key(e) || surface.current?.key(e.nativeEvent)) return true;
    onKeyDown?.(e);
    if (e.key === "Escape" && !e.defaultPrevented) surface.current?.root.blur();
    return true;
  };

  // the page it makes, in the editor's own box, with nowhere for a caret to go
  if (locked)
    return (
      <div className="mde" data-variant={variant}>
        <EditorToolbar label={label} onTool={() => {}} onPicture={pictures && (() => {})} />
        <div className="mde__doc" role="group" aria-label={label} data-locked {...tip(locked)}>
          {value.trim() === "" ? <p className="mde__ph">Nothing is written here.</p> : <View src={value} resolve={resolve} />}
        </div>
      </div>
    );

  return (
    <div className="mde" data-variant={variant}>
      <EditorToolbar
        label={label}
        pressed={kind ? PRESSED[kind] : undefined}
        onTool={(tool) => surface.current?.tool(tool)}
        onPicture={pictures && picker.open}
        adding={adding}
      />
      {pictures && picker.input}

      <div
        className="mde__doc"
        data-hot={hot || undefined}
        onDragOver={(e) => {
          if (!carries(e)) return;
          e.preventDefault();
          setHot(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHot(false);
        }}
        onDropCapture={(e) => {
          setHot(false);
          if (!carries(e)) return;
          e.preventDefault();
          e.stopPropagation();
          void take(Array.from(e.dataTransfer.files));
        }}
        onMouseDown={(e) => {
          // the empty ground round the text: carry on at the end
          if (e.target !== e.currentTarget || e.button !== 0) return;
          e.preventDefault();
          surface.current?.carryOn();
        }}
        // rendered links and handles are text to edit here, not places to go
        onClickCapture={(e) => {
          if ((e.target as Element).closest("a")) e.preventDefault();
        }}
      >
        <EditorSurface
          surfaceRef={surface}
          make={(root, caret, hooks) => new MarkdownSurface(root, caret, hooks, {
            ports: (next) => setPorts((was) =>
              was.length === next.length && was.every((p, i) => p.el === next[i].el && p.src === next[i].src) ? was : next),
          })}
          value={value}
          onChange={(text, how) => {
            const kept = tidy(text);
            if (kept !== value) onChange(kept);
            const s = surface.current;
            if (s && (how === "type" || how === "erase")) mentions.look(text, s.sel.head);
            else mentions.close();
            return kept;
          }}
          hooks={{
            drawn: () => setKind(surface.current?.kind ?? null),
            // a screenshot, or a picture copied off a page; text copied with one is still text
            paste: (data) => {
              if (!pictures || data.getData("text/plain") || !data.files.length) return false;
              void take(Array.from(data.files));
              return true;
            },
          }}
          autoFocus={autoFocus}
          className="mde__live"
          aria-label={label}
          data-ph={placeholder}
          spellCheck
          onKey={keys}
          onBlur={mentions.close}
        />
        {ports.map((p) => {
          const picture = p.picture ? pictureIn(p.src) : null;
          const own = picture && resolve?.(picture.name);
          return createPortal(
            <>
              {/* a picture's source says little about it, so it is drawn under it as it is sized */}
              {picture && own && <PictureSize value={picture.size} own={own} onChange={(size) => surface.current?.resize(size)} />}
              {(!p.picture || own) && <View src={p.src} resolve={resolve} />}
            </>,
            p.el,
            keyOf(p.el),
          );
        })}
      </div>
      {refused && (
        <p role="alert" className="mono plain acc mde__refused">
          {refused}
        </p>
      )}
      {mentions.menu}
    </div>
  );
}

/** A name for each element drawn into, so what is in it stays while others come and go. */
const names = new WeakMap<HTMLElement, string>();
let count = 0;
const keyOf = (el: HTMLElement) => {
  if (!names.has(el)) names.set(el, `port-${count++}`);
  return names.get(el)!;
};
