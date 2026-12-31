/** Files by their bytes: how long one is, in words, that it is too long, the start of one too long to show, and one as a data URL. */

export const kb = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`;

/** A size that may be too small to round to a kilobyte. */
export const size = (bytes: number) => (bytes < 1024 ? `${bytes} B` : kb(bytes));

/** What is said of a file over what may be sent. */
export const tooLarge = (file: File, most: number) =>
  `${file.name} is ${Math.ceil(file.size / 1024)} kB — the limit is ${Math.floor(most / 1024)} kB`;

/** Plain ASCII, the usual case, is one byte a character; only other text needs encoding. */
export const byteLength = (text: string) => (/^[\x00-\x7f]*$/.test(text) ? text.length : new TextEncoder().encode(text).length);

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

/** A picture as a data URL: sent as text, and shown before it is kept. */
export function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}
