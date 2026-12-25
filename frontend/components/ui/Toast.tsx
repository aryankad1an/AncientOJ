"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { TextButton } from "./TextButton";

/**
 * A line in the bottom right saying something was saved. Anything may call
 * `toast()`; the one `<Toaster>` in the layout shows it, across page changes.
 */

type Note = { id: number; text: string; leaving: boolean; error?: boolean };

/** long enough to read a sentence; the clock stops while the pointer or focus is on one */
export const TOAST_MS = 4000;
/** what went wrong takes longer to take in */
export const ERROR_MS = 9000;
/** the fade out, kept in step with `.toast[data-leaving]` */
const LEAVE_MS = 180;
/** past this many, the oldest goes */
const MOST = 3;

let notes: Note[] = [];
let next = 1;
const NONE: Note[] = [];
const listeners = new Set<() => void>();

function change(to: Note[]) {
  notes = to;
  listeners.forEach((l) => l());
}

function remove(id: number) {
  change(notes.filter((n) => n.id !== id));
}

/** Starts it fading, then takes it away. */
export function dismiss(id: number) {
  if (!notes.some((n) => n.id === id && !n.leaving)) return;
  change(notes.map((n) => (n.id === id ? { ...n, leaving: true } : n)));
  setTimeout(() => remove(id), LEAVE_MS);
}

/** Takes every toast away at once; for tests. */
export function forgetToasts() {
  change([]);
}

/** Says something was saved, or, as an `error`, what went wrong. The same words twice in a row show once, timed afresh. */
export function toast(text: string, { error = false } = {}) {
  const kept = notes.filter((n) => n.text !== text || n.leaving);
  const shown = [...kept, { id: next++, text, leaving: false, error }];
  change(shown.slice(-MOST));
}

const AFTER = "aoj:toast";

/** Says something once the page has loaded again: it is about to be. */
export function toastAfterReload(text: string) {
  try {
    sessionStorage.setItem(AFTER, text);
  } catch {
    // storage refused (private mode, say): it goes unsaid
  }
}

/** What was left to say by the page before this one. */
function sayLeftOver() {
  try {
    const text = sessionStorage.getItem(AFTER);
    sessionStorage.removeItem(AFTER);
    if (text) toast(text);
  } catch {
    // nothing kept, nothing said
  }
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** Every toast; the layout holds the only one. */
export function Toaster() {
  const shown = useSyncExternalStore(
    subscribe,
    () => notes,
    () => NONE,
  );
  const [held, setHeld] = useState(false);
  useEffect(sayLeftOver, []);

  return (
    <div
      className="toasts"
      role="status"
      aria-live="polite"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      {shown.map((n) => (
        <Toast key={n.id} note={n} held={held} />
      ))}
    </div>
  );
}

function Toast({ note, held }: { note: Note; held: boolean }) {
  /** what is left of its time, kept across a hold */
  const left = useRef(note.error ? ERROR_MS : TOAST_MS);

  useEffect(() => {
    if (held || note.leaving) return;
    const from = Date.now();
    const timer = setTimeout(() => dismiss(note.id), left.current);
    return () => {
      clearTimeout(timer);
      left.current -= Date.now() - from;
    };
  }, [held, note.id, note.leaving]);

  return (
    <div className="toast" data-error={note.error || undefined} data-leaving={note.leaving || undefined}>
      <span className="toast__mark" aria-hidden />
      <span className="toast__text">{note.text}</span>
      <TextButton onClick={() => dismiss(note.id)}>dismiss</TextButton>
    </div>
  );
}
