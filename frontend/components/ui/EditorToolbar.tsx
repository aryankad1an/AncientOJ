"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { ToolIcon } from "./EditorIcons";
import { TOOL_GROUPS, type Tool } from "@/lib/mdedit";
import { helpHref } from "@/lib/help";
import { useModKey } from "./Keys";

const GROUPS = TOOL_GROUPS;
const TOOLS = GROUPS.flat();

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
  const mod = useModKey();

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
                  title={t.key ? `${t.label} · ${mod}${mod === "⌘" ? "" : " "}${t.key}` : t.label}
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
