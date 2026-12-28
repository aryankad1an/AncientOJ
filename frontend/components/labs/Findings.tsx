"use client";

import { IconButton, Popover, Spot } from "../ui";
import { firstLine } from "@/lib/firstline";
import type { Found, Level, Stored } from "@/lib/projects";

export const counted = (n: number, level: Level) => `${n} ${level}${n === 1 ? "" : "s"}`;

/**
 * What the checks found of one kind, from every section, in one list behind one
 * mark on the project's bar: the errors, which stand between the project and
 * publishing, or the warnings, about what is optional. The mark is there only
 * while there is something in its list, and says how many there are. A line
 * opens the place it is put right in.
 */
export function Findings({ level, project, list, open, onOpen, onPick }: {
  level: Level;
  project: Stored;
  /** those of this kind alone */
  list: Found[];
  open: boolean;
  onOpen: (open: boolean) => void;
  onPick: (section: string, test?: string) => void;
}) {
  if (!list.length) return null;
  const said = counted(list.length, level);
  const optional = level === "warning";
  return (
    <Spot name={optional ? "warnings" : "errors"}>
      <Popover
        arrow
        align="end"
        width={420}
        open={open}
        onOpen={onOpen}
        trigger={({ open, toggle }) => (
          <IconButton icon={level} quiet={optional} label={said} count={list.length} expanded={open} onClick={toggle} />
        )}
      >
        {(close) => (
          <section className="warn" aria-label={optional ? "Warnings" : "Errors"}>
            <h2 className="mono">{said}{optional && <span className="dim plain"> · optional, you can publish without</span>}</h2>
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
                      {optional || project.role === "viewer" ? "open →" : "fix →"}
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
