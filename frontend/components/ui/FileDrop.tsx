"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/** What should happen once the file is read. */
export type Intent = "load" | "submit";

export type LoadedFile = { name: string; text: string; intent: Intent };

const hasFiles = (dt: DataTransfer | null) =>
  dt ? Array.from(dt.types).includes("Files") : false;

/** `File.text()` is recent; FileReader is not, and every browser has it. */
function readText(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ""));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

/**
 * Reading a source file off disk, by button or by drop. Text only. With
 * `global`, a file dragged anywhere over the window raises the veil.
 */
export function useFileSource({
  onLoad,
  maxBytes,
  accept,
  global = false,
}: {
  onLoad: (file: LoadedFile) => void;
  maxBytes: number;
  /** extensions for the picker's filter, e.g. [".cpp", ".py"] */
  accept: string[];
  global?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const wanted = useRef<Intent>("load");
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const depth = useRef(0);

  const take = useCallback(
    async (file: File, intent: Intent) => {
      // a zone stops the drop from reaching the window handler, so lowering the
      // veil belongs here — the one path every file arrives through
      depth.current = 0;
      setDragging(false);
      setError(null);
      if (file.size > maxBytes) {
        setError(
          `${file.name} is ${Math.ceil(file.size / 1024)} kB — the limit is ${Math.floor(maxBytes / 1024)} kB`,
        );
        return;
      }
      try {
        const text = await readText(file);
        if (text.includes("\u0000")) {
          setError(`${file.name} is not a text file`);
          return;
        }
        onLoad({ name: file.name, text, intent });
      } catch {
        setError(`${file.name} could not be read`);
      }
    },
    [maxBytes, onLoad],
  );

  const pick = useCallback((intent: Intent = "load") => {
    wanted.current = intent;
    input.current?.click();
  }, []);

  useEffect(() => {
    if (!global) return;

    const enter = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      depth.current += 1;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      // without this the browser refuses the drop and navigates to the file
      if (hasFiles(e.dataTransfer)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      depth.current -= 1;
      if (depth.current <= 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      // a miss should close the veil, not open the file in a new tab
      e.preventDefault();
      depth.current = 0;
      setDragging(false);
    };

    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [global]);

  return {
    dragging,
    error,
    pick,
    take,
    /** render this once, anywhere; it is invisible */
    inputProps: {
      ref: input,
      type: "file" as const,
      accept: accept.join(","),
      hidden: true,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (f) take(f, wanted.current);
        wanted.current = "load";
        e.target.value = ""; // so the same file can be chosen twice running
      },
    },
  };
}

/** The veil raised while a file is over the window. Holds one zone per intent. */
export function DropZones({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return null;
  return <div className="drop">{children}</div>;
}

/** One half of the veil. Owns its hover state: `:hover` is not dependable mid-drag. */
export function DropZone({
  label,
  hint,
  tone,
  onFile,
}: {
  label: string;
  hint?: string;
  /** "go" is the committing half, and wears the accent */
  tone?: "go";
  onFile: (file: File) => void;
}) {
  const [hot, setHot] = useState(false);

  return (
    <div
      className="drop__z"
      data-tone={tone}
      data-hot={hot || undefined}
      onDragEnter={() => setHot(true)}
      onDragLeave={() => setHot(false)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setHot(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
    >
      <span className="mono drop__l">{label}</span>
      {hint && <span className="mono dim drop__h">{hint}</span>}
    </div>
  );
}
