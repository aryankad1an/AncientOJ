"use client";

import { BarButton } from "./BarButton";
import { MarkdownEditor } from "./MarkdownEditor";

/**
 * The writing surface for comments and replies: the Markdown editor, and a foot
 * that says how to send. The text is the host's, so a draft outlives the box.
 */
export function Composer({
  value,
  onChange,
  onSubmit,
  onClose,
  label,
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
  label: string;
  placeholder?: string;
  submitLabel?: string;
  autoFocus?: boolean;
  /** on its way: it cannot be sent twice */
  busy?: boolean;
  /** why it was not sent */
  error?: string | null;
}) {
  const empty = value.trim() === "";

  const send = () => {
    if (!empty && !busy) onSubmit(value.trim());
  };

  return (
    <div className="composer">
      <MarkdownEditor
        label={label}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onKeyDown={(e) => {
          // ⌘↵ / ctrl↵ sends, matching the workbench
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            send();
          }
          if (e.key === "Escape" && onClose) {
            e.preventDefault();
            onClose();
          }
        }}
      />

      <div className="composer__foot">
        <span className="mono dim plain">
          {error ?? (empty ? "Markdown works here" : "⌘↵ to send · esc closes, the draft stays")}
        </span>
        <span className="composer__acts">
          {onClose && <BarButton onClick={onClose}>close</BarButton>}
          <BarButton on onClick={send} disabled={empty || busy} title="⌘↵">
            {busy ? "sending…" : submitLabel}
          </BarButton>
        </span>
      </div>
    </div>
  );
}
