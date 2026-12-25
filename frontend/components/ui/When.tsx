"use client";

import { ago, fmt } from "@/lib/content";
import { useHydrated } from "@/lib/drafts";
import { tip } from "./Tip";

/**
 * When something happened, as a reader says it: "yesterday", "4 days ago",
 * then the date once it is a month old. A page built ahead of time cannot know
 * today, so the server prints the date and the browser rewords it; the exact
 * date stays on hover and in the markup.
 */
export function When({ iso, precise = false }: { iso: string; precise?: boolean }) {
  const hydrated = useHydrated();
  if (precise) return <time dateTime={iso}>{hydrated ? new Date(iso).toLocaleString("en-GB", {
    dateStyle: "medium", timeStyle: "medium",
  }) : iso}</time>;
  return (
    <time dateTime={iso} {...tip(fmt(iso))}>
      {hydrated ? ago(iso) : fmt(iso)}
    </time>
  );
}
