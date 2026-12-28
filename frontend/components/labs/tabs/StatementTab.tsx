"use client";

import { useMemo } from "react";
import type { Piece } from "../../ProblemStatement";
import { Block, MarkdownEditor, SectionBar, TextButton, toast } from "../../ui";
import {
  attachPictures,
  figureRef,
  patchProject,
  resolver,
  type DocField,
  type Project,
} from "@/lib/projects";
import { cx } from "@/lib/cx";
import { FILES } from "@/lib/files";
import { LAB_LIMITS } from "@/lib/labs";
import { roomIn } from "@/lib/limits";
import { words } from "@/lib/markdown";

/** The four pieces, each written as a blog entry is: Markdown, with maths between `$` signs. */
const PIECES: { field: DocField; label: string; hint?: string; placeholder: string; long?: boolean }[] = [
  {
    field: "statement",
    label: "Statement",
    placeholder: "A histogram is a row of rectangles on one baseline. Find the largest rectangle inside it.",
    long: true,
  },
  {
    field: "input",
    label: "Input format",
    placeholder: "The first line contains $n$ ($1 \\le n \\le 10^5$).",
  },
  {
    field: "output",
    label: "Output format",
    hint: "Describe any alternative answers here.",
    placeholder: "Print one integer — the largest area.",
  },
  {
    field: "notes",
    label: "Notes",
    hint: "optional",
    placeholder: "In the first sample the bars of height 4 and 5 give $2 \\times 4 = 8$.",
  },
];

export function focusPiece(piece: Piece) {
  const section = document.getElementById(`doc-${piece}`);
  section?.scrollIntoView({ block: "start" });
  const box = section?.querySelector<HTMLElement>("[role=textbox]");
  box?.focus({ preventScroll: true });
}

/** The problem in words. How big each number can be is said in the input format. */
export function StatementTab({ project }: { project: Project }) {
  const doc = project.doc;
  const files = project.files;
  // kept while the pictures are, so a keystroke does not draw every block again
  const resolve = useMemo(() => resolver({ files }), [files]);
  const set = (patch: Partial<Project["doc"]>) => patchProject(project.id, { doc: { ...doc, ...patch } });

  const pictures = {
    accept: FILES.accept.join(","),
    add: async (picked: File[]) => {
      const { names, saved, error } = await attachPictures(project, picked);
      if (saved.length) toast(saved.join(", "));
      return { refs: names.map(figureRef), error };
    },
  };

  const total = words(`${doc.statement} ${doc.input} ${doc.output} ${doc.notes}`);

  return (
    <>
      <SectionBar label="Statement" meta={`${total} ${total === 1 ? "word" : "words"}`} />

      <nav className="lab-jumps" aria-label="Statement fields">
        {PIECES.map(({ field, label }) => (
          <TextButton key={field} onClick={() => focusPiece(field)}>
            {label}
            {doc[field].trim() ? " ✓" : ""}
          </TextButton>
        ))}
      </nav>
      <Block>
        <div className="mdws">
          {PIECES.map((p) => {
            const room = roomIn(doc[p.field], LAB_LIMITS.prose);
            return (
            <section id={`doc-${p.field}`} key={p.field} className="mdw" aria-label={p.label}>
              <header className="mdw__head">
                <span className="mono">{p.label}</span>
                {p.hint && <span className="mono dim plain mdw__hint">{p.hint}</span>}
                {room.note && <span className={cx("mono plain mdw__room", room.over ? "acc" : "dim")}>{room.note}</span>}
              </header>
              <MarkdownEditor
                label={p.label}
                variant={p.long ? "entry" : "comment"}
                value={doc[p.field]}
                onChange={(v) => set({ [p.field]: v })}
                placeholder={p.placeholder}
                resolve={resolve}
                pictures={pictures}
              />
            </section>
            );
          })}
        </div>
      </Block>
    </>
  );
}
