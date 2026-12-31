/** The addresses of the help pages, apart from what is on them: every page links to help, and few show it. */

/** What an address asks of its page. */
type Query = { get: (key: string) => string | null };

/** No topic is the page that lists them. `lang` is the language the code of a guide is shown in, where it is not the first. */
export const helpHref = (topic: string, lang?: string | null) => hrefIn(topic ? `/help/${topic}` : "/help", lang);

/** An address in the help, in this language. */
export function hrefIn(href: string, lang?: string | null): string {
  if (!lang) return href;
  const [page, at] = href.split("#");
  return `${page}${page.includes("?") ? "&" : "?"}lang=${lang}${at ? `#${at}` : ""}`;
}

/** The help on each section of a project: the guide to its program, or its part of the guide to a problem. */
const LAB_HELP: Record<string, string> = {
  overview: "problems#overview",
  statement: "problems#statement",
  solution: "problems#solution",
  tests: "scripts",
  validator: "validators",
  checker: "checkers",
  files: "problems#files",
  checks: "problems#publish",
};

/** The help on everywhere else, by how its address begins; the first that fits is the one. */
const ABOUT: [RegExp, string][] = [
  [/^\/problemset\/./, "solving"],
  [/^\/problemset/, "solving#find"],
  [/^\/blog\/(new|[^/]+\/edit)/, "writing"],
  [/^\/blog/, "blog"],
  [/^\/inbox\/messages/, "account#messages"],
  [/^\/inbox/, "account#alerts"],
  [/^\/profile/, "account#profile"],
  [/^\/sign(in|up)/, "account#join"],
];

/** Where Help opens from a page: at what that page is about, or at the list of the guides. */
export function helpAbout(path: string, query: Query): string {
  if (path.startsWith("/labs")) {
    const section = query.get("project") ? (query.get("tab") ?? "overview") : "";
    return helpHref(LAB_HELP[section] ?? "problems");
  }
  const topic = ABOUT.find(([at]) => at.test(path))?.[1];
  return topic ? helpHref(topic) : "/help";
}

/** The verdicts a solver can do something about, each a part of the page on them. */
const FAILED = ["WA", "TLE", "MLE", "RE", "CE"];

/** What to check after a verdict, where there is anything to. */
export const verdictHelp = (code: string) => (FAILED.includes(code) ? helpHref(`verdicts#${code.toLowerCase()}`) : null);

/** Markdown whose links to other guides open them in the same language. */
export const inLang = (text: string, lang?: string | null) =>
  text.replace(/\]\((\/help\/[^)\s]+)\)/g, (_, href) => `](${hrefIn(href, lang)})`);
