"use client";

import { useRef } from "react";

/**
 * The browser's file dialog behind a button of the page's own. Render `input`
 * once — it is hidden — and call `open` from any control. The choice is
 * cleared after each pick, so choosing the same file twice running still
 * counts as a choice.
 */
export function useFilePicker({
  accept,
  multiple = false,
  onFiles,
}: {
  /** the dialog's filter: a MIME pattern or extensions, comma separated */
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input
      ref={ref}
      type="file"
      accept={accept}
      multiple={multiple}
      hidden
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = "";
        if (files.length) onFiles(files);
      }}
    />
  );
  return { input, open: () => ref.current?.click() };
}
