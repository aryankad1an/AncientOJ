"use client";

import { BarButton, Block, DefList, Loading, SectionBar, TextButton } from "../../ui";
import { PublishButton } from "../PublishButton";
import { counted } from "../Findings";
import { TABS, checkerLabel } from "@/lib/labs";
import { foundIn, toChecker, useBuild, type Checks, type Level, type Publishing, type Stored } from "@/lib/projects";

/**
 * Which sections are ready, what publishing will do, and the button that does
 * it. What is wrong with the others is said in one place, the errors and the
 * warnings on the project's bar. A problem is shown at once, marked unreviewed until an
 * operator approves it.
 */
export function ChecksTab({
  project,
  checks,
  publishing,
  behind,
  onPublish,
  onList,
}: {
  project: Stored;
  checks: Checks;
  publishing: Publishing;
  /** there are edits the public page does not have */
  behind: boolean;
  onPublish: () => void;
  /** opens the list of the errors, or of the warnings */
  onList: (level: Level) => void;
}) {
  const { tests: builds, running } = useBuild(project.id);
  const { blocking } = publishing;
  const { report, fresh, failed, retry } = checks;
  const { published } = project;
  const live = !!published && !published.withdrawn;
  const current = live && !behind;

  const found = foundIn(report, project.tests, builds);
  /** how many of each kind there are, of a section or of them all, where there are any */
  const tally = (section?: string) =>
    (["error", "warning"] as const).flatMap((level) => {
      const n = found.filter((f) => f.level === level && (!section || f.section === section)).length;
      return n ? [{ level, said: counted(n, level) }] : [];
    });
  const left = found.some((f) => f.level === "error");
  const samples = project.tests.filter((t) => t.sample).length;

  return (
    <>
      <SectionBar
        label="Checks"
        meta={
          running
            ? "running tests…"
            : !report
              ? undefined
              : !fresh
                ? "checking…"
                : tally().map((t) => t.said).join(" · ") || "all passed"
        }
        actions={
          project.role === "owner" && (
            <PublishButton published={published} publishing={publishing} behind={behind} onPublish={onPublish} />
          )
        }
      />

      {!report ? (
        failed ? (
          <div className="strip">
            <span className="mono acc">The project could not be checked.</span>
            <BarButton onClick={retry}>try again</BarButton>
          </div>
        ) : (
          <Loading label="Checking the project" />
        )
      ) : (
        <>
          {!blocking && (
            <Block>
              <div className="chk__out">
                <p>
                  {current
                    ? "The public page is up to date."
                    : project.role === "viewer"
                      ? "Its writers have edits that are not public yet."
                    : !live
                      ? "The problem is public at once, marked unreviewed until an operator approves it."
                      : published.approved
                        ? "Your edits replace the public version at once, and the problem goes back to unreviewed."
                        : "Your edits replace the public version at once."}
                  {left && project.role !== "viewer" && " Tests that have changed are run first."}
                </p>
                <DefList
                  termWidth={96}
                  rows={[
                    ["code", published?.code ?? "the next free code"],
                    ["title", project.meta.title],
                    ["tests", `${project.tests.length}, ${samples} shown as samples`],
                    ["checker", checkerLabel(toChecker(project))],
                    ["limits", `${project.meta.timeMs} ms · ${project.meta.memoryMb} MB`],
                  ]}
                />
              </div>
            </Block>
          )}
          <ul className="chk">
            {TABS.map((t, i) => {
              const of = tally(t.id);
              return (
                <li key={t.id} className="chk__row" data-bad={of[0]?.level === "error" || undefined} data-optional={of[0]?.level === "warning" || undefined}>
                  <span className="mono chk__name">
                    <span className="chk__n">{String(i + 1).padStart(2, "0")}</span>
                    {t.label}
                  </span>
                  {of.length === 0 ? (
                    <span className="mono plain chk__ok" data-ready>
                      <span aria-hidden>✓ </span>ready
                    </span>
                  ) : (
                    <span className="chk__ok">
                      {of.map(({ level, said }) => (
                        <TextButton key={level} onClick={() => onList(level)}>{said}<span className="sr-only"> in {t.label}</span></TextButton>
                      ))}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
