"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { BackLink, BarButton, MenuCaret, MenuPanel, PageHead, Popover, SearchField, Segmented, Spot, SubBar } from "../ui";
import { useQuestion } from "./question";
import { TipsSwitch } from "./TipsSwitch";
import { HELP, helpTopic, type HelpSection, type HelpTopic } from "@/lib/help";
import { helpHref } from "@/lib/helplinks";
import { useMedia } from "@/lib/media";
import { useUrlState } from "@/lib/urlstate";

/** What stands for the page that lists the guides, among them. */
const HOME = "all";

/** The parts of a guide behind a button, where it has no room for them down its side. */
const PartsMenu = ({ parts }: { parts: HelpSection[] }) => (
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
);

/** The guide that is open, or null on the page that lists them. */
type Open = { topic: HelpTopic | null };

function Bar({ topic, lang, q, onQ }: Open & { lang?: string; q: string; onQ: (q: string) => void }) {
  // as wide as a guide has to be to have its contents beside it, in globals.css
  const wide = useMedia("(min-width: 1180px)");
  const narrow = !useMedia("(min-width: 700px)");
  const search = (
    <Spot name={!topic && "help-search"}>
      <SearchField
        value={q}
        onChange={onQ}
        label={topic ? "Find on this page" : "Search the help"}
        placeholder={topic ? "find on this page" : "search the help"}
      />
    </Spot>
  );
  // a phone has no room for it beside the way back, and keeps only one row pinned
  const apart = narrow && !!topic;
  return (
    <>
      <SubBar>
        <nav className="bar" aria-label="Help pages">
          {wide ? (
            <Segmented
              options={[HOME, ...HELP.map((t) => t.id)]}
              value={topic?.id ?? HOME}
              href={(id) => helpHref(id === HOME ? "" : id, lang)}
              label={(id) => helpTopic(id)?.short ?? id}
            />
          ) : topic && <BackLink href={helpHref("", lang)}>all help</BackLink>}
          {!apart && search}
          <span className="bar__end">
            {!wide && topic?.sections && <PartsMenu parts={topic.sections} />}
            <TipsSwitch />
          </span>
        </nav>
      </SubBar>
      {apart && <div className="bar hlp__find">{search}</div>}
    </>
  );
}

function FromUrl({ topic }: Open) {
  const { q, ask } = useQuestion();
  const { get } = useUrlState();
  return <Bar topic={topic} lang={get("lang")} q={q} onQ={ask} />;
}

/**
 * The top of every help page, as a page that lists things has it: its name over
 * a drawing, then the bar, with the guides, the page that lists them first, and
 * the search. It lives in their layout, so it stays put between them, the
 * drawing goes on and the bar's fill slides across. The language a guide's code
 * is in goes along to the next one.
 */
export function HelpPages() {
  const id = usePathname().split("/")[2];
  const topic = helpTopic(id ?? "");
  if (id && !topic) return null;
  return (
    <>
      <PageHead scene="slabs" section="Help" title={topic?.label ?? "Guides"} />
      <Suspense fallback={<Bar topic={topic} q="" onQ={() => {}} />}>
        <FromUrl topic={topic} />
      </Suspense>
    </>
  );
}
