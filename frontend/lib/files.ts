// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
/** The pictures a project carries. Reading and validating live here, not in the upload surface. */
"use client";

import labsJson from "@/data/labs.json";
import { today } from "./content";
import { newId } from "./labs";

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
  /** the picture itself, as a data URL */
  data: string;
};

export const FILES = (labsJson as { files: { maxBytes: number; totalBytes: number; types: string[]; accept: string[] } }).files;

export const kb = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`;

/** Storage holds text, so a picture is kept as a data URL. */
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
  const clean = wanted.trim().replace(/\s+/g, "-").toLowerCase() || "image.png";
  if (!taken.includes(clean)) return clean;
  const dot = clean.lastIndexOf(".");
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  for (let n = 2; ; n++) {
    const next = `${stem}-${n}${ext}`;
    if (!taken.includes(next)) return next;
  }
}

type Read = { file: ProjectFile } | { error: string };

/** One picture off disk. Everything refusable is refused here. */
export async function readImage(file: File, taken: string[], room: number): Promise<Read> {
  if (!FILES.types.includes(file.type))
    return { error: `${file.name} is ${file.type || "not a picture"} — ${FILES.accept.join(", ")} are the kinds a statement can hold` };
  if (file.size > FILES.maxBytes)
    return { error: `${file.name} is ${kb(file.size)}, over the ${kb(FILES.maxBytes)} a single picture may be` };
  if (file.size > room)
    return { error: `${file.name} is ${kb(file.size)} and only ${kb(room)} is left in this project — remove a picture first` };

  try {
    const data = await readDataUrl(file);
    const { w, h } = await measure(data);
    return {
      file: {
        id: `f${newId()}`,
        name: freeName(file.name, taken),
        type: file.type,
        bytes: file.size,
        w,
        h,
        added: today(),
        data,
      },
    };
  } catch {
    return { error: `${file.name} could not be read` };
  }
}
