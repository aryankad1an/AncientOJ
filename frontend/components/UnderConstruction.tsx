import { Backdrop } from "./ui";

/** The whole of a section that is not built yet. */
export function UnderConstruction({ section }: { section: string }) {
  return (
    <div className="done done--site">
      <Backdrop scene="slabs" />
      <div className="done__said" data-clear>
        <span className="mono dim">{section}</span>
        <h1 className="pgtitle">Under construction</h1>
        <p className="pcard__bio">This part of the site is still being built.</p>
      </div>
    </div>
  );
}
