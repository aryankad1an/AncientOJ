/**
 * The templates of test scripts, validators and checkers. The default ones come from
 * `data/library.json`: the editors offer them and the help shows them, from this
 * one list. A project keeps the setter's own beside them.
 */
import libraryJson from "@/data/library.json";
import { isStarter, starterOf } from "./programs";

/** The programs there are templates of. */
export type ReadyKind = "generator" | "validator" | "checker";

export type Ready = {
  id: string;
  /** the heading it sits under */
  group: string;
  title: string;
  /** other words it may be looked for by */
  also: string;
  /** Markdown: what a script prints, what a validator allows, or the problem a checker is for */
  line: string;
  /** the one an editor starts with, whose code is the kind's frame */
  starter?: boolean;
  /** what a script printed, and the smaller numbers it was given to do so */
  prints?: { with: string; text: string };
  /** what a checker says of a few outputs, with `why` for each */
  tries?: { input: string; expected: string; right: Try[]; wrong: Try[] };
  /** a few tests a validator finds valid, and a few it does not, with `why` for each */
  reads?: { right: Try[]; wrong: Try[] };
  code?: Record<string, string>;
};

export type Try = { text: string; why: string };

export const LIBRARY = libraryJson as Record<ReadyKind, Ready[]>;

export const readyCode = (kind: ReadyKind, ready: Ready, lang: string) =>
  ready.code?.[lang] ?? starterOf(kind, lang);

/** The default template this code is, if nothing in it has been changed. */
export const readyOf = (kind: ReadyKind, lang: string, code: string): Ready | null =>
  LIBRARY[kind].find((r) => readyCode(kind, r, lang).trim() === code.trim()) ?? null;

/** A program of the setter's own, kept with the project to start others from. */
export type Template = {
  id: string;
  kind: string;
  name: string;
  /** what it is for, where they said */
  about: string;
  lang: string;
  code: string;
};

/** Would putting another program here lose something the setter wrote? */
export const isWritten = (kind: ReadyKind, lang: string, code: string, kept: readonly Template[] = []) =>
  !isStarter(kind, code) && !readyOf(kind, lang, code) &&
  !kept.some((t) => t.kind === kind && t.lang === lang && t.code.trim() === code.trim());
