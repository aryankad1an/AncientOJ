import { Block } from "../ui";

/** What a help page is called, and what it is for. */
export function HelpHead({ title, children }: { title: string; children: string }) {
  return (
    <Block>
      <header className="phead">
        <span className="mono dim">help</span>
        <h1 className="h2 phead__title">{title}</h1>
        <p className="hlp__blurb">{children}</p>
      </header>
    </Block>
  );
}
