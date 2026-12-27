"use client";

import { useRef } from "react";
import { EditorSurface } from "./EditorSurface";
import { useMentions } from "./MentionMenu";
import { MarkdownSurface } from "@/lib/surface/markdown";

/**
 * Markdown as the editor draws the line being written, on every line at once:
 * the words styled as they read and every mark beside them, dimmed. It is typed
 * in as the editor is, and hands back plain Markdown. For showing what is typed
 * next to what it makes; the editor itself is `MarkdownEditor`.
 */
export function MarkdownSource({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  /** what it is, for a screen reader */
  label: string;
  placeholder?: string;
}) {
  const surface = useRef<MarkdownSurface>(null);
  const mentions = useMentions((from, to, text) =>
    surface.current?.edit({ from, to, text, select: [from + text.length, from + text.length] }));

  return (
    <>
      <EditorSurface
        surfaceRef={surface}
        make={(root, caret, hooks) => new MarkdownSurface(root, caret, hooks, { source: true })}
        value={value}
        onChange={(text, how) => {
          onChange(text);
          const s = surface.current;
          if (s && (how === "type" || how === "erase")) mentions.look(text, s.sel.head);
          else mentions.close();
          return text;
        }}
        // the sample put back is a step undo can come back from
        keep
        className="mde__live"
        aria-label={label}
        data-ph={placeholder}
        spellCheck={false}
        onBlur={mentions.close}
        onKey={(e) => {
          if (mentions.key(e)) return true;
          // Tab indents; from here the next one goes on to the next box
          if (e.key === "Escape") surface.current?.root.blur();
          return false;
        }}
      />
      {mentions.menu}
    </>
  );
}
