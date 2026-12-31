import { Wordmark } from "./Logo";
import { PullUp, TextLink } from "./ui";
import { SITE } from "@/lib/content";

/** Under the end of every page: the licence, the status page and the code. A phone has them on the Info page instead. */
export function Footer() {
  return (
    <PullUp className="foot">
      <div className="foot__in mono">
        <Wordmark size={14} />
        <span className="dim">
          © {new Date().getUTCFullYear()} — {SITE.licence}
        </span>
        <span className="foot__end">
          <TextLink href="/status">Status</TextLink>
          <TextLink href={SITE.repo}>GitHub</TextLink>
        </span>
      </div>
    </PullUp>
  );
}
