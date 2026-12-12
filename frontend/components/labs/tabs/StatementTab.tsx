// TBD in other phases: Labs. No page uses this yet; it is kept for when the section is built.
"use client";

import { BarLink, Block, SectionBar } from "../../ui";
import { ProseField } from "../ProseField";
import { SectionActions } from "../SectionActions";
import { patchProject, resolver, type DocField, type Project } from "@/lib/projects";
import { words } from "@/lib/markdown";
import { HELP, helpHref } from "@/lib/help";
import { type ProseMode } from "@/lib/prose";

const PLACEHOLDER: Record<ProseMode, Record<string, string>> = {
  markdown: {
    statement:
      "A histogram is a row of rectangles standing on a common baseline.\n\n" +
      "Find the largest rectangle that fits inside it, where $1 \\le n \\le 10^5$.\n\n" +
      "![the third bar decides it](histogram.png)",
    input: "The first line contains $n$.\n\nThe second line contains $h_1 \\ldots h_n$.",
    output: "Print one integer — the largest area.",
    notes: "In the first sample the bars of height 4 and 5 give $2 \\times 4 = 8$.",
  },
  latex: {
    statement:
      "\\section*{Histogram}\n\n" +
      "A histogram is a row of rectangles standing on a common baseline.\n" +
      "Find the largest rectangle that fits inside it, where $1 \\le n \\le 10^5$.\n\n" +
      "\\begin{itemize}\n  \\item every bar has width one\n  \\item heights may repeat\n\\end{itemize}",
    input: "The first line contains $n$.\n\nThe second line contains $h_1 \\ldots h_n$.",
    output: "Print one integer --- the largest area.",
    notes: "In the first sample the bars of height 4 and 5 give $$2 \\times 4 = 8$$",
  },
};

/** The problem in words. Constraints are declared on their own tab, not here. */
export function StatementTab({ project }: { project: Project }) {
  const doc = project.doc;
  const resolve = resolver(project);
  const set = (patch: Partial<Project["doc"]>) =>
    patchProject(project.id, { doc: { ...doc, ...patch } });
  const setMode = (field: DocField, mode: ProseMode) =>
    set({ modes: { ...doc.modes, [field]: mode } });

  const total = words(`${doc.statement} ${doc.input} ${doc.output} ${doc.notes}`);
  const place = (field: DocField) => PLACEHOLDER[doc.modes[field]][field];

  return (
    <>
      <SectionActions>
        {HELP.filter((t) => t.kind === "syntax" && t.group === "setting").map((t) => (
          <BarLink key={t.id} href={helpHref(t.id)}>
            {t.label.toLowerCase()} guide
          </BarLink>
        ))}
      </SectionActions>

      <SectionBar
        label="Statement"
        meta={`${total} ${total === 1 ? "word" : "words"}`}
      />

      <Block>
        <div className="mdws">
          <ProseField
            label="Statement"
            mode={doc.modes.statement}
            onMode={(m) => setMode("statement", m)}
            resolve={resolve}
            value={doc.statement}
            onChange={(v) => set({ statement: v })}
            rows={12}
            placeholder={place("statement")}
          />

          <ProseField
            label="Input format"
            mode={doc.modes.input}
            onMode={(m) => setMode("input", m)}
            resolve={resolve}
            value={doc.input}
            onChange={(v) => set({ input: v })}
            rows={6}
            placeholder={place("input")}
          />

          <ProseField
            label="Output format"
            hint="say so here when several answers are accepted"
            mode={doc.modes.output}
            onMode={(m) => setMode("output", m)}
            resolve={resolve}
            value={doc.output}
            onChange={(v) => set({ output: v })}
            rows={6}
            placeholder={place("output")}
          />

          <ProseField
            label="Notes"
            hint="optional"
            mode={doc.modes.notes}
            onMode={(m) => setMode("notes", m)}
            resolve={resolve}
            value={doc.notes}
            onChange={(v) => set({ notes: v })}
            rows={6}
            placeholder={place("notes")}
          />
        </div>
      </Block>
    </>
  );
}
