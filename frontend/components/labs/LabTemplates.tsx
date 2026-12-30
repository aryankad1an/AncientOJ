"use client";

import { useState } from "react";
import { BarButton, Confirm, FormRow, IconButton, MenuPanel, Popover, Segmented, TextButton, TextField, useReadOnly, type MenuOption } from "../ui";
import { languageById } from "@/lib/content";
import { LIBRARY, isStarter, isWritten, readyCode, readyOf, type Ready, type ReadyKind } from "@/lib/labs";
import { LIMITS } from "@/lib/limits";
import { spans } from "@/lib/markdown";
import { MOST_TEMPLATES, useTemplates } from "@/lib/templates";

const MOST = MOST_TEMPLATES.labs;

type Program = { lang: string; code: string };
type Props = Program & {
  kind: ReadyKind;
  /** what is written in a language, here or before the last switch from it */
  draft: (lang: string) => string;
  onPick: (next: Program) => void;
};

/**
 * The templates, behind a word in the editor's row: the default ones, and those
 * the setter's account keeps. One is put in at once where nothing would be lost; over
 * code the setter wrote, it asks first.
 */
export function LabTemplates(props: Props) {
  return (
    <Popover
      width={420}
      align="end"
      trigger={({ open, toggle }) => <Word open={open} toggle={toggle} />}
    >
      {(close) => <Panel {...props} close={close} />}
    </Popover>
  );
}

function Word({ open, toggle }: { open: boolean; toggle: () => void }) {
  const locked = useReadOnly();
  return <TextButton accent disabled={locked} expanded={open} onClick={toggle}>templates</TextButton>;
}

/** The first sentence of what it does: a menu has no room for the rest, and the help has it. */
const brief = (r: Ready) => spans(r.line.split(/(?<=\.) /)[0]).map((s) => s.t).join("");

const VIEWS = ["default", "own"] as const;

const FIND: Record<ReadyKind, string> = { generator: "find a script", validator: "find a validator", checker: "find a checker" };

type Asked = { name: string; put: Program } | { name: string; drop: string };

function Panel({ kind, lang, code, draft, onPick, close }: Props & { close: () => void }) {
  const kept = useTemplates("labs", true);
  const own = kept.all ?? [];
  const mine = own.filter((t) => t.kind === kind);
  // whoever has written nothing yet is shown what there is to start from
  const [view, setView] = useState<(typeof VIEWS)[number]>(mine.length && !isStarter(kind, code) ? "own" : "default");
  /** what waits for a yes: one put over the setter's code, or one to delete */
  const [asked, setAsked] = useState<Asked | null>(null);

  const put = (next: Program) => {
    onPick(next);
    close();
  };
  const pick = (name: string, next: Program) => {
    if (isWritten(kind, next.lang, draft(next.lang), own)) setAsked({ name, put: next });
    else put(next);
  };

  if (asked && "put" in asked) {
    return (
      <Confirm
        question="Replace your code?"
        detail={asked.put.lang === lang
          ? `“${asked.name}” takes the place of what is written here.`
          : `“${asked.name}” takes the place of what you wrote in ${languageById(asked.put.lang).label}.`}
        confirm="replace"
        onConfirm={() => put(asked.put)}
      />
    );
  }
  if (asked) {
    return (
      <Confirm
        question="Delete this template?"
        detail={`“${asked.name}” goes from your account. The code in your editors stays.`}
        confirm="delete"
        onConfirm={() => kept.remove(asked.drop).then(() => setAsked(null))}
      />
    );
  }

  const options: MenuOption[] = LIBRARY[kind].map((r) => ({ value: r.id, label: r.title, desc: brief(r), also: r.also }));
  return (
    <div className="templates">
      <Segmented
        options={VIEWS}
        value={view}
        label={(v) => (v === "default" ? "default" : mine.length ? `your own · ${mine.length}` : "your own")}
        onChange={setView}
      />
      {view === "default" ? (
        <MenuPanel
          value={readyOf(kind, lang, code)?.id ?? ""}
          options={options}
          searchable
          searchLabel={FIND[kind]}
          onChoose={(id) => {
            const ready = LIBRARY[kind].find((r) => r.id === id)!;
            pick(ready.title, { lang, code: readyCode(ready, lang) });
          }}
        />
      ) : (
        <>
          {mine.length > 0 && (
            <ul>
              {mine.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => pick(t.name, { lang: t.language, code: t.source })}>
                    {t.name}
                    {t.about && <span className="menu__desc plain">{t.about}</span>}
                  </button>
                  <span className="mono dim">{languageById(t.language).label}</span>
                  <IconButton icon="delete" label={`Delete ${t.name}`} onClick={() => setAsked({ name: t.name, drop: t.id })} />
                </li>
              ))}
            </ul>
          )}
          {kept.all ? <Keep kind={kind} kept={kept} lang={lang} code={code} />
            : !kept.error && <p className="res__meta">Loading your templates…</p>}
          {kept.error && <p role="alert" className="acc">{kept.error}</p>}
        </>
      )}
    </div>
  );
}

/** Keeps the code in the editor as a template, under a name. */
function Keep({ kind, kept, lang, code }: Program & { kind: ReadyKind; kept: ReturnType<typeof useTemplates> }) {
  const own = kept.all ?? [];
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const label = name.trim();
  const full = own.length >= MOST;
  const taken = own.some((t) => t.kind === kind && t.language === lang && t.name.toLowerCase() === label.toLowerCase());
  const why = full ? "delete a template to save another"
    : !label ? "name the template first"
      : taken ? "that name is already in use"
        : !code.trim() && "there is no code to save yet";
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (why || kept.saving) return;
          void kept.add({ kind, name: label, about: about.trim(), language: lang, source: code }).then((ok) => {
            if (!ok) return;
            setName("");
            setAbout("");
          });
        }}
      >
        <FormRow label="Save this code as">
          <TextField value={name} maxLength={LIMITS.template.name} placeholder="e.g. Two sorted halves" onChange={setName} />
        </FormRow>
        <FormRow label="What it is for (optional)">
          <TextField value={about} maxLength={LIMITS.template.about} placeholder="e.g. the worst case for a slow merge" onChange={setAbout} />
        </FormRow>
        <BarButton submit on busy={kept.saving} disabled={kept.saving ? "it is being saved" : why}>save</BarButton>
      </form>
      <p className="res__meta" role="status">
        {taken && !full
          ? "That name is already in use."
          : full
            ? `All ${MOST} kept. Delete one to save another.`
            : `${own.length} of ${MOST} kept in your account, scripts, validators and checkers together.`}
      </p>
    </>
  );
}
