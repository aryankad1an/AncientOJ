import type { ReactNode } from "react";
import { Backdrop, type SceneName } from "./Backdrop";

/**
 * The head of a page that lists things: its name set large, and across from it
 * what can be started there if anything, over a grid that answers to the pointer in the page's own way.
 * It is low, so the list starts near the top of the window, and as high on
 * every page.
 */
export function PageHead({ scene, section, title, children }: {
  scene: SceneName;
  /** as the nav says it, where the name is another */
  section?: string;
  title: string;
  /** what can be done here, the first of them first */
  children?: ReactNode;
}) {
  return (
    <header className="pghead">
      <Backdrop scene={scene} />
      <div data-clear>
        {section && <span className="mono acc">{section}</span>}
        <h1 className="pgtitle">{title}</h1>
      </div>
      {children && <div className="pghead__acts" data-clear>{children}</div>}
    </header>
  );
}
