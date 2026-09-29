import { Wordmark } from "./Logo";
import { TextLink } from "./ui";
import { SITE } from "@/lib/content";

export function Footer() {
  return (
    <footer className="foot">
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
