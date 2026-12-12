import type { AnchorHTMLAttributes } from "react";

export const useLinkStatus = () => ({ pending: false });

/** `next/link`, without the router it needs. */
export default function Link(props: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a {...props} />;
}
