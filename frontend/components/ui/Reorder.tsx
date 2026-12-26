"use client";

import { useState, type DragEvent, type KeyboardEvent } from "react";
import { useReadOnly } from "./ReadOnly";
import { tip } from "./Tip";

/**
 * Putting a list in the order you want it.
 *
 * A row is dragged by its grip and dropped on another row; the grip is also a
 * button, so the same move is two arrow presses for anyone not using a pointer.
 * Drag is never the only way to reach it.
 *
 * The list itself is not held here — the caller owns the items and is told
 * which index moved where, so the same hook serves a ledger of ranges, a
 * format's lines, or anything else that has an order worth keeping.
 */
export function useReorder(count: number, onMove: (from: number, to: number) => void) {
  const [from, setFrom] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const end = () => {
    setFrom(null);
    setOver(null);
  };

  /** Spread onto the row: it is the drop target and reports where it sits. */
  const row = (i: number) => ({
    "data-row": i,
    "data-drag": from === i || undefined,
    "data-over": (over === i && from !== null && from !== i) || undefined,
    onDragOver: (e: DragEvent) => {
      if (from === null) return;
      // without this the drop is refused and the row never accepts anything
      e.preventDefault();
      setOver(i);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      if (from !== null && from !== i) onMove(from, i);
      end();
    },
  });

  /** Spread onto the grip: the only part of a row that starts a drag. */
  const grip = (i: number, label: string) => ({
    draggable: true,
    "aria-label": `${label}. Drag to reorder, or use the arrow keys`,
    onDragStart: (e: DragEvent) => {
      setFrom(i);
      e.dataTransfer.effectAllowed = "move";
      // Firefox starts no drag at all without something on the transfer
      e.dataTransfer.setData("text/plain", String(i));
      const rowEl = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-row]");
      if (rowEl) e.dataTransfer.setDragImage(rowEl, 12, 12);
    },
    onDragEnd: end,
    onKeyDown: (e: KeyboardEvent) => {
      const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
      if (to < 0 || to >= count) return;
      e.preventDefault();
      /*
       * Focus follows the row rather than the position. Left alone the grip
       * under the finger belonged to whatever moved into that slot, so a
       * second press moved a different row back the way the first came.
       */
      const list = (e.currentTarget as HTMLElement).closest("[data-row]")?.parentElement;
      onMove(i, to);
      requestAnimationFrame(() => {
        list?.querySelectorAll<HTMLElement>(".grip")[to]?.focus();
      });
    },
  });

  return { row, grip, dragging: from !== null };
}

/** The handle itself: a grab area that is also a button. */
export function Grip(props: React.ComponentProps<"button">) {
  const locked = useReadOnly();
  return (
    <button type="button" className="grip" {...props} {...tip(locked)} draggable={!locked} disabled={!!locked}>
      <span aria-hidden>⣿</span>
    </button>
  );
}
