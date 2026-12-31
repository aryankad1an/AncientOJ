/** The entry being written, kept in the account until it is published or discarded. */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { sessionId, useMe } from "./session";
import { api, type Draft } from "./api";
import { ownKey, readStored, removeStored, type DraftStatus } from "./drafts";

export type PostDraft = { title: string; body: string };

const EMPTY_DRAFT: PostDraft = { title: "", body: "" };

/** Whether anything has been typed into the draft yet. */
export const hasDraft = (d: PostDraft) => `${d.title}${d.body}`.trim() !== "";

/** The cache's name for the account's draft. */
function useDraftKey() {
  const handle = useMe()?.username;
  const session = sessionId();
  return useMemo(() => ["post-draft", handle, session] as const, [handle, session]);
}

/** How long typing has to pause before what was typed is sent. */
const SAVE_AFTER = 700;

/** Where a draft lived before the account kept it. */
const LOCAL = "post-draft";

/**
 * The account's draft. One written before drafts were kept in the account is
 * still in this browser: it is moved across the first time an empty account
 * draft is read, and the browser's copy is let go.
 */
async function loadDraft({ signal }: { signal: AbortSignal }): Promise<Draft> {
  const session = sessionId();
  const kept = await api.draft();
  if (kept.saved) return kept;
  let local: PostDraft | null = null;
  try {
    local = { ...EMPTY_DRAFT, ...(JSON.parse(readStored(ownKey(LOCAL)) ?? "null") as Partial<PostDraft>) };
  } catch {
    /* a half-written value is not worth an error */
  }
  if (signal.aborted || session !== sessionId() || !local || !hasDraft(local)) return kept;
  const moved = await api.saveDraft({ title: String(local.title), body: String(local.body) });
  // where storage refuses, it is moved again next time, onto the same draft
  removeStored(ownKey(LOCAL));
  return moved;
}

/** The draft there is, for a page that offers to carry on with it, and the way to be rid of it. */
export function useKeptDraft(signedIn: boolean) {
  const client = useQueryClient();
  const key = useDraftKey();
  const { data } = useQuery({ queryKey: key, queryFn: loadDraft, enabled: signedIn && !!key[1] });
  const drop = async () => {
    if (sessionId() !== key[2]) return;
    await api.dropDraft();
    if (sessionId() !== key[2]) return;
    client.setQueryData<Draft>(key, { ...EMPTY_DRAFT, saved: null });
  };
  return { draft: data && hasDraft(data) ? data : null, drop };
}

/** What a kept draft says, without when it was kept. */
const saidIn = (kept: Draft | undefined): PostDraft => (kept ? { title: kept.title, body: kept.body } : EMPTY_DRAFT);

/**
 * The draft being written. What is typed shows at once and is sent once typing
 * pauses; saves go one at a time, in order, so the last one sent is what is
 * kept. `value` is null until the account has answered with the draft there is.
 */
export function usePostDraft(enabled = true) {
  const client = useQueryClient();
  const key = useDraftKey();
  const read = useQuery({
    queryKey: key,
    queryFn: loadDraft,
    enabled: enabled && !!key[1],
    // typing is the source from here on; a refetch must not overwrite it
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  // null until something is typed; until then the account's copy is the draft
  const [typed, setTyped] = useState<PostDraft | null>(null);
  const [status, setStatus] = useState<DraftStatus | null>(null);
  const value = typed ?? (read.data ? saidIn(read.data) : null);

  // what the next patch builds on: whatever was typed last, else the account's copy
  const latest = useRef<PostDraft | null>(null);
  const pending = useRef<PostDraft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const version = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  /** Sends the latest unsent draft now; resolves once it, and anything before it, is in. */
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const next = pending.current;
    if (!next || sessionId() !== key[2]) return chain.current.then(() => undefined);
    pending.current = null;
    setStatus("saving");
    const saving = version.current;
    const run = chain.current.then(() => sessionId() === key[2] ? api.saveDraft(next) : undefined);
    chain.current = run.catch(() => {});
    return run.then(
      (kept) => {
        if (!kept || sessionId() !== key[2] || saving !== version.current) return;
        client.setQueryData(key, kept);
        if (!pending.current) setStatus("saved");
      },
      (e: unknown) => {
        if (saving === version.current && !pending.current) setStatus("failed");
        throw e;
      },
    );
  }, [client, key]);

  const patch = useCallback(
    (p: Partial<PostDraft>) => {
      const next = { ...(latest.current ?? saidIn(client.getQueryData<Draft>(key))), ...p };
      latest.current = next;
      setTyped(next);
      pending.current = next;
      setStatus("saving");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush().catch(() => {}), SAVE_AFTER);
    },
    [client, flush, key],
  );

  /** Sends the draft as it stands, even if nothing changed since the last save. */
  const save = useCallback(() => {
    pending.current ??= latest.current ?? saidIn(client.getQueryData<Draft>(key));
    return flush();
  }, [client, flush, key]);

  /** Forgets the draft here and in the account, without sending what was waiting. */
  const forget = useCallback(() => {
    clearTimeout(timer.current);
    pending.current = null;
    version.current++;
    latest.current = EMPTY_DRAFT;
    setTyped(EMPTY_DRAFT);
    setStatus("idle");
    client.setQueryData<Draft>(key, { ...EMPTY_DRAFT, saved: null });
  }, [client, key]);

  const discard = useCallback(async () => {
    const [kept, words, unsent] = [client.getQueryData<Draft>(key), latest.current, pending.current];
    forget();
    const discarding = version.current;
    const run = chain.current.then(() => sessionId() === key[2] ? api.dropDraft() : undefined);
    chain.current = run.catch(() => {});
    try {
      await run;
    } catch (error) {
      // still in the account, so it is shown again, unless something new is being written by now
      if (sessionId() === key[2] && version.current === discarding && latest.current === EMPTY_DRAFT) {
        client.setQueryData(key, kept);
        latest.current = words;
        pending.current = unsent;
        setTyped(words);
        setStatus(unsent ? "failed" : null);
      }
      await client.invalidateQueries({ queryKey: key });
      throw error;
    }
  }, [client, forget, key]);

  // a pause not yet over when the page goes still gets its save, even as the tab closes
  useEffect(() => {
    const out = () => {
      const next = pending.current;
      if (!next || sessionId() !== key[2]) return;
      pending.current = null;
      clearTimeout(timer.current);
      void api.saveDraft(next, true).catch(() => {});
    };
    window.addEventListener("pagehide", out);
    return () => {
      window.removeEventListener("pagehide", out);
      // leaving for another page of the site: the save carries on without the editor
      if (pending.current) void flush().catch(() => {});
    };
  }, [flush, key]);

  const saved = read.data?.saved ? "saved" : "idle";
  return {
    value,
    patch,
    /** sends now what would be sent at the next pause */
    flush,
    save,
    /** published: there is no draft any more, and nothing waiting is sent */
    forget,
    discard,
    status: status ?? saved,
    /** the account could not be asked for the draft; typing would overwrite it */
    error: read.isError,
    retry: read.refetch,
  };
}
