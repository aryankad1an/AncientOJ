"use client";

import { BarButton, Spot, StatusAction, StatusBar, TextButton, type Why } from "../ui";
import { cannotRun, startBuild, useBuild, type Project } from "@/lib/projects";
import { usePhone } from "@/lib/media";
import { useUrlState } from "@/lib/urlstate";
import { buildStep, cameOf } from "./BuildNote";

/** The run of every test, for the keys of a program's editor: why it cannot be started now, and the start, where it can. */
export function useRunAll(project: Project) {
  const { running } = useBuild(project.id);
  const refused = cannotRun(project, running);
  const run = () => {
    if (!refused) void startBuild(project.id);
  };
  return { refused, run };
}

/** Runs every test, from the bar of the section its program is written in. A phone has `RunBar` for it. */
export function RunAll({ id, disabled, title, at = false }: {
  id: string;
  /** or why they cannot be run now */
  disabled: Why;
  title: string;
  /** the place's name, where a tip is about it */
  at?: string | false;
}) {
  const { running } = useBuild(id);
  if (usePhone()) return null;
  return (
    <Spot name={at}>
      <BarButton on onClick={() => void startBuild(id)} busy={running} disabled={disabled} title={title}>
        run all tests
      </BarButton>
    </Spot>
  );
}

/**
 * On a phone, the same at the foot of the window, as the tests have it: what
 * came of the last run for this section's program, and the run of them all.
 * Over the code the two took as much room as ten lines of it.
 */
export function RunBar({ id, of, disabled, at = false }: {
  id: string;
  of: "valid" | "verdict";
  disabled: Why;
  at?: string | false;
}) {
  const { build, running, error } = useBuild(id);
  const { set } = useUrlState();
  if (!usePhone()) return null;
  const done = !running && !error && build.state === "done";
  const said = done ? cameOf(build, of) : null;
  return (
    <StatusBar
      label="All the tests"
      says={
        running ? buildStep(build)
          : said ? <span className="bld" data-ok={said.ok}>{said.short}</span>
          : error || build.state === "failed" ? "the run stopped"
          : "not run yet"
      }
      end={
        <Spot name={at}>
          <StatusAction onClick={() => void startBuild(id)} disabled={disabled} busy={running}>run all</StatusAction>
        </Spot>
      }
    >
      {done && <TextButton onClick={() => set({ tab: "tests" })}>tests →</TextButton>}
    </StatusBar>
  );
}
