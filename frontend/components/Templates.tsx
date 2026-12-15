"use client";

import { useState } from "react";
import { BarButton, FormRow, Popover, TextButton, TextField } from "./ui";
import { readStored, writeStored } from "@/lib/drafts";
import type { Solution } from "@/lib/solution";

type Template = { name: string; source: string };
type Props = Pick<Solution, "source" | "language" | "dirty"> & { onApply: (source: string) => void };

function readTemplates(key: string): Template[] | null {
  try {
    const data = JSON.parse(readStored(key) ?? "[]");
    return Array.isArray(data) && data.every((t) =>
      typeof t?.name === "string" && typeof t?.source === "string"
    ) ? data : null;
  } catch {
    return null;
  }
}

export function Templates(props: Props) {
  return (
    <Popover
      align="end"
      width={330}
      trigger={({ open, toggle }) => (
        <BarButton expanded={open} onClick={toggle}>templates</BarButton>
      )}
    >
      {(close) => <TemplateList key={props.language.id} {...props} close={close} />}
    </Popover>
  );
}

function TemplateList({ source, language, dirty, onApply, close }: Props & { close: () => void }) {
  const key = `aoj:templates:v1:${language.id}`;
  const starter = { name: "Starter", source: language.template };
  const [entries, setEntries] = useState(() => readTemplates(key));
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ action: "apply" | "delete"; item: Template } | null>(null);

  function persist(next: Template[]) {
    if (!writeStored(key, JSON.stringify(next))) {
      setError("Could not save changes. Check your browser storage.");
      return;
    }
    setEntries(next);
    setName("");
    setError("");
    setPending(null);
  }

  function save() {
    const label = name.trim();
    if (!label || !source.trim()) return;
    const current = readTemplates(key);
    if (!current) return setError("Could not read saved templates.");
    if ([starter, ...current].some(t => t.name.toLowerCase() === label.toLowerCase())) {
      return setError("That name is already in use.");
    }
    persist([...current, { name: label, source }]);
  }

  function apply(item: Template) {
    onApply(item.source);
    close();
  }

  function confirm() {
    if (!pending) return;
    if (pending.action === "apply") return apply(pending.item);
    const current = readTemplates(key);
    if (!current) return setError("Could not read saved templates.");
    persist(current.filter(t => t.name !== pending.item.name || t.source !== pending.item.source));
  }

  return (
    <div className="templates">
      <div className="mono">{language.label} · templates</div>
      {pending ? (
        <>
          <p>{pending.action === "delete"
            ? `Delete “${pending.item.name}” from this browser?`
            : `Replace your code with “${pending.item.name}”?`}</p>
          <div className="bar__slot">
            <BarButton onClick={() => setPending(null)}>cancel</BarButton>
            <BarButton on onClick={confirm}>{pending.action === "delete" ? "delete" : "replace"}</BarButton>
          </div>
        </>
      ) : (
        <>
          <ul>
            {[starter, ...entries ?? []].map(item => (
              <li key={item.name}>
                <button type="button" onClick={() => {
                  if (dirty && source !== item.source) setPending({ action: "apply", item });
                  else apply(item);
                }}>{item.name}</button>
                {item === starter ? <span className="mono dim">built in</span> :
                  <TextButton onClick={() => setPending({ action: "delete", item })}>delete</TextButton>}
              </li>
            ))}
          </ul>
          {entries ? (
            <form onSubmit={(e) => { e.preventDefault(); save(); }}>
              <FormRow label="Template name">
                <TextField value={name} maxLength={60} placeholder="e.g. Graph traversal"
                  onChange={(v) => { setName(v); setError(""); }} />
              </FormRow>
              <BarButton submit on disabled={!name.trim() || !source.trim()}>save</BarButton>
            </form>
          ) : <p role="alert">Could not read saved templates.</p>}
          <p className="res__meta">Save the current code in this browser.</p>
        </>
      )}
      {error && <p role="alert" className="acc">{error}</p>}
    </div>
  );
}
