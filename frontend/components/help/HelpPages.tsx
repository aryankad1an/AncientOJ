"use client";

import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { BackLink, BarButton, MenuCaret, MenuPanel, Popover, Segmented, SubBar } from "../ui";
import { TipsSwitch } from "./TipsSwitch";
import { HELP, helpTopic, type HelpTopic } from "@/lib/help";
import { helpHref } from "@/lib/helplinks";
import { useMedia } from "@/lib/media";

/** Where a guide has no room for its contents down the side: the way back to every guide, and the contents behind a button. */
function Narrow({ topic }: { topic: HelpTopic }) {
  return (
    <>
      <BackLink href="/help">all help</BackLink>
      <span className="bar__end">
        {topic.sections && (
          <Popover
            align="end"
            width={300}
            trigger={({ open, toggle }) => (
              <BarButton expanded={open} onClick={toggle}>on this page <MenuCaret open={open} /></BarButton>
            )}
          >
            {(close) => (
              <MenuPanel
                value=""
                options={topic.sections!.map((s) => ({ value: s.id, label: s.title }))}
                onChoose={(id) => {
                  close();
                  // set even where it stands already, which the browser would not take for a change
                  if (location.hash === `#${id}`) window.dispatchEvent(new HashChangeEvent("hashchange"));
                  else location.hash = id;
                }}
              />
            )}
          </Popover>
        )}
        <TipsSwitch />
      </span>
    </>
  );
}

function Pages({ topic, lang }: { topic: HelpTopic; lang?: string | null }) {
  // as wide as a guide has to be to have its contents beside it, in globals.css
  const wide = useMedia("(min-width: 1000px)");
  return (
    <SubBar>
      <nav className="bar" aria-label="Help pages">
        {wide ? (
          <>
            <Segmented options={HELP.map((t) => t.id)} value={topic.id} href={(id) => helpHref(id, lang)} label={(id) => helpTopic(id)?.short ?? id} />
            <span className="bar__end"><TipsSwitch /></span>
          </>
        ) : <Narrow topic={topic} />}
      </nav>
    </SubBar>
  );
}

function FromUrl({ topic }: { topic: HelpTopic }) {
  return <Pages topic={topic} lang={useSearchParams().get("lang")} />;
}

/**
 * The help pages, joined: each is a page of its own. The bar lives in their
 * layout, as the inbox's does, so it stays put between them and its fill slides
 * across. The language a guide's code is in goes along to the next one.
 */
export function HelpPages() {
  const topic = helpTopic(usePathname().split("/")[2] ?? "");
  if (!topic) return null;
  return (
    <Suspense fallback={<Pages topic={topic} />}>
      <FromUrl topic={topic} />
    </Suspense>
  );
}
