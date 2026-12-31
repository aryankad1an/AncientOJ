/** Which sites a link that somebody wrote may open without asking: `data/sites.json`. */
import data from "@/data/sites.json";

/** `*.` stands for a site's subdomains. It is only for sites that let nobody else have one. */
const exact = new Set(data.known.filter((s) => !s.startsWith("*.")));
const under = data.known.filter((s) => s.startsWith("*.")).map((s) => s.slice(1));

/** The site to name before a link is followed, or null for one that is known, or is this one. */
export function outside(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    // no address at all: shown as it was written
    return href;
  }
  if (url.host === window.location.host) return null;
  // with its port: another program answers there
  const host = url.host.replace(/^www\./, "");
  return exact.has(host) || under.some((s) => host.endsWith(s)) ? null : url.host;
}
