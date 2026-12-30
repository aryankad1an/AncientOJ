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
