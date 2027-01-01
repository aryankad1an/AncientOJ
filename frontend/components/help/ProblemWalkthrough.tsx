"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ownKey, readStored, writeStored } from "@/lib/drafts";
import { listeners } from "@/lib/listeners";
import { useMe } from "@/lib/session";

const progress = listeners();
const keyFor = (handle: string) => ownKey("seen-problem-walkthrough", handle);

/** Count reaching the walkthrough itself, even when arriving from another guide. */
export function ProblemWalkthrough() {
  const me = useMe();
  useEffect(() => {
    if (me === undefined) return;
    const key = keyFor(me?.username ?? "");
    const section = document.getElementById("walkthrough");
    if (!section || readStored(key)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      writeStored(key, "1");
      progress.tell();
      observer.disconnect();
    });
    observer.observe(section);
    return () => observer.disconnect();
  }, [me]);
  return null;
}

export function useSeenWalkthrough() {
  const me = useMe();
  return useSyncExternalStore(progress.on, () => readStored(keyFor(me?.username ?? "")) === "1", () => false);
}
