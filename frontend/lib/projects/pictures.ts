/** Pictures on their way into a project, from the Files section or the statement. */
"use client";

import { FILES, readImage } from "../files";
import type { Project } from "./model";
import { fileRoom } from "./rules";
import { attachFile } from "./store";

/** How the statement places a picture. */
export const figureRef = (name: string) => `![](${name})`;

/**
 * Keeps each picture with the project, in turn, and stops at the first that
 * cannot be. Answers the names of those kept, which is how a statement places
 * them, what was made smaller on the way, and why it stopped.
 */
export async function attachPictures(
  project: Project,
  picked: File[],
): Promise<{ names: string[]; saved: string[]; error?: string }> {
  const taken = project.files.map((f) => f.name);
  const names: string[] = [];
  const saved: string[] = [];
  /* the project in hand does not have the pictures this call adds yet */
  let room = fileRoom(project).left;
  for (const file of picked) {
    if (taken.length + names.length >= FILES.maxFiles)
      return { names, saved, error: `a project keeps ${FILES.maxFiles} pictures at most: remove one first` };
    const read = await readImage(file, [...taken, ...names], room);
    if ("error" in read) return { names, saved, error: read.error };
    const kept = await attachFile(project.id, read.file);
    if ("error" in kept) return { names, saved, error: kept.error };
    // a co-author's upload may have taken the name first
    names.push(kept.name);
    if (read.saved) saved.push(read.saved);
    room -= kept.bytes;
  }
  return { names, saved };
}
