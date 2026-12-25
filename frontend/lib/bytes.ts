/** How long a file is, in words, and the start of one too long to show. */
export const kb = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`;

/** A size that may be too small to round to a kilobyte. */
export const size = (bytes: number) => (bytes < 1024 ? `${bytes} B` : kb(bytes));

export const byteLength = (text: string) => new TextEncoder().encode(text).length;

/**
 * Is a text over so many bytes? Asked of every test at every keystroke, so one
 * of megabytes is not encoded to find out: a character is one to three bytes.
 */
export const longerThan = (text: string, bytes: number) =>
  text.length > bytes || (text.length * 3 > bytes && byteLength(text) > bytes);

/** The first `limit` bytes of a text, less a character they would cut in two, and the bytes in all of it. */
export function startOf(text: string, limit: number): { shown: { text: string; bytes: number }; held: number } {
  const all = new TextEncoder().encode(text);
  if (all.length <= limit) return { shown: { text, bytes: all.length }, held: all.length };
  // a stream's decoder holds back what it has only part of
  const start = new TextDecoder("utf-8", { ignoreBOM: true }).decode(all.subarray(0, limit), { stream: true });
  return { shown: { text: start, bytes: limit }, held: all.length };
}
