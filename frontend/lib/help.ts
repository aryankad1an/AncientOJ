/**
 * The help pages: one of live examples, on writing, and the guides, on what is
 * made in Labs. Content lives in `data/help.json`; this types it and finds a
 * page by its address.
 */
import helpJson from "@/data/help.json";

/** The languages every example of a guide is written in. */
export const EXAMPLE_LANGS = ["cpp20", "python3"] as const;
export type ExampleLang = (typeof EXAMPLE_LANGS)[number];

/** One step of a guide: Markdown, then whichever of the rest it has, in this order. */
export type HelpSection = {
  title: string;
  body: string;
  /** the recipes of a program's toolkit, by its kind */
  toolkit?: "generator";
  /** what a checker can read, and how */
  streams?: boolean;
  /** an example, the same in each language */
  code?: Record<ExampleLang, string>;
  /** files and outputs that go with it */
  shows?: { label: string; text: string }[];
  /** Markdown again, for what follows from the example */
  after?: string;
};

type Common = { id: string; label: string; /** what it is called in the row of pages */ short: string; blurb: string };
/** `syntax` names the samples of a page of live examples; a guide has `sections`. */
export type HelpTopic = Common & { syntax?: string; sections?: HelpSection[] };

export const HELP = (helpJson as { topics: HelpTopic[] }).topics;

export const helpTopic = (id: string) => HELP.find((t) => t.id === id) ?? null;

export const helpHref = (topic: string) => `/help/${topic}`;
