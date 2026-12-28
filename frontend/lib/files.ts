/** The pictures a project carries. Reading and validating live here, not in the upload surface. */
"use client";

import labsJson from "@/data/labs.json";
import { kb } from "./bytes";
import { LARGEST, shrink, type Fit } from "./shrink";
import type { Upload } from "./projects/api";

export type ProjectFile = {
  id: string;
  /** what a statement writes to place it, unique within the project */
  name: string;
  type: string;
  bytes: number;
  /** intrinsic size, so the page can hold the space before it decodes */
  w: number;
  h: number;
  added: string;
  /** where the picture is served */
  url: string;
};

export const FILES = (labsJson as { files: { maxFiles: number; maxBytes: number; totalBytes: number; types: string[]; accept: string[] } }).files;

/** What a statement's picture is made to fit: twice as wide as the column it is read in, and quick to load. */
const FIT: Fit = { aim: 200_000, side: 1600 };

/** The picture as a data URL: sent as text, and shown before it is kept. */
function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ""));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** What the browser makes of the picture, once it has decoded it. */
function measure(data: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 0, h: img.naturalHeight || 0 });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = data;
  });
}

/** A name is a reference, so two files may never answer to the same one. */
function freeName(wanted: string, taken: string[]): string {
  // a statement writes the name inside brackets, so it carries none of its own
  const clean =
    wanted.trim().replace(/[\s()[\]{}\\/]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() ||
    "image.png";
  if (!taken.includes(clean)) return clean;
  const dot = clean.lastIndexOf(".");
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  for (let n = 2; ; n++) {
    const next = `${stem}-${n}${ext}`;
    if (!taken.includes(next)) return next;
  }
}

type Read =
  | {
      file: Upload;
      /** what making it smaller came to, where that was done */
      saved?: string;
    }
  | { error: string };

/** One picture off disk, made smaller if it is a large one. Everything refusable is refused here. */
export async function readImage(picked: File, taken: string[], room: number): Promise<Read> {
  if (!FILES.types.includes(picked.type))
    return { error: `${picked.name} is ${picked.type || "not a picture"} — ${FILES.accept.join(", ")} are the kinds a statement can hold` };
  if (picked.size > LARGEST)
    return { error: `${picked.name} is ${kb(picked.size)}, over the ${kb(LARGEST)} that can be made smaller here` };
  const file = await shrink(picked, FIT);
  if (file.size > FILES.maxBytes)
    return { error: `${file.name} is ${kb(file.size)}, over the ${kb(FILES.maxBytes)} a single picture may be` };
  if (file.size > room)
    return { error: `${file.name} is ${kb(file.size)} and only ${kb(room)} is left in this project — remove a picture first` };

  try {
    const data = await readDataUrl(file);
    const { w, h } = await measure(data);
    return {
      file: { name: freeName(file.name, taken), type: file.type, w, h, data },
      saved: file === picked ? undefined : `${picked.name} compressed from ${kb(picked.size)} to ${kb(file.size)}`,
    };
  } catch {
    return { error: `${file.name} could not be read` };
  }
}
