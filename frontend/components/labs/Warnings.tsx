"use client";

import { IconButton, Popover, Spot } from "../ui";
import { firstLine } from "@/lib/firstline";
import type { Stored, Warning } from "@/lib/projects";

/**
 * Everything that stands between the project and publishing, in one list
 * behind one mark on the project's bar, which is there only while there is
 * something in it. The mark says how many there are from every section, and a
 * line opens the place it is put right in.
 */
export function Warnings({ project, list, open, onOpen, onPick }: {
  project: Stored;
  list: Warning[];
  open: boolean;
  onOpen: (open: boolean) => void;
  onPick: (section: string, test?: string) => void;
}) {
  if (!list.length) return null;
  const said = `${list.length} ${list.length === 1 ? "warning" : "warnings"}`;
  return (
    <Spot name="warnings">
      <Popover
        arrow
        align="end"
        width={420}
        open={open}
        onOpen={onOpen}
        trigger={({ open, toggle }) => (
          <IconButton icon="warning" label={said} count={list.length} expanded={open} onClick={toggle} />
        )}
      >
        {(close) => (
          <section className="warn" aria-label="Warnings">
            <h2 className="mono">{said}</h2>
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
          </section>
        )}
      </Popover>
    </Spot>
  );
}
