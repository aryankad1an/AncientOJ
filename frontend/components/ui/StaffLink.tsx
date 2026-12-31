import Link from "next/link";
import { Glyph } from "./Glyph";
import { tip } from "./Tip";

/** The key that marks what only an operator has. */
export function StaffKey() {
  return (
    <Glyph size={14} weight={1.5}>
      <circle cx="5.25" cy="8" r="3" />
      <path d="M8.25 8H14v2.75M11.25 8v2" />
    </Glyph>
  );
}

/**
 * A way in that only an operator has. It is cut from other cloth than the
 * buttons beside it, so that it is never taken for something everybody sees:
 * a key, a double frame with its corners marked, and a light that crosses it.
 */
export function StaffLink({ href, title, children }: {
  href: string;
  /** what it opens, and who for */
  title: string;
  children: string;
}) {
  return (
    <Link className="staff mono" href={href} {...tip(title)}>
      <StaffKey />
      <span>{children}</span>
    </Link>
  );
}
