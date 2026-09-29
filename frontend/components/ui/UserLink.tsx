import Link from "next/link";
import { profileHref } from "@/lib/content";
import { cx } from "@/lib/cx";

/** A handle, wherever one is printed. It always leads to that person's profile. */
export function UserLink({
  handle,
  at = false,
  className,
}: {
  handle: string;
  /** prefix an `@`, the way a mention is written */
  at?: boolean;
  className?: string;
}) {
  return (
    <Link className={cx("who", className)} href={profileHref(handle)}>
      {at && "@"}
      {handle}
    </Link>
  );
}

/** Several handles in a line, each its own link, separated the way a byline is. */
export function UserList({ handles }: { handles: readonly string[] }) {
  return (
    <span>
      {handles.map((h, i) => (
        <span key={h}>
          {i > 0 && ", "}
          <UserLink handle={h} />
        </span>
      ))}
    </span>
  );
}
