"use client";

import { useState } from "react";
import { BarButton, ConfirmButton, toast } from "../ui";
import type { Listed } from "./TestStrip";
import { zipTests } from "@/lib/projects";

/** Names in a sentence, the first few of many. */
const few = (names: string[], most = 8) =>
  names.length > most ? `${names.slice(0, most).join(", ")} and ${names.length - most} more` : names.join(", ");

const NONE = "select a test first";

/** What can be done with the tests selected in the strip, all at once; the strip stands it beside them. */
export function TestPicks({ project, picks, of, onAll, onDelete, onDone }: {
  project: { id: string; name: string };
  picks: Listed[];
  /** how many there are to select */
  of: number;
  /** selects every one, or, once every one is, none */
  onAll: () => void;
  onDelete: () => void;
  /** ends the selecting */
  onDone: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const none = !picks.length && NONE;
  const one = picks.length === 1 && picks[0].name;
  const samples = picks.filter((p) => p.test.sample).length;

  const save = async () => {
    setSaving(true);
    try {
      const { zip, short } = await zipTests(project.id, picks);
      if (!zip) return toast("There is nothing to download yet: run these tests first.", { error: true });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(zip);
      link.download = `${project.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "project"}-tests.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      if (short.length) toast(`Downloaded, without the files not made yet for ${few(short)}. Run the tests to make them.`);
    } catch (e) {
      toast(e instanceof Error && !(e instanceof TypeError) ? e.message : "The tests could not be downloaded. Check your connection.", { error: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <span className="mono tpicks__n" role="status">{picks.length}<span> selected</span></span>
      <BarButton hush onClick={onAll}>{picks.length === of ? "none" : "all"}</BarButton>
      <BarButton hush onClick={() => void save()} disabled={none || (saving && "the files are on their way")}>
        {saving ? "zipping…" : "download"}
      </BarButton>
      <ConfirmButton
        hush
        onConfirm={onDelete}
        disabled={none}
        question={one ? `Delete ${one}?` : `Delete ${picks.length} tests?`}
        detail={
          <>
            {!one && `${few(picks.map((p) => p.name))}. `}
            {samples > 0 && `The statement stops printing ${samples === 1 ? "the sample" : `the ${samples} samples`}. `}
            This cannot be undone.
          </>
        }
        confirm="delete"
        align="start"
      >
        delete
      </ConfirmButton>
      <BarButton hush label="stop selecting" onClick={onDone}>✕</BarButton>
    </>
  );
}
