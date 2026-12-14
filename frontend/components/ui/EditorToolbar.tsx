"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { ToolIcon } from "./EditorIcons";
import type { Tool } from "@/lib/mdedit";
import { helpHref } from "@/lib/help";
import { useHydrated } from "@/lib/drafts";

type ToolDef = { tool: Tool; label: string; key?: string };

/** Three groups, in the order a writer reaches for them: marks, blocks, inserts. */
const GROUPS: ToolDef[][] = [
  [
    { tool: "bold", label: "Bold", key: "B" },
    { tool: "italic", label: "Italic", key: "I" },
    { tool: "code", label: "Inline code", key: "E" },
    { tool: "link", label: "Link", key: "K" },
  ],
  [
    { tool: "heading", label: "Heading" },
    { tool: "quote", label: "Quote" },
    { tool: "bullets", label: "Bulleted list" },
    { tool: "numbers", label: "Numbered list" },
  ],
  [
    { tool: "block", label: "Code block" },
    { tool: "maths", label: "Inline maths" },
    { tool: "mathblock", label: "Maths block" },
    { tool: "mention", label: "Mention someone" },
  ],
];

const TOOLS = GROUPS.flat();

/** ⌘ on a Mac, ctrl elsewhere — asked only once the browser has taken over, so the server's answer matches. */
const modKey = (hydrated: boolean) =>
  hydrated && /Mac|iP(hone|ad)/.test(navigator.platform) ? "⌘" : "ctrl ";

/**
 * The Markdown editor's tools, then the way to the help. One tab stop: the
 * arrows, Home and End move inside it. A press never takes the caret out of
 * the text, and the tool for the block being written shows as pressed.
 */
export function EditorToolbar({
  label,
  pressed,
  onTool,
}: {
  /** the field the tools act on, for a screen reader */
  label: string;
  pressed?: Tool;
  onTool: (tool: Tool) => void;
}) {
  const [cur, setCur] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  const mod = modKey(useHydrated());

  const rove = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const jump = e.key === "Home" ? 0 : e.key === "End" ? TOOLS.length - 1 : null;
    if (!step && jump === null) return;
    e.preventDefault();
    const next = jump ?? (cur + step + TOOLS.length) % TOOLS.length;
    setCur(next);
    bar.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  };

  return (
    <div className="mde__bar">
      <div ref={bar} className="mde__tools" role="toolbar" aria-label={`${label} formatting`} onKeyDown={rove}>
        {GROUPS.map((group, g) => (
          <span className="mde__grp" key={g}>
            {group.map((t) => {
              const i = TOOLS.indexOf(t);
              return (
                <button
                  key={t.tool}
                  type="button"
                  className="mde__tool"
                  data-tool={t.tool}
                  tabIndex={i === cur ? 0 : -1}
                  aria-label={t.label}
                  aria-pressed={pressed === t.tool}
                  title={t.key ? `${t.label} · ${mod}${t.key}` : t.label}
                  // the caret stays in the text; a click that took focus would lose the selection
                  onMouseDown={(e) => e.preventDefault()}
                  onFocus={() => setCur(i)}
                  onClick={() => onTool(t.tool)}
                >
                  <ToolIcon tool={t.tool} />
                </button>
              );
            })}
          </span>
        ))}
      </div>

      {/* a new tab, so reading the help never takes the writer away from the text */}
      <Link className="mono dim mde__help" href={helpHref("writing")} target="_blank">
        markdown help<span className="sr-only"> (opens in a new tab)</span>
      </Link>
    </div>
  );
}
