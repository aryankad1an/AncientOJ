"use client";

import { useMemo, useState } from "react";
import type { Piece } from "../../ProblemStatement";
import { Block, MarkdownEditor, SectionBar, Segmented, TextButton, toast } from "../../ui";
import {
  attachPictures,
  figureRef,
  patchProject,
  resolver,
  wordsOf,
  type DocField,
  type Project,
} from "@/lib/projects";
import { counted } from "@/lib/counted";
import { cx } from "@/lib/cx";
import { ownKey } from "@/lib/drafts";
import { FILES } from "@/lib/files";
import { LAB_LIMITS } from "@/lib/labs";
import { roomIn } from "@/lib/limits";
import { usePhone } from "@/lib/media";

/** The four pieces, each written as a blog entry is: Markdown, with maths between `$` signs. */
const PIECES: { field: DocField; label: string; short?: string; hint?: string; placeholder: string; long?: boolean }[] = [
  {
    field: "statement",
    label: "Statement",
    placeholder: "A histogram is a row of rectangles on one baseline. Find the largest rectangle inside it.",
    long: true,
  },
  {
    field: "input",
    label: "Input format",
    short: "Input",
    placeholder: "The first line contains $n$ ($1 \\le n \\le 10^5$).",
  },
  {
    field: "output",
    label: "Output format",
    short: "Output",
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

/**
 * The problem in words. How big each number can be is said in the input format.
 * The four pieces are one page to scroll, with links to each; a phone shows one
 * at a time, and keeps the others, with their undo, out of sight.
 */
export function StatementTab({ project, piece = "statement" }: {
  project: Project;
  /** the one it was opened for */
  piece?: Piece;
}) {
  const phone = usePhone();
  const [open, setOpen] = useState(piece);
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

  return (
    <>
      <SectionBar label="Statement" meta={counted(wordsOf(project), "word")} />

      {phone ? (
        <div className="lab-jumps" role="group" aria-label="Statement fields">
          <Segmented
            options={PIECES.map((p) => p.field)}
            value={open}
            onChange={setOpen}
            spots={{ input: "statement-pieces" }}
            label={(field) => {
              const { label, short } = PIECES.find((p) => p.field === field)!;
              return <>{short ?? label}{doc[field].trim() && <span className="lab-jumps__ok"> ✓</span>}</>;
            }}
          />
        </div>
      ) : (
        <nav className="lab-jumps" aria-label="Statement fields">
          {PIECES.map(({ field, label }) => (
            <TextButton key={field} onClick={() => focusPiece(field)}>
              {label}
              {doc[field].trim() ? " ✓" : ""}
            </TextButton>
          ))}
        </nav>
      )}
      <Block>
        <div className="mdws">
          {PIECES.map((p) => {
            const room = roomIn(doc[p.field], LAB_LIMITS.prose);
            return (
              <section id={`doc-${p.field}`} key={p.field} className="mdw" aria-label={p.label} hidden={phone && p.field !== open}>
                <header className="mdw__head">
                  <span className="mono mdw__name">{p.label}</span>
                  {p.hint && <span className="mono dim plain">{p.hint}</span>}
                  {room.note && <span className={cx("mono plain mdw__room", room.over ? "acc" : "dim")}>{room.note}</span>}
                </header>
                <MarkdownEditor
                  label={p.label}
                  variant={p.long ? "entry" : "comment"}
                  value={doc[p.field]}
                  onChange={(v) => set({ [p.field]: v })}
                  placeholder={p.placeholder}
                  name={ownKey(`labs:text:${project.id}:${p.field}`)}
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
