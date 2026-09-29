import { Wordmark } from "./Logo";
import { SITE } from "@/lib/content";

export function Footer() {
  return (
    <footer className="foot">
      <div className="foot__in mono">
        <Wordmark size={14} />
        <span className="dim">
          © {new Date().getUTCFullYear()} — {SITE.licence}
        </span>
        <a className="link-u foot__repo" href={SITE.repo} target="_blank" rel="noreferrer">
          GitHub
        </a>
      </div>
    </footer>
  );
}
