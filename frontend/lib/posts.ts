/** The entry being written, kept in the account until it is published or discarded. */
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { sessionId, useMe } from "./session";
import { api, statusOf, type Draft } from "./api";
import { ownKey, readStored, removeStored, writeStored, type DraftStatus } from "./drafts";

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

/** A failure of the line or of a busy server, rather than a refusal of what was sent. */
const onTheWay = (e: unknown) => [0, 429, 500, 502, 503, 504].includes(statusOf(e) ?? -1);

/** How long typing has to pause before what was typed is sent. */
const SAVE_AFTER = 700;

/** How soon one that could not be sent is tried again, and at most how far apart. */
const AGAIN_AFTER = 4000, AGAIN_AT_MOST = 60_000;

/**
 * What the account does not have yet, kept in this browser until it does. `at`
 * is when it was typed; one with none is from before the account kept drafts.
 */
const LOCAL = "post-draft";
type Unsent = PostDraft & { at?: number };

/** Only a browser with an unsent draft needs the full draft read to migrate it. */
export const hasLocalPostDraft = () => readStored(ownKey(LOCAL)) !== null;
const keepHere = (d: PostDraft) => {
  const here = JSON.stringify({ ...d, at: Date.now() } satisfies Unsent);
  writeStored(ownKey(LOCAL), here);
  return here;
};

/**
 * The account's draft. One this browser could not send is newer than what the
 * account has, unless the account's was written since, somewhere else: it is
 * sent now, and the browser's copy is let go.
 */
async function loadDraft({ signal }: { signal: AbortSignal }): Promise<Draft> {
  const session = sessionId();
  const kept = await api.draft();
  let local: Unsent | null = null;
  try {
    local = { ...EMPTY_DRAFT, ...(JSON.parse(readStored(ownKey(LOCAL)) ?? "null") as Partial<Unsent>) };
  } catch {
    /* a half-written value is not worth an error */
  }
  if (signal.aborted || session !== sessionId() || !local || !hasDraft(local)) return kept;
  if (kept.saved && (local.at ?? 0) <= Date.parse(kept.saved)) {
    if (local.at) removeStored(ownKey(LOCAL));
    return kept;
  }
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
  /** how many saves in a row did not get there */
  const failures = useRef(0);
  const flushAgain = useRef(() => {});
  const gone = useRef(false);

  /** Sends the latest unsent draft now; resolves once it, and anything before it, is in. */
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const next = pending.current;
    if (!next || sessionId() !== key[2]) return chain.current.then(() => undefined);
    pending.current = null;
    const here = keepHere(next);
    setStatus("saving");
    const saving = version.current;
    const run = chain.current.then(() => sessionId() === key[2] ? api.saveDraft(next) : undefined);
    chain.current = run.catch(() => {});
    return run.then(
      (kept) => {
        if (!kept || sessionId() !== key[2] || saving !== version.current) return;
        failures.current = 0;
        client.setQueryData(key, kept);
        if (pending.current) return;
        // an editor opened since may have put something newer there
        if (readStored(ownKey(LOCAL)) === here) removeStored(ownKey(LOCAL));
        setStatus("saved");
      },
      (e: unknown) => {
        // somebody else is signed in by now, and these are not their words
        if (sessionId() !== key[2]) throw e;
        if (gone.current) {
          // nobody is left here to send it: the next editor starts from it, and does
          if (readStored(ownKey(LOCAL)) === here) {
            client.setQueryData<Draft>(key, { ...next, saved: null });
            client.removeQueries({ queryKey: key, type: "inactive" });
          }
        } else if (saving === version.current && !pending.current) {
          setStatus("failed");
          // still to be sent, by itself where that is all it takes
          pending.current = next;
          if (onTheWay(e)) timer.current = setTimeout(() => flushAgain.current(), Math.min(AGAIN_AFTER * 2 ** failures.current++, AGAIN_AT_MOST));
        }
        throw e;
      },
    );
  }, [client, key]);

  useEffect(() => {
    flushAgain.current = () => void flush().catch(() => {});
    const back = () => failures.current > 0 && flushAgain.current();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [flush]);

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
    failures.current = 0;
    removeStored(ownKey(LOCAL));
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
    gone.current = false;
    const out = () => {
      const next = pending.current;
      if (!next || sessionId() !== key[2]) return;
      pending.current = null;
      clearTimeout(timer.current);
      keepHere(next);
      void api.saveDraft(next, true).catch(() => {});
    };
    window.addEventListener("pagehide", out);
    return () => {
      window.removeEventListener("pagehide", out);
      gone.current = true;
      // leaving for another page of the site: the save carries on without the editor
      if (pending.current) void flush().catch(() => {});
      clearTimeout(timer.current);
      failures.current = 0;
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
