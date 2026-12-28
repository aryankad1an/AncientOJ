"use client";

import { useState } from "react";
import { BarButton, Confirm, FormRow, IconButton, MenuPanel, Popover, Segmented, TextButton, TextField, useReadOnly, type MenuOption } from "../ui";
import { languageById } from "@/lib/content";
import { LABS, LIBRARY, isWritten, newId, readyCode, readyOf, type Ready, type ReadyKind, type Template } from "@/lib/labs";
import { spans } from "@/lib/markdown";
import { patchProject, type Project } from "@/lib/projects";

/** What an editor's templates are: the kind of program, the project's own, and how those are kept. */
export type Shelf = { kind: ReadyKind; own: Template[]; keep: (next: Template[]) => void };

export const shelfOf = (kind: ReadyKind, project: Project): Shelf => ({
  kind,
  own: project.templates,
  keep: (templates) => patchProject(project.id, { templates }),
});

type Program = { lang: string; code: string };
type Props = Shelf & Program & {
  /** what is written in a language, here or before the last switch from it */
  draft: (lang: string) => string;
  onPick: (next: Program) => void;
};

/**
 * The templates, behind a word in the editor's row: the default ones, and those
 * the project keeps. One is put in at once where nothing would be lost; over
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
  return <TextButton disabled={locked} expanded={open} onClick={toggle}>templates</TextButton>;
}

/** The first sentence of what it does: a menu has no room for the rest, and the help has it. */
const brief = (r: Ready) => spans(r.line.split(/(?<=\.) /)[0]).map((s) => s.t).join("");

const VIEWS = ["default", "own"] as const;

const FIND: Record<ReadyKind, string> = { generator: "find a script", validator: "find a validator", checker: "find a checker" };

type Asked = { name: string; put: Program } | { name: string; drop: string };

function Panel({ kind, own, keep, lang, code, draft, onPick, close }: Props & { close: () => void }) {
  const mine = own.filter((t) => t.kind === kind);
  const [view, setView] = useState<(typeof VIEWS)[number]>(mine.length ? "own" : "default");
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
        detail={`“${asked.name}” goes from this project. The code in its editors stays.`}
        confirm="delete"
        onConfirm={() => {
          keep(own.filter((t) => t.id !== asked.drop));
          setAsked(null);
        }}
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
            pick(ready.title, { lang, code: readyCode(kind, ready, lang) });
          }}
        />
      ) : (
        <>
          {mine.length > 0 && (
            <ul>
              {mine.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => pick(t.name, { lang: t.lang, code: t.code })}>
                    {t.name}
                    {t.about && <span className="menu__desc plain">{t.about}</span>}
                  </button>
                  <span className="mono dim">{languageById(t.lang).label}</span>
                  <IconButton icon="delete" label={`Delete ${t.name}`} onClick={() => setAsked({ name: t.name, drop: t.id })} />
                </li>
              ))}
            </ul>
          )}
          <Keep kind={kind} own={own} lang={lang} code={code} keep={keep} />
        </>
      )}
    </div>
  );
}

/** Keeps the code in the editor as a template, under a name. */
function Keep({ kind, own, lang, code, keep }: Shelf & Program) {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const label = name.trim();
  const full = own.length >= LABS.maxTemplates;
  const taken = own.some((t) => t.kind === kind && t.name.toLowerCase() === label.toLowerCase());
  const why = full ? "delete a template to save another"
    : !label ? "name the template first"
      : taken ? "that name is already in use"
        : !code.trim() && "there is no code to save yet";
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (why) return;
          keep([...own, { id: newId(), kind, name: label, about: about.trim(), lang, code }]);
          setName("");
          setAbout("");
        }}
      >
        <FormRow label="Save this code as">
          <TextField value={name} maxLength={60} placeholder="e.g. Two sorted halves" onChange={setName} />
        </FormRow>
        <FormRow label="What it is for (optional)">
          <TextField value={about} maxLength={140} placeholder="e.g. the worst case for a slow merge" onChange={setAbout} />
        </FormRow>
        <BarButton submit on disabled={why}>save</BarButton>
      </form>
      <p className="res__meta" role="status">
        {taken && !full
          ? "That name is already in use."
          : full
            ? `All ${LABS.maxTemplates} kept. Delete one to save another.`
            : `${own.length} of ${LABS.maxTemplates} kept in this project, scripts, validators and checkers together.`}
      </p>
    </>
  );
}
