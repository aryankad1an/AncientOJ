"use client";

import { BarButton, IconButton, Popover, Spot } from "../ui";
import { firstLine } from "@/lib/firstline";
import { warningsOf, type Checks, type Stored } from "@/lib/projects";

/**
 * Everything that stands between the project and publishing, in one list
 * behind one mark on the project's bar. The mark says how many there are from
 * every section, and a line opens the place it is put right in.
 */
export function Warnings({ project, checks, open, onOpen, onPick }: {
  project: Stored;
  checks: Checks;
  open: boolean;
  onOpen: (open: boolean) => void;
  onPick: (section: string, test?: string) => void;
}) {
  const { report, failed, retry } = checks;
  const list = warningsOf(report);
  const said = `${list.length} ${list.length === 1 ? "warning" : "warnings"}`;
  return (
    <Spot name={!!list.length && "warnings"}>
      <Popover
        arrow
        align="end"
        width={420}
        open={open}
        onOpen={onOpen}
        trigger={({ open, toggle }) => (
          <IconButton
            icon="warning"
            label={list.length ? said : report ? "No warnings" : "Warnings"}
            count={list.length}
            expanded={open}
            onClick={toggle}
          />
        )}
      >
        {(close) => (
          <section className="warn" aria-label="Warnings">
            <h2 className="mono">{list.length ? said : "Warnings"}</h2>
            {list.length > 0 ? (
              <ul>
                {list.map((w) => (
                  <li key={`${w.section} ${w.where} ${w.text}`}>
                    <button
                      type="button"
                      className="chk__go"
                      onClick={() => {
                        close();
                        onPick(w.section, w.test === undefined ? undefined : project.tests[w.test]?.id);
                      }}
                    >
                      <span>
                        <span className="mono plain chk__where">{w.where}</span>
                        {firstLine(w.text)}
                      </span>
                      <span className="mono plain chk__fix" aria-hidden>
                        {project.role === "viewer" ? "open →" : "fix →"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : failed ? (
              <>
                <p>The project could not be checked.</p>
                <BarButton onClick={retry}>try again</BarButton>
              </>
            ) : (
              <p>{report ? "Nothing to put right." : "Checking the project…"}</p>
            )}
          </section>
        )}
      </Popover>
    </Spot>
  );
}
