// TBD in other phases: Edu. No page uses this yet; it is kept for when the section is built.
/** The curriculum: categories, sections, entries, and how they lead into each other. */
import { countBy } from "./count";
import type { EduArticle, EduCategory } from "./model";

/** None, until the curriculum is built and the API has it. */
export const CATEGORIES: EduCategory[] = [];
export const ARTICLES: EduArticle[] = [];

export const EDU_FREQUENCY: readonly string[] = ["widely studied", "studied", "seldom studied"];

/** The two learner counts that separate those three bands. */
const BANDS = [500, 100];

const SECTIONS = CATEGORIES.flatMap((c) => c.sections);

export const eduHref = (id: string) => `/edu/${id}`;

export const findArticle = (id: string) => ARTICLES.find((a) => a.id === id) ?? null;

export const categoryById = (id: string) => CATEGORIES.find((c) => c.id === id) ?? null;

export const sectionById = (id: string) => SECTIONS.find((s) => s.id === id) ?? null;

export const articlesInCategory = (id: string) => ARTICLES.filter((a) => a.category === id);

const articlesInSection = (id: string) => ARTICLES.filter((a) => a.section === id);

export const ARTICLES_PER_CATEGORY = countBy(ARTICLES, (a) => a.category);

/** How widely an entry is studied, on the three bands the data supports. */
export const learnerTier = (learners: number) =>
  learners >= BANDS[0] ? 1 : learners >= BANDS[1] ? 2 : 3;

export const tierName = (scale: readonly string[], level: number) =>
  scale[level - 1] ?? String(level);

/** Entries the archive has written notes for, which is a small minority. */
export const WRITTEN = ARTICLES.filter((a) => a.body && a.body.length > 0).length;

/** "Leads to" is the reverse of "needs", derived so the two cannot disagree. */
export const LEADS_TO: Record<string, string[]> = ARTICLES.reduce<Record<string, string[]>>(
  (acc, a) => {
    a.needs.forEach((n) => {
      (acc[n] ??= []).push(a.id);
    });
    return acc;
  },
  {},
);

/** Entries that share a section, minus the one being read. */
export const siblingArticles = (a: EduArticle) =>
  articlesInSection(a.section).filter((x) => x.id !== a.id);
