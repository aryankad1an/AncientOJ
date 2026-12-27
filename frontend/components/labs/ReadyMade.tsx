"use client";

import { useState } from "react";
import { Confirm, MenuPanel, Popover, TextButton, useReadOnly, type MenuOption } from "../ui";
import { LIBRARY, isWritten, readyCode, readyOf, type Ready, type ReadyKind } from "@/lib/labs";
import { spans } from "@/lib/markdown";

/** The first sentence of what it does: a menu has no room for the rest, and the help has it. */
const brief = (r: Ready) => spans(r.line.split(/(?<=\.) /)[0]).map((s) => s.t).join("");

/**
 * The ready-made programs, behind a word in the editor's row. One is put in at
 * once where nothing would be lost; over code the setter wrote, it asks first.
 */
export function ReadyMade({ kind, lang, code, onPick }: {
  kind: ReadyKind;
  lang: string;
  code: string;
  onPick: (code: string) => void;
}) {
  const locked = useReadOnly();
  const [open, setOpen] = useState(false);
  /** the one picked over code of the setter's own, until they say yes */
  const [asked, setAsked] = useState<Ready | null>(null);
  const show = (next: boolean) => {
    setAsked(null);
    setOpen(next);
  };
  const put = (r: Ready) => {
    onPick(readyCode(kind, r, lang));
    show(false);
  };
  const options: MenuOption[] = LIBRARY[kind].map((r) => ({ value: r.id, label: r.title, desc: brief(r), also: r.also }));

  return (
    <Popover
      width={400}
      align="end"
      open={open}
      onOpen={show}
      trigger={({ open, toggle }) => (
        <TextButton disabled={locked} expanded={open} onClick={toggle}>ready-made</TextButton>
      )}
    >
      {() =>
        asked ? (
          <Confirm
            question="Replace your code?"
            detail={`“${asked.title}” takes the place of what is written here.`}
            confirm="replace"
            onKeep={() => show(false)}
            onConfirm={() => put(asked)}
          />
        ) : (
          <MenuPanel
            value={readyOf(kind, lang, code)?.id ?? ""}
            options={options}
            searchable
            searchLabel={kind === "checker" ? "find a checker" : "find a script"}
            onChoose={(id) => {
              const ready = LIBRARY[kind].find((r) => r.id === id)!;
              if (isWritten(kind, lang, code)) setAsked(ready);
              else put(ready);
            }}
          />
        )
      }
    </Popover>
  );
}
