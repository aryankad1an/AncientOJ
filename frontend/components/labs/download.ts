import type { Stored } from "@/lib/projects";
import { saveFile } from "@/lib/savefile";

/** Saves the project as it stands on the page to a file, for a setter whose edits have nowhere else to go. */
export const downloadCopy = (project: Stored) =>
  saveFile(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }), `project-${project.id}.json`);
