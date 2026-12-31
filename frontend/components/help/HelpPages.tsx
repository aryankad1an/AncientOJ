"use client";

import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { BackLink, BarButton, MenuCaret, MenuPanel, Popover, Segmented, SubBar } from "../ui";
import { TipsSwitch } from "./TipsSwitch";
import { HELP, HOME_PARTS, helpTopic, type HelpTopic } from "@/lib/help";
import { helpHref } from "@/lib/helplinks";
import { useMedia } from "@/lib/media";

/** What stands for the page that lists the guides, among them. */
const HOME = "all";

/** Where a page has no room for its contents down the side: the way back to every guide, and the contents behind a button. */
function Narrow({ home, parts }: { home: boolean; parts: { id: string; title: string }[] }) {
  return (
    <>
      {home ? <span className="mono dim">all help</span> : <BackLink href="/help">all help</BackLink>}
      <span className="bar__end">
        {parts.length > 0 && (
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
                options={parts.map((s) => ({ value: s.id, label: s.title }))}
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

type Shown = {
  /** the guide that is open, or null on the page that lists them */
  topic: HelpTopic | null;
  lang?: string | null;
  /** answers are in the place of the list */
  asked?: boolean;
};

function Pages({ topic, lang, asked = false }: Shown) {
  // as wide as a guide has to be to have its contents beside it, in globals.css
  const wide = useMedia("(min-width: 1000px)");
  return (
    <SubBar>
      <nav className="bar" aria-label="Help pages">
        {wide ? (
          <>
            <Segmented
              options={[HOME, ...HELP.map((t) => t.id)]}
              value={topic?.id ?? HOME}
              href={(id) => helpHref(id === HOME ? "" : id, lang)}
              label={(id) => helpTopic(id)?.short ?? id}
            />
            <span className="bar__end"><TipsSwitch /></span>
          </>
        ) : <Narrow home={!topic} parts={topic ? (topic.sections ?? []) : asked ? [] : HOME_PARTS} />}
      </nav>
    </SubBar>
  );
}

function FromUrl({ topic }: { topic: HelpTopic | null }) {
  const params = useSearchParams();
  return <Pages topic={topic} lang={params.get("lang")} asked={!!params.get("q")?.trim()} />;
}

/**
 * The help pages, joined, the list of them first: each is a page of its own. The bar lives in their
 * layout, as the inbox's does, so it stays put between them and its fill slides
 * across. The language a guide's code is in goes along to the next one.
 */
export function HelpPages() {
  const id = usePathname().split("/")[2];
  const topic = helpTopic(id ?? "");
  if (id && !topic) return null;
  return (
    <Suspense fallback={<Pages topic={topic} />}>
      <FromUrl topic={topic} />
    </Suspense>
  );
}
