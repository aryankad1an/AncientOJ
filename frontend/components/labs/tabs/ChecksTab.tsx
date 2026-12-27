"use client";

import { BarButton, Block, DefList, Loading, SectionBar, TextButton } from "../../ui";
import { UNCHANGED } from "../PublishState";
import { TABS, checkerLabel } from "@/lib/labs";
import { toChecker, useBuild, warningsOf, type Checks, type Publishing, type Stored } from "@/lib/projects";

/**
 * Which sections are ready, what publishing will do, and the button that does
 * it. What is wrong with the others is said in one place, the warnings on the
 * project's bar. A problem is shown at once, marked unreviewed until an
 * operator approves it.
 */
export function ChecksTab({
  project,
  checks,
  publishing,
  behind,
  onPublish,
  onWarnings,
}: {
  project: Stored;
  checks: Checks;
  publishing: Publishing;
  /** there are edits the public page does not have */
  behind: boolean;
  onPublish: () => void;
  /** opens the list of what is left to fix */
  onWarnings: () => void;
}) {
  const { running } = useBuild(project.id);
  const { busy, blocking } = publishing;
  const { report, fresh, failed, retry } = checks;
  const { published } = project;
  const live = !!published && !published.withdrawn;
  const current = live && !behind;

  const warnings = warningsOf(report);
  const left = warnings.length;
  const counted = (n: number) => `${n} ${n === 1 ? "warning" : "warnings"}`;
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
                : left
                  ? counted(left)
                  : "all passed"
        }
        actions={
          project.role === "owner" && (
            <BarButton
              on={!current}
              onClick={onPublish}
              disabled={busy ? "it is being published" : current ? UNCHANGED : blocking > 0 && "fix the warnings first"}
            >
              {busy ? "publishing…" : live ? "publish edits" : published ? "publish again" : "publish"}
            </BarButton>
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
                        ? "Your edits replace the public version at once, and the problem goes back to awaiting review."
                        : "Your edits replace the public version at once."}
                  {left > 0 && project.role !== "viewer" && " Tests that have changed are run first."}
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
              const n = warnings.filter((w) => w.section === t.id).length;
              return (
                <li key={t.id} className="chk__row" data-bad={n > 0 || undefined}>
                  <span className="mono chk__name">
                    <span className="chk__n">{String(i + 1).padStart(2, "0")}</span>
                    {t.label}
                  </span>
                  {n === 0 ? (
                    <span className="mono plain chk__ok">
                      <span aria-hidden>✓ </span>ready
                    </span>
                  ) : (
                    <span className="chk__ok">
                      <TextButton onClick={onWarnings}>{counted(n)}<span className="sr-only"> in {t.label}</span></TextButton>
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
