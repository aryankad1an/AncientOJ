"use client";

import { useState } from "react";
import { BarButton, ConfirmButton, SectionBar, TextButton, useFilePicker } from "../../ui";
import { attachFile, detachFile, fileRoom, fileUsed, missingFiles, type Project } from "@/lib/projects";
import { useUrlState } from "@/lib/urlstate";
import { FILES, kb, readImage, type ProjectFile } from "@/lib/files";

/** How the statement places a picture. */
const figureRef = (name: string) => `![](${name})`;

/** The pictures a project carries. A statement places one by name. */
export function FilesTab({ project }: { project: Project }) {
  const { set } = useUrlState();
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [hot, setHot] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const { used, of } = fileRoom(project);
  const missing = missingFiles(project);

  const take = async (list: ArrayLike<File> | null) => {
    setHot(false);
    if (!list || list.length === 0 || uploading) return;
    setUploading(true);
    try {
      await upload(Array.from(list));
    } finally {
      setUploading(false);
    }
  };

  const upload = async (list: File[]) => {
    setError(null);
    /* the project in hand does not have the pictures this drop adds yet */
    let room = fileRoom(project).left;
    const names = project.files.map((f) => f.name);
    for (const picked of list) {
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
    const text = figureRef(name);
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
            The statement places {missing.join(", ")}, which {missing.length === 1 ? "is" : "are"} not here
            yet.
          </span>
        </div>
      )}

      <SectionBar
        label="Files"
        meta={`${used ? kb(used) : "0 kB"} of ${kb(of)}`}
        actions={project.files.length > 0 &&
          <BarButton on onClick={picker.open} disabled={uploading}>
            {uploading ? "uploading…" : "add a picture"}
          </BarButton>
        }
      />

      {copied && project.files.some((f) => f.name === copied) && (
        <div className="strip" role="status">
          <span className="mono plain">Copied the Markdown for {copied}. Paste it into the statement.</span>
          <TextButton onClick={() => set({ tab: "statement" })}>open statement →</TextButton>
        </div>
      )}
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
          <div className="fls__empty">
            <p>Drop pictures here, then place them in the statement by name.</p>
            <BarButton onClick={picker.open} disabled={uploading}>
              {uploading ? "uploading…" : "choose files"}
            </BarButton>
            <p className="mono dim plain">
              {FILES.accept.join(", ")} · up to {kb(FILES.maxBytes)} each
            </p>
          </div>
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
                    <code className="mono plain fls__ref">{figureRef(f.name)}</code>
                    <BarButton onClick={() => void copy(f.name)} title="copy the Markdown that places it">
                      {copied === f.name ? "copied" : "copy"}
                    </BarButton>
                    <ConfirmButton
                      onConfirm={() => void remove(f)}
                      question="Remove this picture?"
                      detail={
                        placed
                          ? `${f.name} is used in the statement. Removing it will leave a missing image.`
                          : f.name
                      }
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
