/** How much of each thing the API keeps: `data/limits.json`, which it reads too, and `data/labs.json` for Labs. */
import limitsJson from "@/data/limits.json";

export const LIMITS = limitsJson;

const n = (x: number) => x.toLocaleString("en-US");

/**
 * What a box says of its length: nothing until little room is left, then how
 * much, then how far past the end it is. Text is never cut short as it is
 * typed or pasted, so it is the writer who chooses what goes.
 */
export function roomIn(text: string, most: number): { note: string; over: boolean } {
  const left = most - text.length;
  if (left < 0) return { note: `${n(-left)} over the limit of ${n(most)} characters`, over: true };
  return { note: left <= most / 10 ? `${n(left)} ${left === 1 ? "character" : "characters"} left` : "", over: false };
}
