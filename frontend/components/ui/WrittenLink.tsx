"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BarButton } from "./BarButton";
import { spot } from "./Spot";
import { TextLink } from "./TextLink";
import { outside } from "@/lib/sites";

/**
 * A link in what a member wrote. One to a site that is not well known names the
 * site, and shows the whole address, before it is followed: its words may say
 * anything. The site's own pages use `TextLink`.
 */
export function WrittenLink({ href, children }: { href: string; children: ReactNode }) {
  const [site, setSite] = useState<string | null>(null);
  if (!/^https?:/i.test(href)) return <TextLink href={href}>{children}</TextLink>;

  const follow = (e: MouseEvent) => {
    const to = outside(href);
    if (!to) return;
    e.preventDefault();
    setSite(to);
  };
  return (
    <>
      <span {...spot("written-link")}>
        <TextLink href={href} onFollow={follow}>{children}</TextLink>
      </span>
      {/* out of the paragraph it is in, which can hold no box */}
      {site && createPortal(<Leaving site={site} href={href} onClose={() => setSite(null)} />, document.body)}
    </>
  );
}

/** Asks before a page of another site is opened. The browser keeps the focus in it, and Escape closes it. */
function Leaving({ site, href, onClose }: { site: string; href: string; onClose: () => void }) {
  return (
    <dialog
      className="leave"
      aria-labelledby="leaving"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onClose={onClose}
      onClick={(e) => {
        // the row the link is in would take it for a press on itself
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="leave__in">
        <h2 id="leaving" className="h2">This link leads to {site}</h2>
        <p>That is an external website, and not one we know. Open it only if you trust it.</p>
        <p className="leave__to mono plain">{href}</p>
        <div className="leave__acts">
          <BarButton onClick={onClose}>stay here</BarButton>
          <BarButton on onClick={() => {
            window.open(href, "_blank", "noreferrer");
            onClose();
          }}>open it</BarButton>
        </div>
      </div>
    </dialog>
  );
}
