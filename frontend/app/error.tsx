"use client";

import { BarButton, BarLink } from "@/components/ui";

/** A page that broke, or that the server could not make just now. The bars around it still work. */
export default function PageError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="done">
      <span className="mono dim">this page did not load</span>
      <h1 className="pgtitle">Something went wrong</h1>
      <p className="pcard__bio">
        The site may be busy, or the connection may have dropped part-way. Code you typed is still in this browser.
      </p>
      <div className="done__acts">
        <BarButton on onClick={retry}>try again</BarButton>
        <BarLink href="/">home</BarLink>
      </div>
    </div>
  );
}
