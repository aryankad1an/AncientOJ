"use client";

import { useMemo, useState } from "react";
import { BarButton } from "./BarButton";
import { ConfirmButton } from "./ConfirmButton";
import { MarkdownEditor } from "./MarkdownEditor";
import { RichText } from "./RichText";
import { spot } from "./Spot";
import { ViewSwitch, type WriteView } from "./ViewSwitch";
import { parseMarkdown } from "@/lib/markdown";
import { DRAFT_SAYS, missingNote } from "@/lib/drafts";

/**
 * The writing surface for comments, replies and messages, written the way an
 * entry is: the same editor, a preview of what readers will get, a line that
 * says the draft is kept, what is still missing, and a discard that asks. The
 * text is the host's, so a draft outlives the box.
 */
export function Composer({
  value,
  onChange,
  onSubmit,
  onClose,
  onDiscard,
  label,
  noun = "comment",
  placeholder = "Say something…",
  submitLabel = "post",
  autoFocus = false,
  busy = false,
  error = null,
}: {
  value: string;
  onChange: (v: string) => void;
  /** handed the trimmed text; the host clears the draft once it is kept */
  onSubmit: (text: string) => void;
  /** hides the box; what was typed stays in the draft */
  onClose?: () => void;
  /** throws the kept draft away; given only where the text is a draft kept as it is typed */
  onDiscard?: () => void;
  label: string;
  /** what is written, for the note that says it is still missing: "comment", "reply" */
  noun?: string;
  placeholder?: string;
  submitLabel?: string;
  autoFocus?: boolean;
  /** on its way: it cannot be sent twice */
  busy?: boolean;
  /** why it was not sent */
  error?: string | null;
}) {
  const [view, setView] = useState<WriteView>("write");
  const blocks = useMemo(() => (view === "preview" ? parseMarkdown(value) : []), [view, value]);
  const missing = missingNote({ [noun]: value });

  const send = () => {
    if (!missing && !busy) onSubmit(value.trim());
  };

  return (
    <div
      className="composer"
      onKeyDown={(e) => {
        // ⌘↵ / ctrl↵ sends, matching the workbench, from the text or the preview
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          send();
        }
        if (e.key === "Escape" && onClose && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="composer__head" {...spot(noun !== "message" && "comment-box")}>
        <ViewSwitch value={view} onChange={setView} />
        <span className="mono dim" role="status">
          {onDiscard && !missing ? DRAFT_SAYS.saved : null}
        </span>
      </div>

      {/* both in one cell: the box keeps the taller one's height, and the editor,
          its caret and its undo stay where they were while the preview is up */}
      <div className="composer__body">
        <div inert={view === "preview"} data-off={view === "preview" || undefined}>
          <MarkdownEditor
            label={label}
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            autoFocus={autoFocus}
          />
        </div>
        {view === "preview" && (
          <div className="composer__preview" role="group" aria-label={`${label}, as it will read`}>
            {blocks.length > 0 ? (
              <RichText blocks={blocks} />
            ) : (
              <p className="mono dim plain">Nothing written yet.</p>
            )}
          </div>
        )}
      </div>

      <div className="composer__foot">
        <span className="mono dim plain">
          {error ?? (missing || `ready · ⌘↵ sends${onClose ? " · esc closes, the draft stays" : ""}`)}
        </span>
        <span className="composer__acts">
          {onDiscard && (
            <ConfirmButton
              onConfirm={onDiscard}
              question="Discard this draft?"
              detail="What you wrote goes. This cannot be undone."
              confirm="discard"
              disabled={busy ? "it is being sent" : missing && "nothing is written yet"}
            >
              discard
            </ConfirmButton>
          )}
          {onClose && <BarButton onClick={onClose}>close</BarButton>}
          <BarButton on onClick={send} disabled={busy ? "it is being sent" : missing && `write your ${noun} first`} title="⌘↵">
            {busy ? "sending…" : submitLabel}
          </BarButton>
        </span>
      </div>
    </div>
  );
}
