"use client";

import { useState } from "react";
import { BarButton, ConfirmButton, SectionBar, useFilePicker } from "../../ui";
import { SectionActions } from "../SectionActions";
import {
  attachFile,
  detachFile,
  fileRoom,
  fileUsed,
  missingFiles,
  type Project,
} from "@/lib/projects";
import { FILES, kb, readImage, type ProjectFile } from "@/lib/files";
import { figureRef } from "@/lib/prose";
import { proseLabel } from "@/lib/labs";

/** The pictures a project carries. A statement places one by name. */
export function FilesTab({ project }: { project: Project }) {
  const [error, setError] = useState<string | null>(null);
  const [hot, setHot] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const { used, of } = fileRoom(project);
  const missing = missingFiles(project);
  /* a picture is placed in the statement, so its reference is written the way
     the statement is */
  const mode = project.doc.modes.statement;

  const take = async (list: ArrayLike<File> | null) => {
    setHot(false);
    if (!list || list.length === 0) return;
    setError(null);
    /* the project in hand does not have the pictures this drop adds yet */
    let room = fileRoom(project).left;
    const names = project.files.map((f) => f.name);
    for (const picked of Array.from(list)) {
      const read = await readImage(picked, names, room);
      if ("error" in read) {
        setError(read.error);
        return;
      }
      const failed = await attachFile(project.id, read.file);
      if (failed) {
        setError(failed);
        return;
      }
      names.push(read.file.name);
      room -= picked.size;
    }
  };

  const picker = useFilePicker({
    accept: FILES.accept.join(","),
    multiple: true,
    onFiles: (files) => void take(files),
  });

  const copy = async (name: string) => {
    const text = figureRef(name, mode);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(name);
    } catch {
      // clipboard refused — show the line instead
      setCopied(null);
      setError(`copy it by hand: ${text}`);
    }
  };

  const remove = async (file: ProjectFile) => {
    const failed = await detachFile(project.id, file.id);
    if (failed) setError(failed);
  };

  return (
    <>
      {error && (
        <div className="strip">
          <span className="mono acc">{error}</span>
          <BarButton onClick={() => setError(null)}>dismiss</BarButton>
        </div>
      )}

      {missing.length > 0 && (
        <div className="strip">
          <span className="mono acc">
            The statement places {missing.join(", ")}, which {missing.length === 1 ? "is" : "are"} not
            here yet.
          </span>
        </div>
      )}

      <SectionActions>
        <BarButton on onClick={picker.open}>
          add a picture
        </BarButton>
      </SectionActions>

      <SectionBar label="Files" meta={`${kb(used)} of ${kb(of)}`} />

      <div
        className="fls"
        data-hot={hot || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setHot(true);
        }}
        onDragLeave={() => setHot(false)}
        onDrop={(e) => {
          e.preventDefault();
          void take(e.dataTransfer.files);
        }}
      >
        {picker.input}

        {project.files.length === 0 ? (
          <p className="mono dim plain fls__empty">
            No pictures yet. Drop one here — {FILES.accept.join(", ")} up to {kb(FILES.maxBytes)}
            each. The statement places one by the name it is filed under.
          </p>
        ) : (
          <ul className="fls__list">
            {project.files.map((f) => {
              const placed = fileUsed(project, f.name);
              return (
                <li key={f.id} className="fls__row">
                  <span className="fls__thumb">
                    {/* served by Labs to the project's writers only: next/image cannot fetch it */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt="" width={f.w || undefined} height={f.h || undefined} />
                  </span>

                  <span className="fls__id">
                    <span className="mono plain fls__name">{f.name}</span>
                    <span className="mono dim plain">
                      {f.w && f.h ? `${f.w}×${f.h} · ` : ""}
                      {kb(f.bytes)} · added {f.added}
                    </span>
                  </span>

                  <span className="mono dim plain fls__use" data-on={placed || undefined}>
                    {placed ? "placed in the statement" : "not placed yet"}
                  </span>

                  <span className="fls__acts">
                    <code className="mono plain fls__ref">{figureRef(f.name, mode)}</code>
                    <BarButton
                      onClick={() => void copy(f.name)}
                      title={`copy the ${proseLabel(mode)} that places it`}
                    >
                      {copied === f.name ? "copied" : "copy"}
                    </BarButton>
                    <ConfirmButton
                      onConfirm={() => void remove(f)}
                      question="Remove this picture?"
                      detail={f.name}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
