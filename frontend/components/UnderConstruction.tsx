import { BarLink, BuildingSite } from "./ui";

/** The whole of a section that is not built yet. */
export function UnderConstruction({ section }: { section: string }) {
  return (
    <div className="done done--site">
      <div className="done__said">
        <span className="mono dim">{section}</span>
        <h1 className="pgtitle">Under construction</h1>
        <p className="pcard__bio">This part of the site is still being built.</p>
        <div className="done__acts">
          <BarLink href="/" on>
            home
          </BarLink>
          <BarLink href="/blog">blog</BarLink>
          <BarLink href="/help">help</BarLink>
        </div>
      </div>
      <BuildingSite />
    </div>
  );
}
