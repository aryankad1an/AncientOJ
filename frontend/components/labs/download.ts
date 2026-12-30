import type { Stored } from "@/lib/projects";

/** Saves the project as it stands on the page to a file, for a setter whose edits have nowhere else to go. */
export function downloadCopy(project: Stored) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
  link.download = `project-${project.id}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
