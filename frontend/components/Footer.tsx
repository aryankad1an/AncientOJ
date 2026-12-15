import { Wordmark } from "./Logo";
import { TextLink } from "./ui";
import { HelpLinks } from "./help/HelpLinks";
import { SITE } from "@/lib/content";
import { HELP_GROUPS } from "@/lib/help";

/** Only the names, so the help itself stays out of every page's script. */
const HELP_LINKS = HELP_GROUPS.map((g) => ({
  id: g.id,
  label: g.label,
  topics: g.topics.map((t) => ({ id: t.id, label: t.label })),
}));

export function Footer() {
  return (
    <footer className="foot">
      <HelpLinks groups={HELP_LINKS} />
      <div className="foot__in mono">
        <Wordmark size={14} />
        <span className="dim">
          © {new Date().getUTCFullYear()} — {SITE.licence}
        </span>
        <TextLink className="foot__repo" href={SITE.repo}>
          GitHub
        </TextLink>
      </div>
    </footer>
  );
}
