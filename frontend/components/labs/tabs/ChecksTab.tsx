"use client";

import { useState } from "react";
import { BarButton, Block, DefList, Loading, SectionBar, toast } from "../../ui";
import { reason } from "@/lib/api";
import { firstLine } from "@/lib/firstline";
import { TABS, checkerLabel } from "@/lib/labs";
import { publish, toChecker, useBuild, type Checks, type Issue, type Stored } from "@/lib/projects";

/**
 * Everything between the project and publishing, section by section, and the
 * button that publishes it. A problem is shown at once, marked unreviewed
 * until an operator approves it.
 */
export function ChecksTab({
  project,
  checks,
  behind,
  onPick,
}: {
  project: Stored;
  checks: Checks;
  /** there are edits the public page does not have */
  behind: boolean;
  /** opens the section an issue names */
  onPick: (section: string, test?: string) => void;
}) {
  const { tests, running } = useBuild(project.id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { report, fresh, failed, retry } = checks;
  const { published } = project;
  const live = !!published && !published.withdrawn;
  const current = live && !behind;

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      toast(`Published as ${await publish(project, tests, project.owner)}`);
    } catch (e) {
      setError(reason(e));
    } finally {
      setBusy(false);
    }
  };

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
            ? "building tests…"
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
              disabled={!report?.ready || !fresh || busy || current}
              title={current ? "nothing has changed since it was published" : undefined}
            >
              {busy ? "publishing…" : live ? "publish edits now" : published ? "publish again now" : "publish now"}
            </BarButton>
          )
        }
      />

      {error && (
        <div className="strip" role="alert">
          <span className="mono acc plain">{error}</span>
        </div>
      )}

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
          {report.ready && (
            <Block>
              <div className="chk__out">
                <p>
                  {current
                    ? "The public page is up to date."
                    : !live
                      ? "The problem is public at once, marked unreviewed until an operator approves it."
                      : published.approved
                        ? "Your edits replace the public version at once, and the problem goes back to awaiting review."
                        : "Your edits replace the public version at once."}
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
                            fix →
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
