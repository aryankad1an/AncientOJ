"use client";

import { useState, type ReactNode } from "react";
import { BarButton } from "./BarButton";
import { IconButton, type Icon } from "./IconButton";
import { TextButton } from "./TextButton";
import { Popover } from "./Popover";
import { SlideToConfirm } from "./SlideToConfirm";
import { useReadOnly } from "./ReadOnly";
import type { Why } from "./Tip";

/**
 * An action that wants a second thought, asked where it was pressed.
 *
 * The question opens against the button with an arrow pointing back at it, so
 * what is about to go is never in doubt, and the answer is a slide away. A
 * modal for this stopped the whole page to ask about one row. Escape and a
 * click outside leave things as they are.
 */
export function ConfirmButton({
  onConfirm,
  children = "remove",
  title,
  hush,
  question,
  detail,
  confirm = "remove",
  on,
  disabled: unready,
  quiet = false,
  icon,
  align = "end",
}: {
  onConfirm: () => void;
  /** what the button says */
  children?: string;
  title?: string;
  /** a boxed button that says nothing when pointed at, but that it is read only: see `BarButton` */
  hush?: boolean;
  /** the question, above the slide, as a sentence; defaults to the button's words, asked */
  question?: string;
  /** one line naming what is about to go */
  detail?: ReactNode;
  /** what sliding does, after "slide to" */
  confirm?: string;
  /** the filled button of its bar */
  on?: boolean;
  disabled?: Why;
  /** a word in a line of text rather than a boxed button */
  quiet?: boolean;
  /** a mark in a row rather than a boxed button; `title` is then its name */
  icon?: Icon;
  /** which edge of the button the question hangs from */
  align?: "start" | "end";
}) {
  const readOnly = useReadOnly();
  const disabled = readOnly || unready;
  const [open, setOpen] = useState(false);
  if (disabled && open) setOpen(false);
  return (
    <Popover
      open={open}
      onOpen={setOpen}
      arrow
      align={align}
      width={300}
      trigger={({ open, toggle }) =>
        icon ? (
          <IconButton icon={icon} label={title ?? children} disabled={disabled} expanded={open} onClick={toggle} />
        ) : quiet ? (
          <TextButton disabled={disabled} expanded={open} onClick={toggle}>
            {children}
          </TextButton>
        ) : (
          <BarButton on={on} disabled={disabled} title={title} hush={hush && !readOnly} expanded={open} onClick={toggle}>
            {children}
          </BarButton>
        )
      }
    >
      {(close) => (
        <Confirm
          question={question ?? `${children}?`}
          detail={detail}
          confirm={confirm}
          onConfirm={() => {
            if (disabled) return;
            close();
            onConfirm();
          }}
        />
      )}
    </Popover>
  );
}

/** The question and the slide that answers it, for a panel that is open already. */
export function Confirm({
  question,
  detail,
  confirm,
  onConfirm,
}: {
  question: string;
  detail?: ReactNode;
  /** what sliding does, after "slide to" */
  confirm: string;
  onConfirm: () => void;
}) {
  return (
    <div className="cfm">
      <p className="mono cfm__q">{question}</p>
      {detail && <p className="mono dim plain cfm__what">{detail}</p>}
      {/* it takes the focus: a stray Enter or Space on it does nothing */}
      <SlideToConfirm focus onConfirm={onConfirm}>{confirm}</SlideToConfirm>
    </div>
  );
}
