-- Who saved a project last, for its other writers to be told. Nobody for one last saved before this.
ALTER TABLE labs.projects ADD COLUMN saved_by bigint;
