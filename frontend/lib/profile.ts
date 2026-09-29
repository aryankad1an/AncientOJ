/**
 * The signed-in profile. `data/profile.json` is the account; edits are an
 * overlay over it, and `save` is the one place a change is written.
 */
"use client";

import { useSyncExternalStore } from "react";
import { PROFILE, type Profile } from "./content";
import { readStored, writeStored } from "./drafts";

const KEY = "aoj:profile";

/** How the data files attribute a post. Not editable, or renaming would orphan your work. */
export const ACCOUNT = PROFILE.username;

/** Only these are editable; the rest of the account is the server's business. */
export type ProfileEdits = Partial<
  Pick<Profile, "username" | "firstName" | "lastName" | "bio" | "avatar">
>;

let edits: ProfileEdits | null = null;
let snapshot: Profile = PROFILE;
const listeners = new Set<() => void>();

function load(): ProfileEdits {
  if (edits) return edits;
  const raw = readStored(KEY);
  try {
    edits = raw ? (JSON.parse(raw) as ProfileEdits) : {};
  } catch {
    // a half-written or hand-edited value is not worth an error; start clean
    edits = {};
  }
  return edits;
}

/** Rebuilt once per change: `useSyncExternalStore` compares by identity and would loop otherwise. */
function rebuild() {
  snapshot = { ...PROFILE, ...load() };
  listeners.forEach((l) => l());
}

export function saveProfile(next: ProfileEdits) {
  edits = { ...load(), ...next };
  writeStored(KEY, JSON.stringify(edits));
  rebuild();
}

export function resetProfile() {
  edits = {};
  writeStored(KEY, JSON.stringify(edits));
  rebuild();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The live profile. Server rendering gets the shipped account; the overlay lands on the client. */
export function useProfile(): Profile {
  return useSyncExternalStore(
    subscribe,
    () => {
      if (!edits) snapshot = { ...PROFILE, ...load() };
      return snapshot;
    },
    () => PROFILE,
  );
}
