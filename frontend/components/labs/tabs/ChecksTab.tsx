"use client";

import { BarButton, Block, DefList, Loading, SectionBar } from "../../ui";
import { UNCHANGED } from "../PublishState";
import { firstLine } from "@/lib/firstline";
import { TABS, checkerLabel } from "@/lib/labs";
import { toChecker, useBuild, type Checks, type Issue, type Publishing, type Stored } from "@/lib/projects";

/**
 * Everything between the project and publishing, section by section, and the
 * button that publishes it. A problem is shown at once, marked unreviewed
 * until an operator approves it.
 */
export function ChecksTab({
  project,
  checks,
  publishing,
  behind,
  onPick,
}: {
  project: Stored;
  checks: Checks;
  publishing: Publishing;
  /** there are edits the public page does not have */
  behind: boolean;
  /** opens the section an issue names */
  onPick: (section: string, test?: string) => void;
}) {
  const { running } = useBuild(project.id);
  const { busy, blocking, go } = publishing;
  const { report, fresh, failed, retry } = checks;
  const { published } = project;
  const live = !!published && !published.withdrawn;
  const current = live && !behind;

  const open = (i: Issue) => {
    const match = i.section === "tests" && /^test (\d+)$/.exec(i.where);
    onPick(i.section, match ? project.tests[Number(match[1]) - 1]?.id : undefined);
  };

  const of = (section: string) => report?.issues.filter((i) => i.section === section) ?? [];
  const left = report?.issues.length ?? 0;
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
                  ? `${left} ${left === 1 ? "thing" : "things"} to fix`
                  : "all passed"
        }
        actions={
          project.role === "owner" && (
            <BarButton
              on={!current}
              onClick={() => void go()}
              disabled={busy ? "it is being published" : current ? UNCHANGED : blocking > 0 && "fix what is listed below first"}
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
            {TABS.map((t, n) => {
              const issues = of(t.id);
              return (
                <li key={t.id} className="chk__row" data-bad={issues.length > 0 || undefined}>
                  <span className="mono chk__name">
                    <span className="chk__n">{String(n + 1).padStart(2, "0")}</span>
                    {t.label}
                  </span>
                  {issues.length === 0 ? (
                    <span className="mono plain chk__ok">
                      <span aria-hidden>✓ </span>ready
                    </span>
                  ) : (
                    <span className="chk__issues">
                      {issues.map((i, k) => (
                        <button key={k} type="button" className="chk__go" onClick={() => open(i)}>
                          <span>
                            {i.where.toLowerCase() !== t.label.toLowerCase() && (
                              <span className="mono plain chk__where">{i.where}</span>
                            )}
                            {firstLine(i.text)}
                          </span>
                          <span className="mono plain chk__fix" aria-hidden>
                            {project.role === "viewer" ? "open →" : "fix →"}
                          </span>
                        </button>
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
