/** The site itself and the judge: navigation, difficulty tiers, languages, verdicts. */
import judgeJson from "@/data/judge.json";
import siteJson from "@/data/site.json";
import type { Difficulty, Language, VerdictCode } from "./model";

type Judge = {
  defaultLanguage: string;
  maxSourceBytes: number;
  /** the longest file a sample may have: more than this is cut short wherever it is shown */
  sampleBytes: number;
  languages: Language[];
  verdicts: Record<VerdictCode, string>;
};

type Site = {
  name: string;
  description: string;
  licence: string;
  repo: string;
  nav: { href: string; label: string }[];
  levels: readonly Difficulty[];
  home: { perPage: number };
};

export const SITE = siteJson as Site;

/** Difficulty tiers, easiest to hardest. The order here is the order everywhere. */
export const LEVELS = SITE.levels;

export const NAV = SITE.nav;

export const JUDGE = judgeJson as Judge;

export const LANGUAGES = JUDGE.languages;

export const languageById = (id: string) =>
  LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];

/** Pick a language from a dropped file's name; falls back to the default. */
export function languageForFile(filename: string): Language {
  const dot = filename.lastIndexOf(".");
  const ext = dot === -1 ? "" : filename.slice(dot).toLowerCase();
  return LANGUAGES.find((l) => l.extensions.includes(ext)) ?? languageById(JUDGE.defaultLanguage);
}

export const verdictLabel = (v: VerdictCode) => JUDGE.verdicts[v] ?? v;

/** `1500` → `1.5 s`, `800` → `800 ms`. Used for limits and for timings. */
export const ms = (n: number) => (n >= 1000 ? `${n / 1000} s` : `${n} ms`);
