"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { BarButton } from "./BarButton";
import { IconButton, type Icon } from "./IconButton";
import { TextButton } from "./TextButton";
import { Popover } from "./Popover";
import { SlideToConfirm } from "./SlideToConfirm";
import { useReadOnly } from "./ReadOnly";
import type { Why } from "./Tip";

/**
 * A destructive action, asked where it was pressed.
 *
 * The question opens against the button with an arrow pointing back at it, so
 * what is about to go is never in doubt and the answer is one press away. A
 * modal for this stopped the whole page to ask about one row. Escape, a click
 * outside and `keep it` all keep the thing.
 */
export function ConfirmButton({
  onConfirm,
  children = "remove",
  title,
  question,
  detail,
  confirm = "remove",
  keep,
  slide,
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
  /** the question, above the two answers, as a sentence; defaults to the button's words, asked */
  question?: string;
  /** one line naming what is about to go */
  detail?: ReactNode;
  /** what the confirming button says */
  confirm?: string;
  /** what the button that leaves things as they are says */
  keep?: string;
  /** answered by a slide, for what other people see at once; `confirm` is then what it slides to */
  slide?: boolean;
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
  const disabled = useReadOnly() || unready;
  return (
    <Popover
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
          <BarButton on={on} disabled={disabled} title={title} expanded={open} onClick={toggle}>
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
          keep={keep}
          slide={slide}
          onKeep={close}
          onConfirm={() => {
            close();
            onConfirm();
          }}
        />
      )}
    </Popover>
  );
}

/** The question and its two answers, for a panel that is open already. */
export function Confirm({
  question,
  detail,
  confirm,
  keep: stay = "keep it",
  slide = false,
  onKeep,
  onConfirm,
}: {
  question: string;
  detail?: ReactNode;
  confirm: string;
  keep?: string;
  slide?: boolean;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  const keep = useRef<HTMLDivElement>(null);

  /* the answer that keeps the thing takes the focus, so a stray Enter is safe */
  useEffect(() => {
    keep.current?.querySelector("button")?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="cfm">
      <p className="mono cfm__q">{question}</p>
      {detail && <p className="mono dim plain cfm__what">{detail}</p>}
      {slide ? (
        <SlideToConfirm focus onConfirm={onConfirm}>{confirm}</SlideToConfirm>
      ) : (
        <div className="cfm__acts">
          <span ref={keep}>
            <BarButton onClick={onKeep}>{stay}</BarButton>
          </span>
          <BarButton on onClick={onConfirm}>
            {confirm}
          </BarButton>
        </div>
      )}
    </div>
  );
}
