"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { BarButton, Confirm, FormRow, Popover, TextButton, TextField, TextLink } from "./ui";
import { useMe } from "@/lib/session";
import { signInHref } from "@/lib/nav";
import { LIMITS } from "@/lib/limits";
import { MOST_TEMPLATES, useTemplates } from "@/lib/templates";
import type { Solution } from "@/lib/solution";

const MOST = MOST_TEMPLATES.solutions;

type Item = { id?: string; name: string; source: string };
export type TemplateProps = Pick<Solution, "source" | "language" | "dirty"> & { onApply: (source: string) => void };

export function Templates(props: TemplateProps) {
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

export function TemplateList({ source, language, dirty, onApply, close, picking = false }: TemplateProps & {
  close: () => void;
  /** only to start from one: there is no code to keep yet */
  picking?: boolean;
}) {
  const me = useMe();
  const kept = useTemplates("solutions", Boolean(me));
  const starter: Item = { name: "Starter", source: language.template };
  const mine = kept.all?.filter((t) => t.language === language.id) ?? [];
  const full = (kept.all?.length ?? 0) >= MOST;
  const [name, setName] = useState("");
  const [pending, setPending] = useState<{ action: "apply" | "delete"; item: Item } | null>(null);

  async function save() {
    const label = name.trim();
    if (!label || !source.trim() || kept.saving) return;
    if ([starter, ...mine].some((t) => t.name.toLowerCase() === label.toLowerCase())) {
      return kept.setError("That name is already in use.");
    }
    if (await kept.add({ language: language.id, name: label, source })) setName("");
  }

  function apply(item: Item) {
    onApply(item.source);
    close();
  }

  async function confirm() {
    if (!pending) return;
    if (pending.action === "apply") return apply(pending.item);
    if (pending.item.id) await kept.remove(pending.item.id);
    setPending(null);
  }

  return (
    <div className="templates">
      <div className="mono">{language.label} · templates</div>
      {pending ? (
        <Confirm
          question={pending.action === "delete" ? "Delete this template?" : "Replace your code?"}
          detail={pending.action === "delete"
            ? `“${pending.item.name}” goes from your account.`
            : `“${pending.item.name}” takes the place of what is written here.`}
          confirm={pending.action === "delete" ? "delete" : "replace"}
          onConfirm={confirm}
        />
      ) : (
        <>
          <ul>
            {[starter, ...mine].map((item) => (
              <li key={item.id ?? "starter"}>
                <button type="button" onClick={() => {
                  if (dirty && source !== item.source) setPending({ action: "apply", item });
                  else apply(item);
                }}>{item.name}</button>
                {item.id ? !picking && <TextButton onClick={() => setPending({ action: "delete", item })}>delete</TextButton>
                  : <span className="mono dim">built in</span>}
              </li>
            ))}
          </ul>
          {(!picking || !me || !kept.all) && <Keeping me={me} kept={kept.all} saving={kept.saving} full={full} name={name} source={source} onName={(v) => {
            setName(v);
            kept.setError("");
          }} onSave={save} />}
        </>
      )}
      {kept.error && <p role="alert" className="acc">{kept.error}</p>}
    </div>
  );
}

/** How a member saves the code they have, or why they cannot yet. */
function Keeping({ me, kept, saving, full, name, source, onName, onSave }: {
  me: ReturnType<typeof useMe>;
  kept: unknown[] | null;
  saving: boolean;
  full: boolean;
  name: string;
  source: string;
  onName: (v: string) => void;
  onSave: () => void;
}) {
  const here = usePathname();
  if (me === null) {
    return (
      <p className="res__meta">
        <TextLink href={signInHref(here)}>Sign in</TextLink> to keep your own templates.
      </p>
    );
  }
  if (me === undefined || kept === null) return <p className="res__meta">Loading your templates…</p>;
  return (
    <>
      <form onSubmit={(e) => { e.preventDefault(); onSave(); }}>
        <FormRow label="Template name">
          <TextField value={name} maxLength={LIMITS.template.name} placeholder="e.g. Graph traversal" onChange={onName} />
        </FormRow>
        <BarButton submit on busy={saving} disabled={saving ? "it is being saved" : full ? "delete a template to save another"
          : !name.trim() ? "name the template first"
            : !source.trim() && "there is no code to save yet"}>save</BarButton>
      </form>
      <p className="res__meta">
        {full
          ? `All ${MOST} kept. Delete one to save another.`
          : `${kept.length} of ${MOST} kept in your account, across languages.`}
      </p>
    </>
  );
}
