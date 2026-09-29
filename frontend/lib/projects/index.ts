/** Labs projects: the shape, the browser store, and the rules read off a project. */
export type { DocField, Project, ProjectKind } from "./model";
export {
  attachFile,
  createProject,
  detachFile,
  duplicateProject,
  findProject,
  patchProject,
  removeProject,
  useProjects,
} from "./store";
export * from "./rules";
