"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { ToolIcon } from "./EditorIcons";
import { PICTURE, TOOL_GROUPS, type Tool, type ToolDef } from "@/lib/mdedit";
import { helpHref } from "@/lib/help";
import { Keys, useModKey } from "./Keys";
import { useReadOnly } from "./ReadOnly";
import { spot } from "./Spot";

/** The tools, with the picture among the inserts where there is somewhere to keep one. */
const PLAIN: ToolDef[][] = TOOL_GROUPS;
const WITH_PICTURE: ToolDef[][] = [...TOOL_GROUPS.slice(0, -1), [PICTURE, ...TOOL_GROUPS[TOOL_GROUPS.length - 1]]];

/** the tools a tip is about, by the names of their places */
const TOOL_SPOTS: Partial<Record<ToolDef["tool"], string>> = { bold: "tool-bold", bullets: "tool-bullets", block: "tool-block", maths: "tool-maths", picture: "tool-picture", mention: "tool-mention" };

/**
 * The Markdown editor's tools, then the way to the help. One tab stop: the
 * arrows, Home and End move inside it. A press never takes the caret out of
 * the text, and the tool for the block being written shows as pressed.
 */
export function EditorToolbar({
  label,
  pressed,
  onTool,
  onPicture,
  adding = false,
}: {
  /** the field the tools act on, for a screen reader */
  label: string;
  pressed?: Tool;
  onTool: (tool: Tool) => void;
  /** asks for a picture, where the text can hold one */
  onPicture?: () => void;
  /** a picture is on its way up */
  adding?: boolean;
}) {
  const groups = onPicture ? WITH_PICTURE : PLAIN;
  const tools = groups.flat();
  const [cur, setCur] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  const mod = useModKey();
  const locked = useReadOnly();

  const rove = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const jump = e.key === "Home" ? 0 : e.key === "End" ? tools.length - 1 : null;
    if (!step && jump === null) return;
    e.preventDefault();
    const next = jump ?? (cur + step + tools.length) % tools.length;
    setCur(next);
    bar.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  };

  return (
    <div className="mde__bar">
      <div ref={bar} className="mde__tools" role="toolbar" aria-label={`${label} formatting`} onKeyDown={rove}>
        {groups.map((group, g) => (
          <span className="mde__grp" key={g}>
            {group.map((t) => {
              const i = tools.indexOf(t);
              return (
                <button
                  key={t.tool}
                  type="button"
                  className="mde__tool"
                  data-tool={t.tool}
                  {...spot(TOOL_SPOTS[t.tool])}
                  tabIndex={i === cur ? 0 : -1}
                  aria-label={t.label}
                  aria-pressed={pressed === t.tool}
                  aria-keyshortcuts={t.key ? `${mod === "⌘" ? "Meta" : "Control"}+${t.key}` : undefined}
                  // the caret stays in the text; a click that took focus would lose the selection
                  onMouseDown={(e) => e.preventDefault()}
                  onFocus={() => setCur(i)}
                  disabled={!!locked || (t.tool === "picture" && adding)}
                  onClick={() => (t.tool === "picture" ? onPicture?.() : onTool(t.tool))}
                >
                  <ToolIcon tool={t.tool} />
                  {/* what the tool is, on hover or keyboard focus; the button's label already says it aloud */}
                  <span className="mde__tip" aria-hidden>
                    <span className="mde__tip-name">
                      {locked || (t.tool === "picture" && adding) ? locked || "wait for the picture being added" : t.label}
                      {t.key && <Keys keys={["mod", t.key]} />}
                    </span>
                    <code className="mde__tip-md">{t.writes}</code>
                  </span>
                </button>
              );
            })}
          </span>
        ))}
      </div>

      <span className="mono plain mde__adding" role="status">
        {adding && "adding the picture…"}
      </span>

      {/* a new tab, so reading the help never takes the writer away from the text */}
      <Link className="mono dim mde__help" href={helpHref("writing")} target="_blank" {...spot("markdown-help")}>
        <span className="mde__md">markdown </span>help<span className="sr-only"> (opens in a new tab)</span>
      </Link>
    </div>
  );
}
