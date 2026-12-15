/**
 * The help pages. For now there is one, on writing; content lives in
 * `data/help.json`, and this types it and finds a page by its address.
 */
import helpJson from "@/data/help.json";

/** A help page: what the writing box reads, as live examples; `syntax` names the samples. */
export type HelpTopic = { id: string; label: string; blurb: string; syntax: string };

export const HELP = (helpJson as { topics: HelpTopic[] }).topics;

export const helpTopic = (id: string) => HELP.find((t) => t.id === id) ?? null;

export const helpHref = (topic: string) => `/help/${topic}`;
