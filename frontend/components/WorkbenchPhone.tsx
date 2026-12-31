"use client";

import { useCallback, useState } from "react";
import { TemplateList, type TemplateProps } from "./Templates";
import { BarButton, Choices, Confirm, MenuPanel, Popover, Spot, TextButton, Veil, type Choice } from "./ui";
import type { Runner } from "@/lib/runner";

/** Both ways to run code, behind one button. */
export function RunMenu({ judge, onSamples, onCustom }: {
  judge: Runner;
  onSamples: () => void;
  onCustom: () => void;
}) {
  return (
    <Spot name="run-menu">
      <Popover
        align="end"
        width={250}
        trigger={({ open, toggle }) => (
          <BarButton expanded={open} onClick={toggle} busy={judge.busy === "samples" || judge.busy === "custom"}>
            run
            <span className="menu__caret" data-open={open || undefined} aria-hidden>▾</span>
          </BarButton>
        )}
      >
        {(close) => (
          <MenuPanel
            value=""
            options={[
              { value: "samples", label: "run samples", desc: "Checks your code on the problem's samples.", refused: judge.refusal("samples") },
              { value: "custom", label: "custom input", desc: "Shows what your code prints for input of your own." },
            ]}
            onChoose={(v) => {
              close();
              if (v === "samples") onSamples();
              else onCustom();
            }}
          />
        )}
      </Popover>
    </Spot>
  );
}

type MoreProps = {
  onUpload: () => void;
  /** put the starter back, and ask again what to start from */
  onReset: () => void;
};

/** Where the code came from, or may yet: needed once in a while, so out of the bar. */
export function MoreMenu(props: TemplateProps & MoreProps) {
  return (
    <Spot name="editor-more">
      <Popover
        align="end"
        width={300}
        trigger={({ open, toggle }) => (
          <BarButton expanded={open} onClick={toggle}>
            more
            <span className="menu__caret" data-open={open || undefined} aria-hidden>▾</span>
          </BarButton>
        )}
      >
        {(close) => <More {...props} close={close} />}
      </Popover>
    </Spot>
  );
}

function More({ close, onUpload, onReset, ...templates }: TemplateProps & MoreProps & { close: () => void }) {
  const [at, setAt] = useState<"menu" | "templates" | "reset">("menu");
  // the menu had the focus, and what takes its place has to be given it
  const focus = useCallback((el: HTMLElement | null) => el?.focus({ preventScroll: true }), []);
  const reset = () => {
    close();
    onReset();
  };
  if (at !== "menu") {
    return (
      <div className="wb__listing" tabIndex={-1} ref={focus}>
        {at === "templates" ? <TemplateList key={templates.language.id} {...templates} close={close} /> : (
          <Confirm
            question="Reset your code?"
            detail="What is written here goes, and you choose again what to start from."
            confirm="reset"
            onConfirm={reset}
          />
        )}
      </div>
    );
  }
  return (
    <MenuPanel
      value=""
      options={[
        { value: "templates", label: "templates", desc: "Start from one, or keep this code as one." },
        { value: "upload", label: "upload", desc: "Load a file in place of this code." },
        { value: "reset", label: "reset", desc: "Clear this code and start over." },
      ]}
      onChoose={(v) => {
        if (v === "templates") return setAt("templates");
        // with nothing written there is nothing to lose
        if (v === "reset") return templates.dirty ? setAt("reset") : reset();
        close();
        onUpload();
      }}
    />
  );
}

const WAYS: Choice<"template" | "upload">[] = [
  { value: "template", label: "template", desc: "The starter, or one of yours",
    icon: <path d="M4.5 3.5h15v17h-15zM8 8h8M8 12h8M8 16h4.5" /> },
  { value: "upload", label: "upload", desc: "A file you have already written",
    icon: <path d="M12 15.5v-12M7 8.5l5-5 5 5M4 14.5v6h16v-6" /> },
];

/** Asked over the editor while nothing has been written in it, or on a reset: what to start from. */
export function StartWith({ onUpload, onBegin, ...templates }: TemplateProps & {
  onUpload: () => void;
  /** go on with the code as it stands */
  onBegin: () => void;
}) {
  const [listing, setListing] = useState(false);
  return (
    <Veil onAway={onBegin}>
      {listing ? (
        <div className="wb__listing">
          <TemplateList key={templates.language.id} {...templates} close={onBegin} picking />
          <TextButton onClick={() => setListing(false)}>back</TextButton>
        </div>
      ) : (
        <Choices label="Start with" options={WAYS} onChoose={(v) => v === "template" ? setListing(true) : onUpload()} />
      )}
    </Veil>
  );
}
