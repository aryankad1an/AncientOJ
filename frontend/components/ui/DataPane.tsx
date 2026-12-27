"use client";

import { useMemo } from "react";
import { size, startOf } from "@/lib/bytes";
import { CodePane } from "./CodePane";

/** How much of a file a page shows before it is cut short. */
export const SHOWN = 256;

/**
 * A test's file or what a program printed: one pane for the smallest and the
 * largest. A short file is shown whole. A long one is shown by its first bytes,
 * wrapped so that nothing has to be scrolled to, with a line under it that says
 * how much there is, and the whole of it is a download.
 */
export function DataPane({ label, text, bytes, href, name, limit = SHOWN, empty, inPage, at }: {
  label: string;
  /** the file, or its start where the server cut it */
  text: string;
  /** how long the whole file is, where `text` may be only its start */
  bytes?: number;
  /** where the whole file is served; without it the download is made of `text` */
  href?: string;
  /** what the download is saved as, where there is no `href` to name it */
  name?: string;
  /** the most bytes shown */
  limit?: number;
  empty?: string;
  /** the wheel goes past it until it is clicked into */
  inPage?: boolean;
  /** the place a tip knows its copy button by */
  at?: string;
}) {
  const { shown, held } = useMemo(() => startOf(text, limit), [text, limit]);
  const total = Math.max(bytes ?? 0, held);
  const cut = total > shown.bytes;
  const save = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name ?? `${label.replace(/\s+/g, "-")}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url));
  };
  return (
    <CodePane
      label={label}
      text={shown.text}
      // copying the start of a file as if it were the file would mislead, so that is offered whole or not at all
      copy={held >= total ? text : null}
      download={href ?? (cut && held >= total ? save : undefined)}
      cut={cut ? `truncated · first ${size(shown.bytes)} of ${size(total)}` : undefined}
      empty={empty}
      inPage={inPage}
      at={at}
      numbered
    />
  );
}
