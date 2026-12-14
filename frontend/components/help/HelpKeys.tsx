"use client";

import { Keys, RichLine } from "../ui";
import { ToolIcon } from "../ui/EditorIcons";
import { spans } from "@/lib/markdown";
import { TOOL_GROUPS } from "@/lib/mdedit";

/** Keys, and what each does where the caret is. */
export function KeyTable({ rows }: { rows: { keys: string[]; does: string }[] }) {
  return (
    <div className="rt__tw hlp__tbl">
      <table className="rt__t">
        <thead>
          <tr>
            <th scope="col">keys</th>
            <th scope="col">what it does</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.keys.join("+")}>
              <td className="hlp__keys">
                <Keys keys={r.keys} />
              </td>
              <td>
                <RichLine spans={spans(r.does)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The editor's toolbar, read out: each tool as it is drawn, its keys, and what it writes. */
export function ToolTable() {
  return (
    <div className="rt__tw hlp__tbl">
      <table className="rt__t">
        <thead>
          <tr>
            <th scope="col">tool</th>
            <th scope="col">keys</th>
            <th scope="col">writes</th>
          </tr>
        </thead>
        {TOOL_GROUPS.map((group, g) => (
          <tbody key={g} className="hlp__tgrp">
            {group.map((t) => (
              <tr key={t.tool}>
                <th scope="row" className="hlp__tool">
                  <span className="hlp__icon">
                    <ToolIcon tool={t.tool} />
                  </span>
                  {t.label}
                </th>
                <td className="hlp__keys">{t.key ? <Keys keys={["mod", t.key]} /> : <span className="dim">—</span>}</td>
                <td>
                  <code className="code-in">{t.writes}</code>
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
