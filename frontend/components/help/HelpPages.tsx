"use client";

import { Segmented } from "../ui";
import { HELP, helpHref, helpTopic } from "@/lib/help";

/** The help pages, joined: each is a page of its own. */
export function HelpPages({ topic }: { topic: string }) {
  return (
    <Segmented options={HELP.map((t) => t.id)} value={topic} href={helpHref} label={(id) => helpTopic(id)?.short ?? id} />
  );
}
